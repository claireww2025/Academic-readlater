/**
 * service-worker.js — Background service worker for Academic Reading Block.
 *
 * Orchestrates all extension logic via chrome.runtime.onMessage:
 *  - Zotero connection, collection/item sync, tag management
 *  - Google Calendar auth, event creation/deletion
 *  - Schedule generation and state management
 *
 * Uses ES module imports from lib/*.
 * IMPORTANT: The listener returns `true` to keep the sendResponse channel
 * open for async operations (Chrome MV3 requirement).
 */

import * as storage from './lib/storage.js';
import * as zotero from './lib/zotero.js';
import * as calendar from './lib/calendar.js';
import * as scheduler from './lib/scheduler.js';

// ─── Message Router ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('[service-worker.js] Received runtime message:', message, 'from sender:', sender);
  handleMessage(message, sendResponse);
  return true; // keep channel open for async sendResponse
});

/**
 * Central message dispatcher. Each case is wrapped in try/catch so that a
 * single failing handler never takes down the entire listener.
 *
 * @param {Object}   msg
 * @param {Function} sendResponse
 */
async function handleMessage(msg, sendResponse) {
  const { type } = msg;
  console.log('[service-worker.js] handleMessage routing type:', type);

  try {
    switch (type) {
      // ──────────────────────────────────────────────────────
      // 1. ZOTERO_TEST_CONNECTION
      // ──────────────────────────────────────────────────────
      case 'ZOTERO_TEST_CONNECTION': {
        const { userId, apiKey } = msg;
        const result = await zotero.testConnection(userId, apiKey);

        if (result.success) {
          await storage.saveSettings({ 
            zoteroUserId: userId, 
            zoteroApiKey: apiKey,
            zoteroUsername: result.username || ''
          });
        }

        sendResponse(result);
        break;
      }

      // ──────────────────────────────────────────────────────
      // 2. ZOTERO_FETCH_COLLECTIONS
      // ──────────────────────────────────────────────────────
      case 'ZOTERO_FETCH_COLLECTIONS': {
        const settings = await storage.getSettings();
        const collections = await zotero.fetchCollections(
          settings.zoteroUserId,
          settings.zoteroApiKey
        );
        await storage.saveCollections(collections);
        sendResponse({ success: true, collections });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 3. ZOTERO_FETCH_ITEMS
      // ──────────────────────────────────────────────────────
      case 'ZOTERO_FETCH_ITEMS': {
        const { collectionKeys } = msg;
        const settings = await storage.getSettings();
        const collections = await storage.getCollections();
        const recursiveKeys = getRecursiveCollectionKeys(collectionKeys, collections);

        const items = await zotero.fetchAllSelectedItems(
          settings.zoteroUserId,
          settings.zoteroApiKey,
          recursiveKeys
        );

        await storage.saveItems(items);

        // Initialise/sync statuses from Zotero tags
        const currentStatuses = await storage.getItemStatuses();
        const changed = syncStatusesFromTags(items, currentStatuses);
        if (changed) {
          await storage.set({ itemStatuses: currentStatuses });
        }

        await storage.setLastSyncTime();
        sendResponse({ success: true, items, count: items.length });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 4. ZOTERO_WRITE_TAG
      // ──────────────────────────────────────────────────────
      case 'ZOTERO_WRITE_TAG': {
        const settings = await storage.getSettings();
        const result = await zotero.writeTag(
          settings.zoteroUserId,
          settings.zoteroApiKey,
          msg.itemKey,
          msg.tag
        );
        sendResponse(result);
        break;
      }

      // ──────────────────────────────────────────────────────
      // 5. ZOTERO_REMOVE_TAGS
      // ──────────────────────────────────────────────────────
      case 'ZOTERO_REMOVE_TAGS': {
        const settings = await storage.getSettings();
        const result = await zotero.removeTag(
          settings.zoteroUserId,
          settings.zoteroApiKey,
          msg.itemKey,
          msg.prefix
        );
        sendResponse({ success: result.success });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 6. CALENDAR_AUTH
      // ──────────────────────────────────────────────────────
      case 'CALENDAR_AUTH': {
        const authResult = await calendar.authenticate();

        if (authResult.success) {
          await storage.saveSettings({ calendarConnected: true });
          const email = await calendar.getUserEmail(authResult.token);
          sendResponse({ success: true, email });
        } else {
          sendResponse({ success: false, error: authResult.error });
        }
        break;
      }

      // ──────────────────────────────────────────────────────
      // 7. CALENDAR_REVOKE
      // ──────────────────────────────────────────────────────
      case 'CALENDAR_REVOKE': {
        await calendar.revokeAuth();
        await storage.saveSettings({ calendarConnected: false });
        sendResponse({ success: true });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 8. CALENDAR_CREATE_EVENTS
      // ──────────────────────────────────────────────────────
      case 'CALENDAR_CREATE_EVENTS': {
        const authResult = await calendar.authenticate();
        if (!authResult.success) {
          sendResponse({ success: false, error: 'Not authenticated with Google.' });
          break;
        }

        const settings = await storage.getSettings();
        const results = await calendar.createReadingBlockEvents(
          authResult.token,
          msg.blocks,
          settings.zoteroUsername
        );

        // Persist eventId / eventLink back into stored blocks
        const storedBlocks = await storage.getScheduledBlocks();
        for (const r of results) {
          const block = storedBlocks.find((b) => b.id === r.blockId);
          if (block && r.eventId) {
            block.calendarEventId = r.eventId;
            block.calendarEventLink = r.eventLink;
          }
        }
        await storage.saveScheduledBlocks(storedBlocks);

        sendResponse({ success: true, results });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 9. GENERATE_SCHEDULE
      // ──────────────────────────────────────────────────────
      case 'GENERATE_SCHEDULE': {
        const items = await storage.getItems();
        const settings = await storage.getSettings();
        const statuses = await storage.getItemStatuses();
        const existingBlocks = await storage.getScheduledBlocks();

        const newBlocks = scheduler.generateSchedule(
          items,
          settings.readingPreferences,
          statuses,
          existingBlocks
        );

        // Merge new blocks into storage
        const allBlocks = [...existingBlocks, ...newBlocks];
        await storage.saveScheduledBlocks(allBlocks);

        // Mark newly-scheduled items as 'scheduled'
        for (const block of newBlocks) {
          for (const paper of block.papers) {
            await storage.setItemStatus(paper.itemKey, 'scheduled');
          }
        }

        sendResponse({ success: true, blocks: newBlocks });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 10. UPDATE_ITEM_STATUS
      // ──────────────────────────────────────────────────────
      case 'UPDATE_ITEM_STATUS': {
        await storage.setItemStatus(msg.itemKey, msg.status);
        sendResponse({ success: true });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 11. SYNC_ZOTERO
      // ──────────────────────────────────────────────────────
      case 'SYNC_ZOTERO': {
        const settings = await storage.getSettings();
        const collectionKeys = settings.selectedCollectionKeys;
        const collections = await storage.getCollections();

        if (!collectionKeys || collectionKeys.length === 0) {
          sendResponse({ success: false, error: 'No collections selected.' });
          break;
        }

        const recursiveKeys = getRecursiveCollectionKeys(collectionKeys, collections);
        const items = await zotero.fetchAllSelectedItems(
          settings.zoteroUserId,
          settings.zoteroApiKey,
          recursiveKeys
        );

        await storage.saveItems(items);

        // Initialise/sync statuses from Zotero tags
        const currentStatuses = await storage.getItemStatuses();
        const changed = syncStatusesFromTags(items, currentStatuses);
        if (changed) {
          await storage.set({ itemStatuses: currentStatuses });
        }

        await storage.setLastSyncTime();
        sendResponse({ success: true, items, count: items.length });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 12. GET_STATE
      // ──────────────────────────────────────────────────────
      case 'GET_STATE': {
        const all = await storage.getAll();
        
        // Self-healing: if API key is present but username is missing, fetch it silently in background
        if (all.zoteroApiKey && !all.zoteroUsername) {
          (async () => {
            try {
              const keyUrl = `${zotero.ZOTERO_API_BASE}/keys/current`;
              const keyRes = await fetch(keyUrl, {
                headers: { 
                  'Zotero-API-Version': '3', 
                  'Zotero-API-Key': all.zoteroApiKey 
                }
              });
              if (keyRes.ok) {
                const keyInfo = await keyRes.json();
                if (keyInfo.username) {
                  console.log('[service-worker] Silently recovered missing username:', keyInfo.username);
                  await storage.saveSettings({ zoteroUsername: keyInfo.username });
                }
              }
            } catch (err) {
              console.error('[service-worker] Failed to silently recover username:', err);
            }
          })();
        }

        sendResponse({
          settings: {
            zoteroUserId: all.zoteroUserId,
            zoteroApiKey: all.zoteroApiKey,
            zoteroUsername: all.zoteroUsername,
            calendarConnected: all.calendarConnected,
            selectedCollectionKeys: all.selectedCollectionKeys,
            readingPreferences: all.readingPreferences
          },
          items: all.cachedItems,
          collections: all.cachedCollections,
          statuses: all.itemStatuses,
          blocks: all.scheduledBlocks,
          lastSyncTime: all.lastSyncTime
        });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 13. ZOTERO_PING_LOCAL
      // ──────────────────────────────────────────────────────
      case 'ZOTERO_PING_LOCAL': {
        const running = await zotero.pingLocal();
        sendResponse({ running });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 14. CLEAR_SCHEDULE
      // ──────────────────────────────────────────────────────
      case 'CLEAR_SCHEDULE': {
        const blocks = await storage.getScheduledBlocks();
        const statuses = await storage.getItemStatuses();

        // Reset every scheduled paper back to 'unread'
        for (const block of blocks) {
          for (const paper of block.papers) {
            if (statuses[paper.itemKey] === 'scheduled') {
              statuses[paper.itemKey] = 'unread';
            }
          }
        }

        await storage.set({ itemStatuses: statuses });
        await storage.saveScheduledBlocks([]);
        sendResponse({ success: true });
        break;
      }

      // ──────────────────────────────────────────────────────
      // 15. DELETE_CALENDAR_EVENTS
      // ──────────────────────────────────────────────────────
      case 'DELETE_CALENDAR_EVENTS': {
        const authResult = await calendar.authenticate();
        if (!authResult.success) {
          sendResponse({ success: false, error: 'Not authenticated with Google.' });
          break;
        }

        const deleteResults = [];
        for (const block of msg.blocks) {
          if (block.calendarEventId) {
            const res = await calendar.deleteEvent(authResult.token, block.calendarEventId);
            deleteResults.push({
              blockId: block.id,
              eventId: block.calendarEventId,
              deleted: res.success
            });
          }
        }

        sendResponse({ success: true, results: deleteResults });
        break;
      }

      // ──────────────────────────────────────────────────────
      // Unknown message type
      // ──────────────────────────────────────────────────────
      default:
        console.warn(`[service-worker] Unknown message type: ${type}`);
        sendResponse({ success: false, error: `Unknown message type: ${type}` });
    }
  } catch (err) {
    console.error(`[service-worker] Error handling "${type}":`, err);
    sendResponse({ success: false, error: err.message || 'Internal error.' });
  }
}

// ─── Lifecycle events ────────────────────────────────────────────────────────

/**
 * Initialise storage with defaults on first install or extension update.
 */
chrome.runtime.onInstalled.addListener(async (details) => {
  try {
    if (details.reason === 'install') {
      console.log('[service-worker] First install — initialising storage.');
      const existing = await chrome.storage.local.get(null);
      // Only set defaults for keys that don't already exist
      if (Object.keys(existing).length === 0) {
        await storage.clearAll();
      }
    }
    console.log(`[service-worker] onInstalled — reason: ${details.reason}`);
  } catch (err) {
    console.error('[service-worker] onInstalled error:', err);
  }
});

// ─── Periodic sync alarm ─────────────────────────────────────────────────────

// Create a recurring alarm every 6 hours to remind the UI about sync.
chrome.alarms.create('periodic-sync-reminder', {
  periodInMinutes: 360 // 6 hours
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== 'periodic-sync-reminder') return;

  try {
    const settings = await storage.getSettings();

    // Only auto-sync if credentials and collections are configured
    if (
      settings.zoteroUserId &&
      settings.zoteroApiKey &&
      settings.selectedCollectionKeys.length > 0
    ) {
      const collections = await storage.getCollections();
      const recursiveKeys = getRecursiveCollectionKeys(settings.selectedCollectionKeys, collections);

      console.log('[service-worker] Periodic sync triggered.');
      const items = await zotero.fetchAllSelectedItems(
        settings.zoteroUserId,
        settings.zoteroApiKey,
        recursiveKeys
      );

      await storage.saveItems(items);

      const currentStatuses = await storage.getItemStatuses();
      const changed = syncStatusesFromTags(items, currentStatuses);
      if (changed) {
        await storage.set({ itemStatuses: currentStatuses });
      }

      await storage.setLastSyncTime();
      console.log(`[service-worker] Periodic sync complete — ${items.length} items.`);
    }
  } catch (err) {
    console.error('[service-worker] Periodic sync error:', err);
  }
});

/**
 * Synchronizes local item statuses from Zotero's arb: tags.
 * If an item has an 'arb:read' tag in Zotero, it sets the local status to 'read'.
 * For new items with no tags, defaults to 'unread'.
 *
 * @param {Array}  items           Fetched Zotero items
 * @param {Object} currentStatuses Local statuses map
 * @returns {boolean}              True if any status changed
 */
function syncStatusesFromTags(items, currentStatuses) {
  let changed = false;
  const validStatuses = ['unread', 'scheduled', 'read', 'skimmed', 'postponed', 'important'];
  
  for (const item of items) {
    const arbTags = (item.tags || []).filter(t => t.startsWith('arb:'));
    if (arbTags.length > 0) {
      // Extract status from latest arb tag (e.g. 'arb:read' -> 'read')
      const latestArbTag = arbTags[arbTags.length - 1];
      const statusFromTag = latestArbTag.substring(4);
      
      if (validStatuses.includes(statusFromTag)) {
        if (currentStatuses[item.itemKey] !== statusFromTag) {
          currentStatuses[item.itemKey] = statusFromTag;
          changed = true;
        }
      }
    } else {
      // Default new items without arb: tags to 'unread'
      if (!(item.itemKey in currentStatuses)) {
        currentStatuses[item.itemKey] = 'unread';
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Recursively find all child collection keys for a given set of parent collection keys.
 *
 * @param {string[]} selectedKeys
 * @param {Array}    allCollections
 * @returns {string[]} All keys including children
 */
function getRecursiveCollectionKeys(selectedKeys, allCollections) {
  const resultSet = new Set(selectedKeys);
  let sizeBefore;
  
  do {
    sizeBefore = resultSet.size;
    for (const c of allCollections) {
      if (c.parentCollection && resultSet.has(c.parentCollection)) {
        resultSet.add(c.key);
      }
    }
  } while (resultSet.size > sizeBefore);
  
  return Array.from(resultSet);
}
