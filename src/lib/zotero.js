/**
 * zotero.js — Zotero Web API v3 client for Academic Reading Block extension.
 *
 * Handles:
 *  - Connection testing
 *  - Paginated fetching of collections and items
 *  - Tag write / remove with optimistic-lock (If-Unmodified-Since-Version)
 *  - Local Zotero connector ping
 *  - Rate-limit (HTTP 429) retry
 */

// ─── Constants ───────────────────────────────────────────────────────────────

export const ZOTERO_API_BASE = 'https://api.zotero.org';
export const ZOTERO_LOCAL_BASE = 'http://127.0.0.1:23119';
export const ARB_TAG_PREFIX = 'arb:';

// ─── Internal: API request wrapper ───────────────────────────────────────────

/**
 * Make an authenticated Zotero API request with automatic rate-limit retry.
 *
 * @param {string} url      Full URL to fetch
 * @param {Object} options  Fetch options (headers, method, body, …)
 * @returns {Promise<Response>}
 */
async function _apiRequest(url, options = {}) {
  const headers = {
    'Zotero-API-Version': '3',
    ...options.headers
  };

  const response = await fetch(url, { ...options, headers });

  // Handle rate limiting — wait and retry once
  if (response.status === 429) {
    const retryAfter = parseInt(response.headers.get('Retry-After') || '5', 10);
    console.warn(`[zotero] Rate limited. Retrying after ${retryAfter}s …`);
    await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000));
    return fetch(url, { ...options, headers });
  }

  return response;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Extract a 4-digit year from a Zotero date string.
 * Tries Date parsing first, then a regex fallback.
 *
 * @param {string} date
 * @returns {string|number} year or ''
 */
function extractYear(date) {
  if (!date) return '';
  const parsed = new Date(date);
  if (!isNaN(parsed.getTime())) return parsed.getFullYear();
  const match = date.match(/\b(\d{4})\b/);
  return match ? match[1] : '';
}

/**
 * Build a short creator summary string.
 *
 * @param {Array} creators  Array of { firstName, lastName, creatorType }
 * @returns {string}  "Smith" | "Smith & Doe" | "Smith et al."
 */
export function getCreatorSummary(creators) {
  if (!creators || creators.length === 0) return '';
  const last = (c) => c.lastName || c.name || '';
  if (creators.length === 1) return last(creators[0]);
  if (creators.length === 2) return `${last(creators[0])} & ${last(creators[1])}`;
  return `${last(creators[0])} et al.`;
}

/**
 * Normalise a raw Zotero item JSON into the shape the extension expects.
 */
function normalizeItem(raw) {
  const d = raw.data || raw;
  return {
    itemKey: d.key,
    itemType: d.itemType,
    title: d.title || '(Untitled)',
    creators: (d.creators || []).map((c) => ({
      firstName: c.firstName || '',
      lastName: c.lastName || c.name || '',
      creatorType: c.creatorType || 'author'
    })),
    year: extractYear(d.date),
    date: d.date || '',
    abstractNote: d.abstractNote || '',
    DOI: d.DOI || '',
    url: d.url || '',
    tags: (d.tags || []).map((t) => t.tag || t),
    dateAdded: d.dateAdded || '',
    version: raw.version ?? d.version ?? 0
  };
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Test a userId + apiKey pair against the Zotero API.
 *
 * @param {string} userId
 * @param {string} apiKey
 * @returns {Promise<{success: boolean, message: string}>}
 */
export async function testConnection(userId, apiKey) {
  try {
    const keyUrl = `${ZOTERO_API_BASE}/keys/current`;
    const keyRes = await _apiRequest(keyUrl, {
      headers: { 'Zotero-API-Key': apiKey }
    });

    if (!keyRes.ok) {
      if (keyRes.status === 403) {
        return { success: false, message: 'Invalid API key or insufficient permissions.' };
      }
      return { success: false, message: `Unexpected status checking API key: ${keyRes.status}.` };
    }

    const keyInfo = await keyRes.json();
    
    // Validate that the API key belongs to the entered User ID
    if (String(keyInfo.userID) !== String(userId)) {
      return { 
        success: false, 
        message: `API Key belongs to User ID ${keyInfo.userID}, but you entered User ID ${userId}.` 
      };
    }

    return { 
      success: true, 
      message: 'Connected to Zotero successfully.',
      username: keyInfo.username || ''
    };
  } catch (err) {
    return { success: false, message: `Connection error: ${err.message}` };
  }
}

/**
 * Fetch every collection for a user (paginated, 100 per page).
 *
 * @param {string} userId
 * @param {string} apiKey
 * @returns {Promise<Array<{key, name, parentCollection, numItems}>>}
 */
export async function fetchCollections(userId, apiKey) {
  const collections = [];
  let start = 0;
  const limit = 100;

  while (true) {
    const url =
      `${ZOTERO_API_BASE}/users/${userId}/collections?limit=${limit}&start=${start}`;
    const res = await _apiRequest(url, {
      headers: { 'Zotero-API-Key': apiKey }
    });

    if (!res.ok) throw new Error(`Failed to fetch collections (HTTP ${res.status})`);

    const batch = await res.json();
    if (batch.length === 0) break;

    for (const c of batch) {
      const d = c.data || c;
      collections.push({
        key: d.key,
        name: d.name,
        parentCollection: d.parentCollection || false,
        numItems: d.numItems ?? 0
      });
    }

    // If we got fewer than `limit` results the server has no more pages.
    if (batch.length < limit) break;
    start += limit;
  }

  return collections;
}

/**
 * Fetch top-level items (excluding attachments) for a single collection.
 *
 * @param {string} userId
 * @param {string} apiKey
 * @param {string} collectionKey
 * @returns {Promise<Array>}  Normalised items
 */
export async function fetchCollectionItems(userId, apiKey, collectionKey) {
  const items = [];
  let start = 0;
  const limit = 100;

  while (true) {
    const url =
      `${ZOTERO_API_BASE}/users/${userId}/collections/${collectionKey}/items/top` +
      `?itemType=-attachment&limit=${limit}&start=${start}`;
    const res = await _apiRequest(url, {
      headers: { 'Zotero-API-Key': apiKey }
    });

    if (!res.ok) throw new Error(`Failed to fetch items (HTTP ${res.status})`);

    const batch = await res.json();
    if (batch.length === 0) break;

    for (const raw of batch) {
      items.push(normalizeItem(raw));
    }

    if (batch.length < limit) break;
    start += limit;
  }

  return items;
}

/**
 * Fetch items from multiple collections and deduplicate by itemKey.
 *
 * @param {string} userId
 * @param {string} apiKey
 * @param {string[]} collectionKeys
 * @returns {Promise<Array>}
 */
export async function fetchAllSelectedItems(userId, apiKey, collectionKeys) {
  const seen = new Map(); // itemKey → item

  for (const key of collectionKeys) {
    const items = await fetchCollectionItems(userId, apiKey, key);
    for (const item of items) {
      if (!seen.has(item.itemKey)) {
        seen.set(item.itemKey, item);
      }
    }
  }

  return Array.from(seen.values());
}

/**
 * Add a tag to a Zotero item (read-modify-write with version lock).
 *
 * @param {string} userId
 * @param {string} apiKey
 * @param {string} itemKey
 * @param {string} tag
 * @returns {Promise<{success: boolean, message: string}>}
 */
export async function writeTag(userId, apiKey, itemKey, tag) {
  try {
    // 1. Read current item to get version + existing tags
    const getUrl = `${ZOTERO_API_BASE}/users/${userId}/items/${itemKey}`;
    const getRes = await _apiRequest(getUrl, {
      headers: { 'Zotero-API-Key': apiKey }
    });

    if (!getRes.ok) {
      return { success: false, message: `Could not read item (HTTP ${getRes.status}).` };
    }

    const item = await getRes.json();
    const version = item.version ?? item.data?.version;
    const existingTags = (item.data?.tags || []).map((t) => (typeof t === 'string' ? t : t.tag));

    // Avoid duplicates
    if (existingTags.includes(tag)) {
      return { success: true, message: 'Tag already present.' };
    }

    const newTags = [...(item.data?.tags || []), { tag }];

    // 2. PATCH with version lock
    const patchRes = await _apiRequest(getUrl, {
      method: 'PATCH',
      headers: {
        'Zotero-API-Key': apiKey,
        'Content-Type': 'application/json',
        'If-Unmodified-Since-Version': String(version)
      },
      body: JSON.stringify({ tags: newTags })
    });

    if (patchRes.ok || patchRes.status === 204) {
      return { success: true, message: 'Tag added.' };
    }
    return { success: false, message: `Failed to write tag (HTTP ${patchRes.status}).` };
  } catch (err) {
    return { success: false, message: `Error writing tag: ${err.message}` };
  }
}

/**
 * Remove all tags whose name starts with `tagPrefix` from an item.
 *
 * @param {string} userId
 * @param {string} apiKey
 * @param {string} itemKey
 * @param {string} tagPrefix  e.g. 'arb:'
 * @returns {Promise<{success: boolean, message: string}>}
 */
export async function removeTag(userId, apiKey, itemKey, tagPrefix) {
  try {
    const getUrl = `${ZOTERO_API_BASE}/users/${userId}/items/${itemKey}`;
    const getRes = await _apiRequest(getUrl, {
      headers: { 'Zotero-API-Key': apiKey }
    });

    if (!getRes.ok) {
      return { success: false, message: `Could not read item (HTTP ${getRes.status}).` };
    }

    const item = await getRes.json();
    const version = item.version ?? item.data?.version;
    const filteredTags = (item.data?.tags || []).filter((t) => {
      const name = typeof t === 'string' ? t : t.tag;
      return !name.startsWith(tagPrefix);
    });

    const patchRes = await _apiRequest(getUrl, {
      method: 'PATCH',
      headers: {
        'Zotero-API-Key': apiKey,
        'Content-Type': 'application/json',
        'If-Unmodified-Since-Version': String(version)
      },
      body: JSON.stringify({ tags: filteredTags })
    });

    if (patchRes.ok || patchRes.status === 204) {
      return { success: true, message: 'Tags removed.' };
    }
    return { success: false, message: `Failed to remove tags (HTTP ${patchRes.status}).` };
  } catch (err) {
    return { success: false, message: `Error removing tags: ${err.message}` };
  }
}

/**
 * Ping the local Zotero connector to see if the desktop app is running.
 *
 * @returns {Promise<boolean>}
 */
export async function pingLocal() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);

    const res = await fetch(`${ZOTERO_LOCAL_BASE}/connector/ping`, {
      signal: controller.signal
    });

    clearTimeout(timeout);
    return res.ok;
  } catch {
    return false;
  }
}
