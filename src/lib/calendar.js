/**
 * calendar.js — Google Calendar API client for Academic Reading Block extension.
 *
 * Uses chrome.identity for OAuth2 token management and the Google Calendar v3
 * REST API for event creation / deletion. Builds richly-formatted event
 * descriptions that include paper metadata, links, and a reading checklist.
 */

import { getCreatorSummary } from './zotero.js';

// ─── Auth helpers ────────────────────────────────────────────────────────────

export function authenticate(interactive = false) {
  return new Promise((resolve) => {
    chrome.identity.getAuthToken({ interactive }, (token) => {
      if (chrome.runtime.lastError) {
        resolve({ success: false, error: chrome.runtime.lastError.message });
      } else if (!token) {
        resolve({ success: false, error: 'No token received from Chrome identity.' });
      } else {
        resolve({ success: true, token });
      }
    });
  });
}

/**
 * Revoke the cached OAuth token and invalidate it on Google's side.
 *
 * @returns {Promise<{success: boolean}>}
 */
export function revokeAuth() {
  return new Promise((resolve) => {
    chrome.identity.getAuthToken({ interactive: false }, (token) => {
      if (chrome.runtime.lastError || !token) {
        resolve({ success: true });
        return;
      }

      // Remove from Chrome's cache
      chrome.identity.removeCachedAuthToken({ token }, () => {
        // Revoke remotely (best-effort)
        fetch(`https://accounts.google.com/o/oauth2/revoke?token=${token}`)
          .then(() => resolve({ success: true }))
          .catch(() => resolve({ success: true }));
      });
    });
  });
}

/**
 * Non-interactive check for an existing valid token.
 *
 * @returns {Promise<boolean>}
 */
export function isAuthenticated() {
  return new Promise((resolve) => {
    chrome.identity.getAuthToken({ interactive: false }, (token) => {
      if (chrome.runtime.lastError) {
        resolve(false);
      } else {
        resolve(!!token);
      }
    });
  });
}

/**
 * Fetch the authenticated user's email address.
 *
 * @param {string} token  OAuth2 access token
 * @returns {Promise<string|null>}
 */
export async function getUserEmail(token) {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) return null;
    const info = await res.json();
    return info.email || null;
  } catch {
    return null;
  }
}

// ─── Event CRUD ──────────────────────────────────────────────────────────────

/**
 * Create a single Google Calendar event.
 *
 * @param {string} token  OAuth2 access token
 * @param {Object} event  Google Calendar event resource
 * @returns {Promise<{success: boolean, eventId?: string, eventLink?: string, error?: string}>}
 */
export async function createEvent(token, event) {
  try {
    const res = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(event)
      }
    );

    if (!res.ok) {
      const body = await res.text();
      return { success: false, error: `HTTP ${res.status}: ${body}` };
    }

    const created = await res.json();
    return {
      success: true,
      eventId: created.id,
      eventLink: created.htmlLink
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Delete a Google Calendar event by ID.
 *
 * @param {string} token
 * @param {string} eventId
 * @returns {Promise<{success: boolean}>}
 */
export async function deleteEvent(token, eventId) {
  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${eventId}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      }
    );
    // 204 No Content is the success response; 410 Gone means already deleted
    return { success: res.ok || res.status === 204 || res.status === 410 };
  } catch {
    return { success: false };
  }
}

// ─── Reading-block event creation ────────────────────────────────────────────

/**
 * Build a richly-formatted event description for a reading block.
 *
 * @param {Array}  papers       Normalised paper objects
 * @param {string} readingMode  'skim' | 'standard' | 'deep'
 * @param {string} zoteroUserId Zotero User ID for web library links
 * @returns {string}
 */
export function formatEventDescription(papers, readingMode, zoteroUsername = '') {
  const lines = ['📖 Academic Reading Block', ''];
  lines.push('Papers:');
  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  papers.forEach((paper, i) => {
    const authorSummary = getCreatorSummary(paper.creators);
    const yearStr = paper.year ? ` (${paper.year})` : '';
    const doiUrl = paper.DOI ? `https://doi.org/${paper.DOI}` : '';

    lines.push(`${i + 1}. ${paper.title}`);
    if (authorSummary) lines.push(`   Authors: ${authorSummary}${yearStr}`);
    if (doiUrl)        lines.push(`   DOI: ${doiUrl}`);
    if (paper.url)     lines.push(`   URL: ${paper.url}`);
    
    if (zoteroUsername) {
      lines.push(`   Zotero Web: https://www.zotero.org/${zoteroUsername}/items/${paper.itemKey}`);
    } else {
      lines.push(`   Zotero Web: https://www.zotero.org/library/items/${paper.itemKey}`);
    }
    lines.push(`   Zotero Local: zotero://select/library/items/${paper.itemKey}`);
    lines.push(`   Mode: ${readingMode}`);
    lines.push('');
  });

  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  lines.push('Reading Checklist:');
  lines.push('□ Skim argument structure');
  lines.push('□ Note key concepts');
  lines.push('□ Extract useful quotes');
  lines.push('□ Decide relevance (keep / archive / revisit)');

  return lines.join('\n');
}

/**
 * Create Google Calendar events for an array of scheduled reading blocks.
 *
 * @param {string} token          OAuth2 access token
 * @param {Array}  blocks         Scheduled block objects (from scheduler.js)
 * @param {string} zoteroUsername Zotero Profile Username for web links
 * @returns {Promise<Array<{blockId: string, eventId?: string, eventLink?: string, error?: string}>>}
 */
export async function createReadingBlockEvents(token, blocks, zoteroUsername = '') {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const results = [];

  for (const block of blocks) {
    const description = formatEventDescription(block.papers, block.readingMode, zoteroUsername);

    const event = {
      summary: '📚 Academic Reading Block',
      description,
      start: {
        dateTime: `${block.date}T${block.startTime}:00`,
        timeZone
      },
      end: {
        dateTime: `${block.date}T${block.endTime}:00`,
        timeZone
      },
      colorId: '9' // Blueberry
    };

    const result = await createEvent(token, event);
    results.push({
      blockId: block.id,
      eventId: result.eventId || null,
      eventLink: result.eventLink || null,
      error: result.error || null
    });
  }

  return results;
}
