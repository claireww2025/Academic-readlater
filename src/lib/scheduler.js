/**
 * scheduler.js — Reading block scheduling algorithm for Academic Reading Block.
 *
 * Responsibilities:
 *  1. Filter and sort Zotero items by reading status / priority.
 *  2. Group items into blocks of N papers.
 *  3. Assign each block to the next valid calendar slot (respecting
 *     preferred reading days, max blocks per day/week, and existing blocks).
 *  4. Expose query helpers: today's block, next block, stats, etc.
 */

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Return the ISO-week number (Mon = first day) for a Date.
 * @param {Date} d
 * @returns {number}
 */
function isoWeekNumber(d) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  // Set to nearest Thursday: current date + 4 − day number (Mon=1…Sun=7)
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
}

/**
 * Format a date as YYYY-MM-DD.
 * @param {Date} d
 * @returns {string}
 */
function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Calculate an end-time string given a start time and duration in minutes.
 *
 * @param {string} startTime        'HH:MM'
 * @param {number} durationMinutes
 * @returns {string}                'HH:MM'
 */
export function formatTimeEnd(startTime, durationMinutes) {
  const [h, m] = startTime.split(':').map(Number);
  const totalMinutes = h * 60 + m + durationMinutes;
  const endH = Math.floor(totalMinutes / 60) % 24;
  const endM = totalMinutes % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

// ─── Date-slot finder ────────────────────────────────────────────────────────

/**
 * Find the next date that satisfies all scheduling constraints.
 *
 * @param {Date}     fromDate           Start searching from this date (inclusive)
 * @param {number[]} readingDays        Allowed days-of-week (0=Sun … 6=Sat)
 * @param {string[]} existingBlockDates Dates already occupied ('YYYY-MM-DD')
 * @param {number}   maxBlocksPerWeek   Cap per ISO week
 * @returns {Date|null}
 */
export function getNextAvailableDate(
  fromDate,
  readingDays,
  existingBlockDates,
  maxBlocksPerWeek
) {
  const MAX_LOOKAHEAD_DAYS = 90;
  const candidate = new Date(fromDate);

  for (let i = 0; i < MAX_LOOKAHEAD_DAYS; i++) {
    const dow = candidate.getDay(); // 0=Sun … 6=Sat

    // 1. Must be a preferred reading day
    if (!readingDays.includes(dow)) {
      candidate.setDate(candidate.getDate() + 1);
      continue;
    }

    const dateStr = toDateStr(candidate);

    // 2. Must not already have a block on this date
    if (existingBlockDates.includes(dateStr)) {
      candidate.setDate(candidate.getDate() + 1);
      continue;
    }

    // 3. Must not exceed maxBlocksPerWeek for this ISO week
    const weekNum = isoWeekNumber(candidate);
    const weekYear = candidate.getFullYear();
    const blocksThisWeek = existingBlockDates.filter((d) => {
      const dt = new Date(d + 'T00:00:00');
      return isoWeekNumber(dt) === weekNum && dt.getFullYear() === weekYear;
    }).length;

    if (blocksThisWeek >= maxBlocksPerWeek) {
      candidate.setDate(candidate.getDate() + 1);
      continue;
    }

    return new Date(candidate); // return a clone
  }

  // Safety — no slot found within 90 days
  return null;
}

// ─── Main scheduling function ────────────────────────────────────────────────

/**
 * Generate a full schedule of reading blocks from a pool of items.
 *
 * @param {Array}  items            Normalised Zotero items
 * @param {Object} preferences      readingPreferences object
 * @param {Object} statuses         { [itemKey]: statusString }
 * @param {Array}  existingBlocks   Previously scheduled blocks (to avoid conflicts)
 * @returns {Array}                 New block objects
 */
export function generateSchedule(items, preferences, statuses, existingBlocks = []) {
  // ── 1. Filter out items that are already done or scheduled ──
  const excludedStatuses = new Set(['read', 'skimmed', 'scheduled']);
  let pool = items.filter((item) => {
    const status = statuses[item.itemKey] || 'unread';
    return !excludedStatuses.has(status);
  });

  // ── 2. Remove items already present in existing blocks ──
  const scheduledItemKeys = new Set();
  for (const block of existingBlocks) {
    for (const paper of block.papers || []) {
      scheduledItemKeys.add(paper.itemKey);
    }
  }
  pool = pool.filter((item) => !scheduledItemKeys.has(item.itemKey));

  // ── 3. Sort by priority ──
  const statusPriority = {
    important: 0,
    unread: 1,
    postponed: 2
  };

  pool.sort((a, b) => {
    const sa = statuses[a.itemKey] || 'unread';
    const sb = statuses[b.itemKey] || 'unread';
    const pa = statusPriority[sa] ?? 3;
    const pb = statusPriority[sb] ?? 3;
    if (pa !== pb) return pa - pb;
    // Tie-break: oldest dateAdded first
    return (a.dateAdded || '').localeCompare(b.dateAdded || '');
  });

  // ── 4. Group into blocks of papersPerBlock ──
  const { papersPerBlock, startTime, blockDurationMinutes, readingMode, readingDays, maxBlocksPerWeek } =
    preferences;

  const groups = [];
  for (let i = 0; i < pool.length; i += papersPerBlock) {
    groups.push(pool.slice(i, i + papersPerBlock));
  }

  // ── 5. Assign each group to the next available slot ──
  const endTime = formatTimeEnd(startTime, blockDurationMinutes);

  // Track dates we've already assigned in this scheduling run
  const allBlockDates = existingBlocks.map((b) => b.date);
  const newBlocks = [];

  // Start from tomorrow
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);

  let searchFrom = new Date(tomorrow);

  for (const group of groups) {
    const slotDate = getNextAvailableDate(
      searchFrom,
      readingDays,
      allBlockDates,
      maxBlocksPerWeek
    );

    if (!slotDate) break; // no more slots available within 90-day window

    const dateStr = toDateStr(slotDate);
    allBlockDates.push(dateStr); // mark as occupied

    const block = {
      id: crypto.randomUUID(),
      date: dateStr,
      startTime,
      endTime,
      readingMode,
      papers: group.map((item) => ({
        itemKey: item.itemKey,
        title: item.title,
        creators: item.creators,
        year: item.year,
        DOI: item.DOI,
        url: item.url
      })),
      calendarEventId: null,
      calendarEventLink: null,
      createdAt: new Date().toISOString()
    };

    newBlocks.push(block);

    // Advance search to the day AFTER the just-assigned date
    searchFrom = new Date(slotDate);
    searchFrom.setDate(searchFrom.getDate() + 1);
  }

  return newBlocks;
}

// ─── Query helpers ───────────────────────────────────────────────────────────

/**
 * Return blocks whose date matches the given YYYY-MM-DD string.
 *
 * @param {Array}  blocks
 * @param {string} dateStr  'YYYY-MM-DD'
 * @returns {Array}
 */
export function getBlocksForDate(blocks, dateStr) {
  return blocks.filter((b) => b.date === dateStr);
}

/**
 * Return blocks that fall in the same ISO week as `dateStr`.
 *
 * @param {Array}  blocks
 * @param {string} dateStr
 * @returns {Array}
 */
export function getBlocksForWeek(blocks, dateStr) {
  const refDate = new Date(dateStr + 'T00:00:00');
  const targetWeek = isoWeekNumber(refDate);
  const targetYear = refDate.getFullYear();

  return blocks.filter((b) => {
    const d = new Date(b.date + 'T00:00:00');
    return isoWeekNumber(d) === targetWeek && d.getFullYear() === targetYear;
  });
}

/**
 * Get today's reading block (if any).
 *
 * @param {Array} blocks
 * @returns {Object|null}
 */
export function getTodayBlock(blocks) {
  const today = toDateStr(new Date());
  const matches = getBlocksForDate(blocks, today);
  return matches.length > 0 ? matches[0] : null;
}

/**
 * Get the next upcoming block (strictly after today).
 *
 * @param {Array} blocks
 * @returns {Object|null}
 */
export function getNextBlock(blocks) {
  const today = toDateStr(new Date());
  const future = blocks
    .filter((b) => b.date > today)
    .sort((a, b) => a.date.localeCompare(b.date));

  return future.length > 0 ? future[0] : null;
}

/**
 * Compute aggregate statistics.
 *
 * @param {Array}  items     Normalised items
 * @param {Object} statuses  { [itemKey]: status }
 * @param {Array}  blocks    Scheduled blocks
 * @returns {Object}
 */
export function getStats(items, statuses, blocks) {
  const stats = {
    total: items.length,
    unread: 0,
    scheduled: 0,
    read: 0,
    skimmed: 0,
    postponed: 0,
    important: 0,
    blocksScheduled: blocks.length,
    blocksWithEvents: blocks.filter((b) => b.calendarEventId).length
  };

  for (const item of items) {
    const s = statuses[item.itemKey] || 'unread';
    if (s in stats) {
      stats[s]++;
    }
  }

  return stats;
}
