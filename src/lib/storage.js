/**
 * storage.js — Chrome storage helpers for Academic Reading Block extension.
 *
 * Wraps chrome.storage.local with typed accessors for every data domain:
 * settings, Zotero items/collections, item statuses, scheduled blocks, and sync metadata.
 * All functions return Promises. Data is always merged with DEFAULT_SETTINGS
 * so callers never see undefined fields.
 */

// ─── Default Schema ──────────────────────────────────────────────────────────

const DEFAULT_SETTINGS = {
  zoteroUserId: '',
  zoteroApiKey: '',
  zoteroUsername: '',
  calendarConnected: false,
  selectedCollectionKeys: [],
  readingPreferences: {
    readingDays: [1, 2, 3, 4, 5],       // 0=Sun … 6=Sat
    startTime: '14:00',
    endTime: '18:00',
    blockDurationMinutes: 45,
    papersPerBlock: 2,
    readingMode: 'standard',             // 'skim' | 'standard' | 'deep'
    maxBlocksPerWeek: 3
  },
  cachedCollections: [],
  cachedItems: [],
  itemStatuses: {},       // { [itemKey]: 'unread'|'scheduled'|'read'|'skimmed'|'postponed'|'important' }
  scheduledBlocks: [],
  lastSyncTime: null
};

// ─── Low-level helpers ───────────────────────────────────────────────────────

/**
 * Deep-merge `source` into `target`. Arrays are replaced, not concatenated.
 * Only plain objects are recursively merged.
 */
function deepMerge(target, source) {
  const out = { ...target };
  for (const key of Object.keys(source)) {
    if (
      source[key] !== null &&
      typeof source[key] === 'object' &&
      !Array.isArray(source[key]) &&
      typeof target[key] === 'object' &&
      !Array.isArray(target[key]) &&
      target[key] !== null
    ) {
      out[key] = deepMerge(target[key], source[key]);
    } else {
      out[key] = source[key];
    }
  }
  return out;
}

// ─── Core CRUD ───────────────────────────────────────────────────────────────

/**
 * Return the full stored state merged with defaults so every key is present.
 * @returns {Promise<Object>}
 */
export async function getAll() {
  const data = await chrome.storage.local.get(null);
  return deepMerge(DEFAULT_SETTINGS, data);
}

/**
 * Get a single top-level key from storage (falls back to default).
 * @param {string} key
 * @returns {Promise<*>}
 */
export async function get(key) {
  const all = await getAll();
  return all[key];
}

/**
 * Shallow-merge `data` into chrome.storage.local.
 * @param {Object} data
 * @returns {Promise<void>}
 */
export async function set(data) {
  await chrome.storage.local.set(data);
}

// ─── Settings ────────────────────────────────────────────────────────────────

/**
 * Return the user-facing settings subset.
 * @returns {Promise<Object>}
 */
export async function getSettings() {
  const all = await getAll();
  return {
    zoteroUserId: all.zoteroUserId,
    zoteroApiKey: all.zoteroApiKey,
    zoteroUsername: all.zoteroUsername,
    calendarConnected: all.calendarConnected,
    selectedCollectionKeys: all.selectedCollectionKeys,
    readingPreferences: all.readingPreferences
  };
}

/**
 * Persist a partial settings object (merges with existing).
 * @param {Object} settings
 * @returns {Promise<void>}
 */
export async function saveSettings(settings) {
  await set(settings);
}

// ─── Cached Items ────────────────────────────────────────────────────────────

/**
 * @returns {Promise<Array>} cachedItems
 */
export async function getItems() {
  return get('cachedItems');
}

/**
 * @param {Array} items
 * @returns {Promise<void>}
 */
export async function saveItems(items) {
  await set({ cachedItems: items });
}

// ─── Item Statuses ───────────────────────────────────────────────────────────

/**
 * @returns {Promise<Object>} full itemStatuses map
 */
export async function getItemStatuses() {
  return get('itemStatuses');
}

/**
 * Get the status for a single item, defaulting to 'unread'.
 * @param {string} itemKey
 * @returns {Promise<string>}
 */
export async function getItemStatus(itemKey) {
  const statuses = await getItemStatuses();
  return statuses[itemKey] || 'unread';
}

/**
 * Set the status for a single item.
 * @param {string} itemKey
 * @param {string} status
 * @returns {Promise<void>}
 */
export async function setItemStatus(itemKey, status) {
  const statuses = await getItemStatuses();
  statuses[itemKey] = status;
  await set({ itemStatuses: statuses });
}

// ─── Scheduled Blocks ────────────────────────────────────────────────────────

/**
 * @returns {Promise<Array>}
 */
export async function getScheduledBlocks() {
  return get('scheduledBlocks');
}

/**
 * @param {Array} blocks
 * @returns {Promise<void>}
 */
export async function saveScheduledBlocks(blocks) {
  await set({ scheduledBlocks: blocks });
}

// ─── Collections ─────────────────────────────────────────────────────────────

/**
 * @returns {Promise<Array>}
 */
export async function getCollections() {
  return get('cachedCollections');
}

/**
 * @param {Array} collections
 * @returns {Promise<void>}
 */
export async function saveCollections(collections) {
  await set({ cachedCollections: collections });
}

// ─── Sync Metadata ───────────────────────────────────────────────────────────

/**
 * @returns {Promise<string|null>} ISO timestamp or null
 */
export async function getLastSyncTime() {
  return get('lastSyncTime');
}

/**
 * Stamp the current moment as last sync time.
 * @returns {Promise<void>}
 */
export async function setLastSyncTime() {
  await set({ lastSyncTime: new Date().toISOString() });
}

// ─── Reset ───────────────────────────────────────────────────────────────────

/**
 * Wipe all stored data and reinitialise to defaults.
 * @returns {Promise<void>}
 */
export async function clearAll() {
  await chrome.storage.local.clear();
  await chrome.storage.local.set({ ...DEFAULT_SETTINGS });
}
