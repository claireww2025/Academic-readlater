/* ==========================================================================
   Academic Reading Block — Dashboard Script (options.js)
   Full dashboard logic with tab navigation, Zotero/Calendar connections,
   reading queue, schedule generation, and all settings management.
   ========================================================================== */

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

/* ==========================================================================
   State — cached locally for re-renders
   ========================================================================== */

let appState = {
  settings: {},
  cachedItems: [],
  cachedCollections: [],
  itemStatuses: {},
  scheduledBlocks: [],
  lastSyncTime: null,
  readingPreferences: null,
};

/* ==========================================================================
   Message Helper
   ========================================================================== */

function sendMessage(message) {
  console.log('[options.js] sendMessage called with type:', message.type);
  return new Promise((resolve, reject) => {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
      console.error('[options.js] chrome.runtime.sendMessage is not available. Are you opening this page as a local file instead of via chrome-extension://?');
      reject(new Error('chrome.runtime.sendMessage is not available. Please open this page via the Chrome Extensions dashboard or extension icon.'));
      return;
    }
    chrome.runtime.sendMessage(message, (response) => {
      console.log('[options.js] Received response for type:', message.type, response);
      if (chrome.runtime.lastError) {
        console.error('[options.js] chrome.runtime.lastError detected:', chrome.runtime.lastError);
        reject(chrome.runtime.lastError);
      } else {
        resolve(response);
      }
    });
  });
}

/* ==========================================================================
   Initialization
   ========================================================================== */

async function init() {
  console.log('[options.js] init() started.');
  setupTabNavigation();
  console.log('[options.js] setupTabNavigation() done.');
  setupEventListeners();
  console.log('[options.js] setupEventListeners() done.');

  try {
    console.log('[options.js] Requesting state from Service Worker...');
    const state = await sendMessage({ type: 'GET_STATE' });
    console.log('[options.js] State received:', state);
    if (state) {
      appState = { ...appState, ...state };
      if (state.settings) {
        appState.settings = state.settings;
      }
    }
  } catch (err) {
    console.error('[options.js] Failed to load state:', err);
  }

  // Populate UI from state
  console.log('[options.js] Populating UI components...');
  populateConnectionStatus();
  populatePreferences();
  renderCollections();
  renderQueue();
  renderBlocks();
  updateLastSync();
  console.log('[options.js] init() completed.');
}

/* ==========================================================================
   Tab Navigation
   ========================================================================== */

function setupTabNavigation() {
  const tabs = document.querySelectorAll('.nav-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      // Update active tab
      tabs.forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');

      // Show matching content
      const tabId = tab.dataset.tab;
      document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.remove('active');
      });
      const targetContent = document.getElementById(`tab-${tabId}`);
      if (targetContent) {
        targetContent.classList.add('active');
      }
    });
  });
}

function switchToTab(tabName) {
  const tab = document.querySelector(`.nav-tab[data-tab="${tabName}"]`);
  if (tab) tab.click();
}

/* ==========================================================================
   Event Listeners Setup
   ========================================================================== */

function setupEventListeners() {
  // --- Connections ---
  document.getElementById('btn-test-zotero').addEventListener('click', handleTestZotero);
  document.getElementById('btn-ping-local').addEventListener('click', handlePingLocal);
  document.getElementById('btn-calendar-auth').addEventListener('click', handleCalendarAuth);

  // --- Collections ---
  document.getElementById('btn-fetch-collections').addEventListener('click', handleFetchCollections);
  document.getElementById('btn-save-collections').addEventListener('click', handleSaveCollections);

  // --- Preferences ---
  document.getElementById('btn-save-prefs').addEventListener('click', handleSavePreferences);

  // --- Reading Queue ---
  document.getElementById('btn-sync-queue').addEventListener('click', handleSyncQueue);

  // Queue search (debounced)
  let searchTimeout;
  document.getElementById('queue-search').addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => renderQueue(), 300);
  });

  // Queue filter
  document.getElementById('queue-filter').addEventListener('change', () => renderQueue());

  // Queue table status changes (event delegation)
  document.getElementById('queue-tbody').addEventListener('change', handleStatusChange);

  // --- Calendar Plan ---
  document.getElementById('btn-generate-schedule').addEventListener('click', handleGenerateSchedule);
  document.getElementById('btn-clear-schedule').addEventListener('click', handleClearSchedule);
  document.getElementById('btn-create-events').addEventListener('click', handleCreateEvents);
  document.getElementById('btn-delete-events').addEventListener('click', handleDeleteEvents);
}

/* ==========================================================================
   CONNECTIONS TAB
   ========================================================================== */

/* --------------------------------------------------------------------------
   Populate connection status from state
   -------------------------------------------------------------------------- */

function populateConnectionStatus() {
  const s = appState.settings || {};

  // Zotero
  const zoteroDot = document.getElementById('zotero-status-dot');
  const zoteroText = document.getElementById('zotero-status-text');

  if (s.zoteroUserId && s.zoteroApiKey) {
    zoteroDot.className = 'status-dot connected';
    zoteroText.textContent = `Connected (User ID: ${s.zoteroUserId})`;
    document.getElementById('zotero-user-id').value = s.zoteroUserId;
    document.getElementById('zotero-api-key').value = s.zoteroApiKey;
  } else {
    zoteroDot.className = 'status-dot disconnected';
    zoteroText.textContent = 'Not connected';
  }

  // Google Calendar
  const calDot = document.getElementById('calendar-status-dot');
  const calText = document.getElementById('calendar-status-text');
  const calBtn = document.getElementById('btn-calendar-auth');

  if (s.calendarConnected) {
    calDot.className = 'status-dot connected';
    calText.textContent = s.calendarEmail
      ? `Connected (${s.calendarEmail})`
      : 'Connected';
    calBtn.textContent = 'Disconnect';
    calBtn.className = 'btn btn-danger';
  } else {
    calDot.className = 'status-dot disconnected';
    calText.textContent = 'Not connected';
    calBtn.textContent = 'Connect Google Calendar';
    calBtn.className = 'btn btn-primary';
  }
}

/* --------------------------------------------------------------------------
   Test Zotero Connection
   -------------------------------------------------------------------------- */

async function handleTestZotero() {
  const userId = document.getElementById('zotero-user-id').value.trim();
  const apiKey = document.getElementById('zotero-api-key').value.trim();
  const resultEl = document.getElementById('zotero-test-result');

  if (!userId || !apiKey) {
    showAlert(resultEl, 'Please enter both User ID and API Key.', 'error');
    return;
  }

  const btn = document.getElementById('btn-test-zotero');
  btn.disabled = true;
  btn.textContent = 'Testing…';

  try {
    const result = await sendMessage({
      type: 'ZOTERO_TEST_CONNECTION',
      userId,
      apiKey,
    });

    if (result && result.success) {
      showAlert(resultEl, result.message || 'Connection successful!', 'success');

      // Save credentials
      await chrome.storage.local.set({ zoteroUserId: userId, zoteroApiKey: apiKey });
      appState.settings.zoteroUserId = userId;
      appState.settings.zoteroApiKey = apiKey;

      // Update status indicator
      document.getElementById('zotero-status-dot').className = 'status-dot connected';
      document.getElementById('zotero-status-text').textContent = `Connected (User ID: ${userId})`;
    } else {
      showAlert(resultEl, result?.message || 'Connection failed.', 'error');
    }
  } catch (err) {
    showAlert(resultEl, 'Connection failed: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Test Connection';
  }
}

/* --------------------------------------------------------------------------
   Ping Local Zotero Desktop
   -------------------------------------------------------------------------- */

async function handlePingLocal() {
  const btn = document.getElementById('btn-ping-local');
  btn.disabled = true;
  btn.textContent = 'Checking…';

  try {
    const result = await sendMessage({ type: 'ZOTERO_PING_LOCAL' });
    if (result && result.running) {
      showToast('Zotero desktop detected ✓', 'success');
    } else {
      showToast('Zotero desktop not running', 'info');
    }
  } catch (err) {
    showToast('Could not reach Zotero desktop', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Check Local Zotero';
  }
}

/* --------------------------------------------------------------------------
   Google Calendar Auth / Revoke
   -------------------------------------------------------------------------- */

async function getGoogleUserEmail(token) {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) return null;
    const info = await res.json();
    return info.email || null;
  } catch (err) {
    console.error('[options.js] getGoogleUserEmail error:', err);
    return null;
  }
}

async function handleCalendarAuth() {
  console.log('[options.js] handleCalendarAuth clicked.');
  const isConnected = appState.settings.calendarConnected;
  const btn = document.getElementById('btn-calendar-auth');
  const resultEl = document.getElementById('calendar-auth-result');

  btn.disabled = true;

  try {
    if (isConnected) {
      // Revoke
      btn.textContent = 'Disconnecting…';
      const result = await sendMessage({ type: 'CALENDAR_REVOKE' });

      if (result && result.success) {
        appState.settings.calendarConnected = false;
        appState.settings.calendarEmail = null;
        populateConnectionStatus();
        showToast('Google Calendar disconnected', 'info');
        hideAlert(resultEl);
      } else {
        showAlert(resultEl, 'Failed to disconnect.', 'error');
      }
      btn.disabled = false;
      populateConnectionStatus();
    } else {
      // Connect in foreground
      btn.textContent = 'Connecting…';
      console.log('[options.js] Initiating chrome.identity.getAuthToken in foreground...');
      
      chrome.identity.getAuthToken({ interactive: true }, async (token) => {
        if (chrome.runtime.lastError) {
          console.error('[options.js] chrome.identity.getAuthToken error:', chrome.runtime.lastError);
          showAlert(resultEl, 'Failed to connect Google Calendar: ' + chrome.runtime.lastError.message, 'error');
          btn.disabled = false;
          populateConnectionStatus();
          return;
        }

        if (!token) {
          console.error('[options.js] No token received.');
          showAlert(resultEl, 'Failed to connect Google Calendar: No token received.', 'error');
          btn.disabled = false;
          populateConnectionStatus();
          return;
        }

        console.log('[options.js] Token obtained successfully. Fetching user email...');
        try {
          const email = await getGoogleUserEmail(token);
          console.log('[options.js] Email fetched:', email);
          
          // Save to storage
          await chrome.storage.local.set({ 
            calendarConnected: true, 
            calendarEmail: email 
          });
          
          appState.settings.calendarConnected = true;
          appState.settings.calendarEmail = email;
          
          populateConnectionStatus();
          showToast('Google Calendar connected!', 'success');
          hideAlert(resultEl);
          
          // Notify service worker that calendar state changed
          await sendMessage({ type: 'GET_STATE' }); // Trigger a simple call to wake up/sync SW settings
        } catch (err) {
          console.error('[options.js] Error during post-auth processing:', err);
          showAlert(resultEl, 'Failed to process connection: ' + err.message, 'error');
        } finally {
          btn.disabled = false;
          populateConnectionStatus();
        }
      });
    }
  } catch (err) {
    showAlert(resultEl, 'Error: ' + err.message, 'error');
    btn.disabled = false;
    populateConnectionStatus();
  }
}

/* ==========================================================================
   COLLECTIONS TAB
   ========================================================================== */

/* --------------------------------------------------------------------------
   Fetch Collections from Zotero
   -------------------------------------------------------------------------- */

async function handleFetchCollections() {
  const btn = document.getElementById('btn-fetch-collections');
  btn.disabled = true;
  btn.textContent = 'Fetching…';

  try {
    const result = await sendMessage({ type: 'ZOTERO_FETCH_COLLECTIONS' });

    if (result && result.success && result.collections) {
      appState.cachedCollections = result.collections;
      renderCollections();
      showToast(`Loaded ${result.collections.length} collections`, 'success');
    } else {
      showToast('Failed to fetch collections', 'error');
    }
  } catch (err) {
    showToast('Failed to fetch collections: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Fetch Collections';
  }
}

/* --------------------------------------------------------------------------
   Render Collections Checkbox List
   -------------------------------------------------------------------------- */

function renderCollections() {
  const container = document.getElementById('collections-list');
  const collections = appState.cachedCollections || [];
  const selectedKeys = appState.settings.selectedCollectionKeys || [];

  if (collections.length === 0) {
    container.innerHTML = '<div class="empty-state">Connect Zotero first, then fetch collections</div>';
    document.getElementById('collections-actions').style.display = 'none';
    return;
  }

  // Build hierarchy: top-level first, then children
  const topLevel = collections.filter(c => !c.parentCollection);
  const children = collections.filter(c => c.parentCollection);

  let html = '';
  topLevel.forEach(col => {
    html += renderCollectionItem(col, selectedKeys);
    // Render children indented
    children.filter(c => c.parentCollection === col.key).forEach(child => {
      html += renderCollectionItem(child, selectedKeys, true);
    });
  });

  // Any orphan children (parent not in top-level)
  const topKeys = new Set(topLevel.map(c => c.key));
  children
    .filter(c => !topKeys.has(c.parentCollection))
    .forEach(child => {
      html += renderCollectionItem(child, selectedKeys);
    });

  container.innerHTML = html;
  document.getElementById('collections-actions').style.display = '';
}

function renderCollectionItem(col, selectedKeys, indented = false) {
  const checked = selectedKeys.includes(col.key) ? 'checked' : '';
  const indent = indented ? 'style="padding-left: 36px;"' : '';
  return `
    <label class="collection-item" ${indent}>
      <input type="checkbox" value="${escapeAttr(col.key)}" ${checked}>
      <span class="collection-item-name">${escapeHtml(col.name)}</span>
      <span class="collection-item-count">${col.numItems || 0} items</span>
    </label>
  `;
}

/* --------------------------------------------------------------------------
   Save Collection Selection & Fetch Papers
   -------------------------------------------------------------------------- */

async function handleSaveCollections() {
  const checkboxes = document.querySelectorAll('#collections-list input[type="checkbox"]');
  const selectedKeys = [];
  checkboxes.forEach(cb => {
    if (cb.checked) selectedKeys.push(cb.value);
  });

  if (selectedKeys.length === 0) {
    showToast('Please select at least one collection', 'error');
    return;
  }

  // Save selection
  await chrome.storage.local.set({ selectedCollectionKeys: selectedKeys });
  appState.settings.selectedCollectionKeys = selectedKeys;

  const btn = document.getElementById('btn-save-collections');
  btn.disabled = true;
  btn.textContent = 'Fetching papers…';

  try {
    const result = await sendMessage({
      type: 'ZOTERO_FETCH_ITEMS',
      collectionKeys: selectedKeys,
    });

    if (result && result.success) {
      appState.cachedItems = result.items || [];

      // Initialize statuses for new items
      const statuses = appState.itemStatuses || {};
      appState.cachedItems.forEach(item => {
        if (!statuses[item.itemKey]) {
          statuses[item.itemKey] = 'unread';
        }
      });
      appState.itemStatuses = statuses;

      showToast(`Loaded ${result.count || result.items?.length || 0} papers`, 'success');

      // Switch to queue tab to show papers
      renderQueue();
      switchToTab('queue');
    } else {
      showToast('Failed to fetch papers', 'error');
    }
  } catch (err) {
    showToast('Failed to fetch papers: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Selection & Fetch Papers';
  }
}

/* ==========================================================================
   PREFERENCES TAB
   ========================================================================== */

/* --------------------------------------------------------------------------
   Populate Preferences from State
   -------------------------------------------------------------------------- */

function populatePreferences() {
  const prefs = appState.readingPreferences || appState.settings.readingPreferences || {};

  // Reading days
  if (prefs.readingDays) {
    const dayCheckboxes = document.querySelectorAll('#reading-days input[type="checkbox"]');
    dayCheckboxes.forEach(cb => {
      cb.checked = prefs.readingDays.includes(parseInt(cb.value, 10));
    });
  }

  // Time inputs
  if (prefs.startTime) {
    document.getElementById('pref-start-time').value = prefs.startTime;
  }
  if (prefs.endTime) {
    document.getElementById('pref-end-time').value = prefs.endTime;
  }

  // Number inputs
  if (prefs.blockDurationMinutes) {
    document.getElementById('pref-duration').value = prefs.blockDurationMinutes;
  }
  if (prefs.papersPerBlock) {
    document.getElementById('pref-papers').value = prefs.papersPerBlock;
  }
  if (prefs.maxBlocksPerWeek) {
    document.getElementById('pref-max-blocks').value = prefs.maxBlocksPerWeek;
  }

  // Reading mode
  if (prefs.readingMode) {
    document.getElementById('pref-mode').value = prefs.readingMode;
  }
}

/* --------------------------------------------------------------------------
   Save Preferences
   -------------------------------------------------------------------------- */

async function handleSavePreferences() {
  // Gather reading days
  const readingDays = [];
  document.querySelectorAll('#reading-days input[type="checkbox"]').forEach(cb => {
    if (cb.checked) readingDays.push(parseInt(cb.value, 10));
  });

  if (readingDays.length === 0) {
    showToast('Please select at least one reading day', 'error');
    return;
  }

  const readingPreferences = {
    readingDays,
    startTime: document.getElementById('pref-start-time').value,
    endTime: document.getElementById('pref-end-time').value,
    blockDurationMinutes: parseInt(document.getElementById('pref-duration').value, 10),
    papersPerBlock: parseInt(document.getElementById('pref-papers').value, 10),
    readingMode: document.getElementById('pref-mode').value,
    maxBlocksPerWeek: parseInt(document.getElementById('pref-max-blocks').value, 10),
  };

  try {
    await chrome.storage.local.set({ readingPreferences });
    appState.readingPreferences = readingPreferences;
    appState.settings.readingPreferences = readingPreferences;
    showToast('Preferences saved', 'success');
  } catch (err) {
    showToast('Failed to save preferences: ' + err.message, 'error');
  }
}

/* ==========================================================================
   READING QUEUE TAB
   ========================================================================== */

/* --------------------------------------------------------------------------
   Render Queue Table
   -------------------------------------------------------------------------- */

function renderQueue() {
  const items = appState.cachedItems || [];
  const statuses = appState.itemStatuses || {};
  const searchQuery = (document.getElementById('queue-search').value || '').toLowerCase().trim();
  const filterStatus = document.getElementById('queue-filter').value;

  const tbody = document.getElementById('queue-tbody');
  const emptyEl = document.getElementById('queue-empty');
  const tableEl = document.getElementById('queue-table');

  // Filter items
  let filteredItems = items.filter(item => {
    // Status filter
    const status = statuses[item.itemKey] || 'unread';
    if (filterStatus !== 'all' && status !== filterStatus) return false;

    // Search filter
    if (searchQuery) {
      const title = (item.title || '').toLowerCase();
      const creators = getCreatorSummary(item.creators).toLowerCase();
      if (!title.includes(searchQuery) && !creators.includes(searchQuery)) return false;
    }

    return true;
  });

  if (filteredItems.length === 0) {
    tableEl.style.display = 'none';
    emptyEl.style.display = '';
    return;
  }

  tableEl.style.display = '';
  emptyEl.style.display = 'none';

  let html = '';
  filteredItems.forEach(item => {
    const status = statuses[item.itemKey] || 'unread';
    const link = item.DOI
      ? `https://doi.org/${item.DOI}`
      : item.url || null;
    const titleHtml = link
      ? `<a href="${escapeAttr(link)}" target="_blank" rel="noopener" title="${escapeAttr(item.title)}">${escapeHtml(truncate(item.title, 60))}</a>`
      : `<span title="${escapeAttr(item.title)}">${escapeHtml(truncate(item.title, 60))}</span>`;

    html += `
      <tr data-item-key="${escapeAttr(item.itemKey)}">
        <td class="title-cell">${titleHtml}</td>
        <td class="authors-cell" title="${escapeAttr(getCreatorSummary(item.creators))}">${escapeHtml(getCreatorSummary(item.creators))}</td>
        <td class="year-cell">${escapeHtml(item.year || '—')}</td>
        <td><span class="badge badge-${status}">${capitalize(status)}</span></td>
        <td class="actions-cell">
          <select data-item-key="${escapeAttr(item.itemKey)}" class="status-select" aria-label="Change status">
            <option value="unread" ${status === 'unread' ? 'selected' : ''}>Unread</option>
            <option value="scheduled" ${status === 'scheduled' ? 'selected' : ''}>Scheduled</option>
            <option value="read" ${status === 'read' ? 'selected' : ''}>Read</option>
            <option value="skimmed" ${status === 'skimmed' ? 'selected' : ''}>Skimmed</option>
            <option value="postponed" ${status === 'postponed' ? 'selected' : ''}>Postponed</option>
            <option value="important" ${status === 'important' ? 'selected' : ''}>Important</option>
          </select>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
}

/* --------------------------------------------------------------------------
   Handle Status Change (Event Delegation)
   -------------------------------------------------------------------------- */

async function handleStatusChange(e) {
  if (!e.target.classList.contains('status-select')) return;

  const itemKey = e.target.dataset.itemKey;
  const newStatus = e.target.value;

  try {
    // Update local state immediately for responsiveness
    appState.itemStatuses[itemKey] = newStatus;

    // Update the badge in the same row
    const row = e.target.closest('tr');
    if (row) {
      const badge = row.querySelector('.badge');
      if (badge) {
        badge.className = `badge badge-${newStatus}`;
        badge.textContent = capitalize(newStatus);
      }
    }

    // Send update to service worker
    await sendMessage({ type: 'UPDATE_ITEM_STATUS', itemKey, status: newStatus });

    // For actionable statuses, also write a Zotero tag
    const tagStatuses = ['read', 'skimmed', 'important', 'postponed'];
    if (tagStatuses.includes(newStatus)) {
      try {
        await sendMessage({
          type: 'ZOTERO_WRITE_TAG',
          itemKey,
          tag: `arb:${newStatus}`,
        });
      } catch (tagErr) {
        console.warn('Failed to write Zotero tag:', tagErr);
        // Non-critical, don't show error to user
      }
    }
  } catch (err) {
    showToast('Failed to update status', 'error');
    console.error('Status update error:', err);
  }
}

/* --------------------------------------------------------------------------
   Sync Queue from Zotero
   -------------------------------------------------------------------------- */

async function handleSyncQueue() {
  const btn = document.getElementById('btn-sync-queue');
  btn.disabled = true;
  btn.textContent = 'Syncing…';

  try {
    const result = await sendMessage({ type: 'SYNC_ZOTERO' });

    if (result && result.success) {
      appState.cachedItems = result.items || appState.cachedItems;
      appState.lastSyncTime = new Date().toISOString();
      updateLastSync();
      renderQueue();
      showToast(`Synced ${result.count || 0} items`, 'success');
    } else {
      showToast('Sync failed', 'error');
    }
  } catch (err) {
    showToast('Sync failed: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sync from Zotero';
  }
}

/* ==========================================================================
   CALENDAR PLAN TAB
   ========================================================================== */

/* --------------------------------------------------------------------------
   Generate Schedule
   -------------------------------------------------------------------------- */

async function handleGenerateSchedule() {
  const btn = document.getElementById('btn-generate-schedule');
  btn.disabled = true;
  btn.textContent = 'Generating…';

  try {
    const result = await sendMessage({ type: 'GENERATE_SCHEDULE' });

    if (result && result.success) {
      appState.scheduledBlocks = result.blocks || [];
      renderBlocks();
      showToast(`Generated ${appState.scheduledBlocks.length} reading blocks`, 'success');
    } else {
      showToast('Failed to generate schedule', 'error');
    }
  } catch (err) {
    showToast('Failed to generate schedule: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Generate Reading Blocks';
  }
}

/* --------------------------------------------------------------------------
   Render Blocks
   -------------------------------------------------------------------------- */

function renderBlocks() {
  const container = document.getElementById('blocks-list');
  const blocks = appState.scheduledBlocks || [];
  const calendarActions = document.getElementById('calendar-actions');

  if (blocks.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <p>No reading blocks generated</p>
        <p class="text-secondary">Set your preferences and generate blocks</p>
      </div>
    `;
    calendarActions.style.display = 'none';
    return;
  }

  calendarActions.style.display = '';

  let html = '';
  blocks.forEach(block => {
    html += `
      <div class="block-card">
        <div class="block-card-header">
          <span class="block-card-date">${formatDateLong(block.date)}</span>
          <span class="block-card-time">${block.startTime} — ${block.endTime}</span>
        </div>
        <div class="block-card-meta">
          <span class="badge badge-${getModeClass(block.readingMode)}">${capitalize(block.readingMode || 'standard')}</span>
          ${block.calendarEventLink
            ? `<a href="${escapeAttr(block.calendarEventLink)}" target="_blank" rel="noopener" class="block-card-link">📅 View in Calendar ↗</a>`
            : ''}
        </div>
    `;

    if (block.papers && block.papers.length > 0) {
      html += '<ul class="block-card-papers">';
      block.papers.forEach(paper => {
        html += `
          <li>
            <span class="paper-title">${escapeHtml(paper.title || 'Untitled')}</span>
            <span class="paper-authors">${escapeHtml(getCreatorSummary(paper.creators))}${paper.year ? ` (${paper.year})` : ''}</span>
          </li>
        `;
      });
      html += '</ul>';
    }

    html += '</div>';
  });

  container.innerHTML = html;
}

/* --------------------------------------------------------------------------
   Create Google Calendar Events
   -------------------------------------------------------------------------- */

async function handleCreateEvents() {
  const blocks = (appState.scheduledBlocks || []).filter(b => !b.calendarEventId);

  if (blocks.length === 0) {
    showToast('All blocks already have calendar events', 'info');
    return;
  }

  const btn = document.getElementById('btn-create-events');
  btn.disabled = true;
  btn.textContent = 'Creating events…';

  try {
    const result = await sendMessage({
      type: 'CALENDAR_CREATE_EVENTS',
      blocks,
    });

    if (result && result.success) {
      // Update blocks with event IDs and links
      const resultsMap = {};
      (result.results || []).forEach(r => {
        resultsMap[r.blockId] = r;
      });

      appState.scheduledBlocks = appState.scheduledBlocks.map(block => {
        if (resultsMap[block.id]) {
          return {
            ...block,
            calendarEventId: resultsMap[block.id].eventId,
            calendarEventLink: resultsMap[block.id].eventLink,
          };
        }
        return block;
      });

      renderBlocks();
      const count = (result.results || []).length;
      showToast(`Created ${count} calendar event${count !== 1 ? 's' : ''}`, 'success');
    } else {
      showToast('Failed to create calendar events', 'error');
    }
  } catch (err) {
    showToast('Failed to create events: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Create Google Calendar Events';
  }
}

/* --------------------------------------------------------------------------
   Clear Schedule
   -------------------------------------------------------------------------- */

async function handleClearSchedule() {
  if (!confirm('Clear all scheduled reading blocks? This cannot be undone.')) return;

  try {
    await sendMessage({ type: 'CLEAR_SCHEDULE' });
    appState.scheduledBlocks = [];
    renderBlocks();
    showToast('Schedule cleared', 'info');
  } catch (err) {
    showToast('Failed to clear schedule: ' + err.message, 'error');
  }
}

/* --------------------------------------------------------------------------
   Delete Calendar Events
   -------------------------------------------------------------------------- */

async function handleDeleteEvents() {
  const blocksWithEvents = (appState.scheduledBlocks || []).filter(b => b.calendarEventId);

  if (blocksWithEvents.length === 0) {
    showToast('No calendar events to delete', 'info');
    return;
  }

  if (!confirm(`Delete ${blocksWithEvents.length} calendar event(s)? This cannot be undone.`)) return;

  const btn = document.getElementById('btn-delete-events');
  btn.disabled = true;
  btn.textContent = 'Deleting…';

  try {
    const result = await sendMessage({
      type: 'DELETE_CALENDAR_EVENTS',
      blocks: blocksWithEvents,
    });

    if (result && result.success) {
      // Clear event IDs from blocks
      appState.scheduledBlocks = appState.scheduledBlocks.map(block => ({
        ...block,
        calendarEventId: null,
        calendarEventLink: null,
      }));
      renderBlocks();
      showToast('Calendar events deleted', 'info');
    } else {
      showToast('Failed to delete some events', 'error');
    }
  } catch (err) {
    showToast('Failed to delete events: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Delete Calendar Events';
  }
}

/* ==========================================================================
   LAST SYNC TIME
   ========================================================================== */

function updateLastSync() {
  const el = document.getElementById('last-sync');
  const syncTime = appState.lastSyncTime;

  if (!syncTime) {
    el.textContent = 'Never synced';
    return;
  }

  try {
    const date = new Date(syncTime);
    el.textContent = `Last synced: ${date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    })} at ${date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    })}`;
  } catch {
    el.textContent = 'Last synced: ' + syncTime;
  }
}

/* ==========================================================================
   TOAST NOTIFICATIONS
   ========================================================================== */

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  // Auto-dismiss after 3 seconds
  setTimeout(() => {
    toast.classList.add('toast-out');
    toast.addEventListener('animationend', () => toast.remove());
  }, 3000);
}

/* ==========================================================================
   ALERT HELPERS
   ========================================================================== */

function showAlert(el, message, type) {
  el.style.display = '';
  el.className = `alert alert-${type}`;
  el.textContent = message;
}

function hideAlert(el) {
  el.style.display = 'none';
}

/* ==========================================================================
   UTILITY FUNCTIONS
   ========================================================================== */

/**
 * Summarize creator names for display.
 * 0 creators → 'Unknown'
 * 1 → lastName
 * 2 → "lastName1 & lastName2"
 * 3+ → "lastName1 et al."
 */
function getCreatorSummary(creators) {
  if (!creators || creators.length === 0) return 'Unknown';
  const names = creators.map(c => c.lastName || c.name || 'Unknown');
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]} et al.`;
}

function formatDateLong(dateStr) {
  if (!dateStr) return '';
  try {
    const date = new Date(dateStr + 'T00:00:00');
    return date.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function getModeClass(mode) {
  const modeMap = {
    skim: 'skimmed',
    standard: 'scheduled',
    deep: 'important',
  };
  return modeMap[mode] || 'scheduled';
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function truncate(str, maxLen) {
  if (!str) return '';
  if (str.length <= maxLen) return str;
  return str.substring(0, maxLen) + '…';
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function escapeAttr(text) {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
