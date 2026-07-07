/* ==========================================================================
   Academic Reading Block — Popup Script
   Compact at-a-glance view of reading status and upcoming blocks
   ========================================================================== */

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

/* --------------------------------------------------------------------------
   Message Helper
   -------------------------------------------------------------------------- */

function sendMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve(response);
      }
    });
  });
}

/* --------------------------------------------------------------------------
   Initialization
   -------------------------------------------------------------------------- */

async function init() {
  // Wire up button handlers
  document.getElementById('btn-dashboard').addEventListener('click', openDashboard);
  document.getElementById('btn-sync').addEventListener('click', handleSync);
  document.getElementById('btn-generate').addEventListener('click', handleGenerate);

  // Load state and render
  try {
    const state = await sendMessage({ type: 'GET_STATE' });
    if (state) {
      renderState(state);
    } else {
      showSetupMessage();
    }
  } catch (err) {
    console.error('Failed to load state:', err);
    showSetupMessage();
  }
}

/* --------------------------------------------------------------------------
   Render State
   -------------------------------------------------------------------------- */

function renderState(state) {
  const {
    settings = {},
    cachedItems = [],
    itemStatuses = {},
    scheduledBlocks = [],
  } = state;

  // Connection dots
  updateConnectionDots(settings);

  // Check if Zotero is configured
  if (!settings.zoteroUserId || !settings.zoteroApiKey) {
    showSetupMessage();
    return;
  }

  // Stats
  updateStats(cachedItems, itemStatuses, scheduledBlocks);

  // Today's block
  const today = getTodayDateStr();
  const todayBlocks = scheduledBlocks.filter(b => b.date === today);
  renderBlockContent('today-block-content', todayBlocks, 'No reading block today');

  // Next block (first block after today)
  const futureBlocks = scheduledBlocks
    .filter(b => b.date > today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  const nextBlock = futureBlocks.length > 0 ? [futureBlocks[0]] : [];
  renderBlockContent('next-block-content', nextBlock, 'No upcoming blocks');
}

/* --------------------------------------------------------------------------
   Connection Dots
   -------------------------------------------------------------------------- */

function updateConnectionDots(settings) {
  const zoteroDot = document.getElementById('zotero-dot');
  const calendarDot = document.getElementById('calendar-dot');

  if (settings.zoteroUserId && settings.zoteroApiKey) {
    zoteroDot.classList.add('connected');
    zoteroDot.classList.remove('disconnected');
    zoteroDot.title = 'Zotero: Connected';
  } else {
    zoteroDot.classList.add('disconnected');
    zoteroDot.classList.remove('connected');
    zoteroDot.title = 'Zotero: Not connected';
  }

  if (settings.calendarConnected) {
    calendarDot.classList.add('connected');
    calendarDot.classList.remove('disconnected');
    calendarDot.title = 'Google Calendar: Connected';
  } else {
    calendarDot.classList.add('disconnected');
    calendarDot.classList.remove('connected');
    calendarDot.title = 'Google Calendar: Not connected';
  }
}

/* --------------------------------------------------------------------------
   Stats
   -------------------------------------------------------------------------- */

function updateStats(items, statuses, blocks) {
  // Queued = unread items (items without a 'read'/'skimmed' status)
  let queued = 0;
  let scheduled = 0;
  let read = 0;

  items.forEach(item => {
    const status = statuses[item.itemKey] || 'unread';
    switch (status) {
      case 'unread':
        queued++;
        break;
      case 'scheduled':
        scheduled++;
        break;
      case 'read':
      case 'skimmed':
        read++;
        break;
      case 'postponed':
        queued++; // postponed items are still in the queue
        break;
      case 'important':
        queued++; // important but unread items count as queued
        break;
    }
  });

  document.getElementById('stat-queued').textContent = queued;
  document.getElementById('stat-scheduled').textContent = scheduled;
  document.getElementById('stat-read').textContent = read;
}

/* --------------------------------------------------------------------------
   Block Rendering
   -------------------------------------------------------------------------- */

function renderBlockContent(containerId, blocks, emptyMessage) {
  const container = document.getElementById(containerId);

  if (!blocks || blocks.length === 0) {
    container.innerHTML = `<div class="empty-state empty-state-sm">${emptyMessage}</div>`;
    return;
  }

  const block = blocks[0]; // Show first block
  let html = `
    <div class="block-card-header">
      <span class="block-card-date">${formatDate(block.date)}</span>
      <span class="block-card-time">${block.startTime} — ${block.endTime}</span>
    </div>
    <div class="block-card-meta">
      <span class="badge badge-${getModeClass(block.readingMode)}">${capitalize(block.readingMode || 'standard')}</span>
    </div>
  `;

  if (block.papers && block.papers.length > 0) {
    html += '<ul class="block-card-papers">';
    block.papers.forEach(paper => {
      html += `
        <li>
          <span class="paper-title">${escapeHtml(paper.title || 'Untitled')}</span>
          <span class="paper-authors">${escapeHtml(getCreatorSummary(paper.creators))}</span>
        </li>
      `;
    });
    html += '</ul>';
  }

  if (block.calendarEventLink) {
    html += `
      <a href="${block.calendarEventLink}" target="_blank" class="block-card-link">
        📅 View in Calendar ↗
      </a>
    `;
  }

  container.innerHTML = html;
}

/* --------------------------------------------------------------------------
   Setup Message — shown when Zotero is not configured
   -------------------------------------------------------------------------- */

function showSetupMessage() {
  const content = document.querySelector('.popup-content');
  content.innerHTML = `
    <div class="empty-state" style="padding: 32px 16px;">
      <p style="font-size: 1.5rem; margin-bottom: 8px;">📚</p>
      <p style="font-weight: 500; color: var(--text-primary); margin-bottom: 4px;">Welcome!</p>
      <p>Open the Dashboard to connect Zotero and get started.</p>
    </div>
  `;
}

/* --------------------------------------------------------------------------
   Button Handlers
   -------------------------------------------------------------------------- */

function openDashboard() {
  chrome.runtime.openOptionsPage();
}

async function handleSync() {
  const btn = document.getElementById('btn-sync');
  btn.disabled = true;
  btn.textContent = 'Syncing…';

  try {
    const result = await sendMessage({ type: 'SYNC_ZOTERO' });
    if (result && result.success) {
      showToast(`Synced ${result.count || 0} items`, 'success');
      // Reload state to reflect changes
      const state = await sendMessage({ type: 'GET_STATE' });
      if (state) renderState(state);
    } else {
      showToast('Sync failed', 'error');
    }
  } catch (err) {
    showToast('Sync failed: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sync Zotero';
  }
}

async function handleGenerate() {
  const btn = document.getElementById('btn-generate');
  btn.disabled = true;
  btn.textContent = 'Generating…';

  try {
    const result = await sendMessage({ type: 'GENERATE_SCHEDULE' });
    if (result && result.success) {
      showToast(`Generated ${(result.blocks || []).length} blocks`, 'success');
      // Reload state
      const state = await sendMessage({ type: 'GET_STATE' });
      if (state) renderState(state);
    } else {
      showToast('Generation failed', 'error');
    }
  } catch (err) {
    showToast('Generation failed: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Generate Blocks';
  }
}

/* --------------------------------------------------------------------------
   Toast Notifications
   -------------------------------------------------------------------------- */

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

/* --------------------------------------------------------------------------
   Helper Utilities
   -------------------------------------------------------------------------- */

function formatDate(dateStr) {
  if (!dateStr) return '';
  try {
    const date = new Date(dateStr + 'T00:00:00');
    return date.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function getTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCreatorSummary(creators) {
  if (!creators || creators.length === 0) return 'Unknown';
  const names = creators.map(c => c.lastName || c.name || 'Unknown');
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]} et al.`;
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

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
