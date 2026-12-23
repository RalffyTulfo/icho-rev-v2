/* ==========================================================================
   IChO Trap-First Trainer — Namespaced Storage, Preferences & Progress
   - Uses icho_v2_* keys; deletes legacy icho_trainer_gh_v5 (token hygiene)
   - Graceful in-memory fallback when localStorage is unavailable / full
   - SM-2 spaced repetition, streaks, bookmarks, notes, drafts, export/import
   ========================================================================== */

import { todayIso, addDaysIso, daysBetween, deepClone, prefersReducedMotion } from './utils.js';

export const SCHEMA_VERSION = 2;

export const KEYS = {
  prefs: 'icho_v2_prefs',
  progress: 'icho_v2_progress',
  bookmarks: 'icho_v2_bookmarks',
  notes: 'icho_v2_notes',
  streak: 'icho_v2_streak',
  review: 'icho_v2_review',
  attempts: 'icho_v2_attempts',
  customCards: 'icho_v2_custom_cards',
  session: 'icho_v2_session',
  meta: 'icho_v2_meta',
  adminInteractions: 'icho_v2_admin_interactions',
};

const LEGACY_TOKEN_KEY = 'icho_trainer_gh_v5';
const LEGACY_CARDS_KEY = 'icho_trainer_cards_v5';

export const VALID_THEMES = ['light', 'dark', 'system'];
export const VALID_ACCENTS = ['terracotta', 'cobalt', 'forest', 'plum', 'ochre'];
export const VALID_TEXT_SIZES = ['sm', 'md', 'lg', 'xl'];
export const VALID_DENSITIES = ['compact', 'comfortable'];
export const VALID_MOTIONS = ['full', 'calm', 'off'];
export const VALID_TIMER_MODES = ['hidden', 'up', 'down'];
export const VALID_ORDERS = ['syllabus', 'shuffled', 'weakest'];

export const DEFAULT_PREFS = {
  theme: 'system',
  accent: 'terracotta',
  textSize: 'md',
  density: 'comfortable',
  motion: 'full',
  sound: false,
  soundVolume: 0.7,
  confetti: true,
  timerMode: 'hidden',
  order: 'syllabus',
  atomTally: true,
  skipLanding: false,
  dailyGoal: 10,
  trapFirstMode: true,
  showBeyondSyllabus: true,
  autoAdvance: false,
};

const DEFAULT_STREAK = {
  current: 0,
  best: 0,
  lastActiveDate: null,
  dailyLog: {},
};

const memoryFallback = new Map();
const listeners = new Map();
let storageBroken = false;
let initialized = false;
let legacyStatus = { deletedGhKey: false, legacyCardsCount: 0 };

function getRaw(key) {
  if (!storageBroken) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      storageBroken = true;
    }
  }
  return memoryFallback.has(key) ? memoryFallback.get(key) : null;
}

function setRaw(key, value) {
  memoryFallback.set(key, value);
  if (!storageBroken) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (err) {
      if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
        emit('quota', { key, error: err });
      } else {
        storageBroken = true;
      }
      return false;
    }
  }
  return true;
}

function removeRaw(key) {
  memoryFallback.delete(key);
  if (!storageBroken) {
    try {
      window.localStorage.removeItem(key);
    } catch (_) {
      storageBroken = true;
    }
  }
}

function readJSON(key, fallback) {
  const raw = getRaw(key);
  if (raw === null || raw === undefined) return deepClone(fallback);
  try {
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? deepClone(fallback) : parsed;
  } catch (_) {
    return deepClone(fallback);
  }
}

function writeJSON(key, val) {
  try {
    return setRaw(key, JSON.stringify(val));
  } catch (_) {
    return false;
  }
}

export function subscribe(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event)?.delete(fn);
}

function emit(event, payload) {
  const set = listeners.get(event);
  if (!set) return;
  for (const fn of set) {
    try { fn(payload); } catch (_) { /* keep notifying others */ }
  }
}

/**
 * Initialize storage: wipe legacy GitHub token key, inspect legacy v5 cards count,
 * seed reduced-motion preference on first visit, and apply prefs to <html>.
 */
export function initStorage() {
  if (initialized) return legacyStatus;
  initialized = true;

  // 1. Delete legacy GitHub token/settings key immediately for security hygiene
  try {
    if (getRaw(LEGACY_TOKEN_KEY) !== null) {
      removeRaw(LEGACY_TOKEN_KEY);
      legacyStatus.deletedGhKey = true;
    }
  } catch (_) { /* ignore */ }

  // 2. Inspect legacy v5 cards count without overwriting bundled 290 cards
  try {
    const legacyRaw = getRaw(LEGACY_CARDS_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed)) legacyStatus.legacyCardsCount = parsed.length;
    }
  } catch (_) { /* ignore */ }

  // 3. Seed metadata & respect OS reduced-motion preference on first launch
  const meta = readJSON(KEYS.meta, null);
  if (!meta) {
    const prefs = readJSON(KEYS.prefs, null);
    if (!prefs) {
      const initial = {
        ...DEFAULT_PREFS,
        motion: getSystemDefaultMotion(),
      };
      writeJSON(KEYS.prefs, initial);
    }
    writeJSON(KEYS.meta, {
      schemaVersion: SCHEMA_VERSION,
      createdAt: new Date().toISOString(),
      legacyDeletedGh: legacyStatus.deletedGhKey,
      legacyCardsCount: legacyStatus.legacyCardsCount,
    });
  } else if (legacyStatus.deletedGhKey) {
    writeJSON(KEYS.meta, { ...meta, legacyDeletedGh: true });
  }

  applyPrefsToDom(getPrefs());
  return legacyStatus;
}

export function getLegacyStatus() {
  return { ...legacyStatus };
}

export function getLegacyCardsBackup() {
  const parsed = readJSON(LEGACY_CARDS_KEY, null);
  return Array.isArray(parsed) ? parsed : null;
}

export function clearLegacyCards() {
  removeRaw(LEGACY_CARDS_KEY);
  legacyStatus.legacyCardsCount = 0;
}

/* --- Preferences --- */
function getSystemDefaultMotion() {
  return prefersReducedMotion() ? 'off' : 'full';
}

export function sanitizePrefs(raw) {
  const rawObj = raw && typeof raw === 'object' ? raw : {};
  const p = { ...DEFAULT_PREFS, ...rawObj };
  if (!VALID_THEMES.includes(p.theme)) p.theme = DEFAULT_PREFS.theme;
  if (!VALID_ACCENTS.includes(p.accent)) p.accent = DEFAULT_PREFS.accent;
  if (!VALID_TEXT_SIZES.includes(p.textSize)) p.textSize = DEFAULT_PREFS.textSize;
  if (!VALID_DENSITIES.includes(p.density)) p.density = DEFAULT_PREFS.density;
  if (!VALID_MOTIONS.includes(rawObj.motion)) p.motion = getSystemDefaultMotion();
  p.sound = Boolean(p.sound);
  const vol = Number(p.soundVolume);
  p.soundVolume = Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : DEFAULT_PREFS.soundVolume;
  p.confetti = Boolean(p.confetti);
  if (!VALID_TIMER_MODES.includes(p.timerMode)) p.timerMode = DEFAULT_PREFS.timerMode;
  if (!VALID_ORDERS.includes(p.order)) p.order = DEFAULT_PREFS.order;
  p.atomTally = Boolean(p.atomTally);
  p.skipLanding = Boolean(p.skipLanding);
  p.trapFirstMode = Boolean(p.trapFirstMode);
  p.showBeyondSyllabus = Boolean(p.showBeyondSyllabus);
  p.autoAdvance = Boolean(p.autoAdvance);
  const goal = parseInt(p.dailyGoal, 10);
  p.dailyGoal = Number.isFinite(goal) ? Math.min(100, Math.max(1, goal)) : DEFAULT_PREFS.dailyGoal;
  return p;
}

export function getPrefs() {
  return sanitizePrefs(readJSON(KEYS.prefs, null));
}

export function updatePrefs(partial) {
  const next = sanitizePrefs({ ...getPrefs(), ...(partial || {}) });
  writeJSON(KEYS.prefs, next);
  applyPrefsToDom(next);
  emit('prefs', next);
  return next;
}

export function getResolvedTheme(prefs = getPrefs()) {
  if (prefs.theme === 'dark' || prefs.theme === 'light') return prefs.theme;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyPrefsToDom(prefs = getPrefs()) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = prefs.theme;
  root.dataset.accent = prefs.accent;
  root.dataset.textSize = prefs.textSize;
  root.dataset.density = prefs.density;
  root.dataset.motion = prefs.motion;

  const resolved = getResolvedTheme(prefs);
  let metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#171614' : '#FAF9F5');
  }
}

/* --- Progress --- */
export function getProgressMap() {
  const data = readJSON(KEYS.progress, {});
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

export function getCardProgress(cardId) {
  const map = getProgressMap();
  return map[cardId] || {
    status: 'new',
    attempts: 0,
    correct: 0,
    trapHits: 0,
    lastSeen: null,
    lastResult: null,
    confidence: null,
    timeMs: 0,
  };
}

export function setCardStatus(cardId, status) {
  if (!cardId || !['new', 'mastered', 'review', 'trapped'].includes(status)) return;
  const map = getProgressMap();
  const prev = getCardProgress(cardId);
  map[cardId] = { ...prev, status, lastSeen: new Date().toISOString() };
  writeJSON(KEYS.progress, map);
  emit('progress', { cardId, record: map[cardId] });
}

export function recordCardResult(cardId, { correct, trapHit = false, confidence = null, timeMs = 0 } = {}) {
  if (!cardId) return null;
  const map = getProgressMap();
  const prev = getCardProgress(cardId);
  const attempts = (prev.attempts || 0) + 1;
  const correctCount = (prev.correct || 0) + (correct ? 1 : 0);
  const trapHits = (prev.trapHits || 0) + (trapHit ? 1 : 0);

  let status = 'review';
  if (trapHit && !correct) status = 'trapped';
  else if (correct && (confidence === 'sure' || confidence === null || prev.correct >= 1)) status = 'mastered';
  else if (correct && confidence === 'guessed') status = 'review';
  else if (!correct) status = 'review';

  const record = {
    status,
    attempts,
    correct: correctCount,
    trapHits,
    lastSeen: new Date().toISOString(),
    lastResult: correct ? 'correct' : 'wrong',
    confidence: confidence || prev.confidence || null,
    timeMs: Math.max(0, Math.round(Number(timeMs) || 0)),
  };

  map[cardId] = record;
  writeJSON(KEYS.progress, map);

  // Update SM-2 spaced repetition schedule
  const quality = correct
    ? (confidence === 'guessed' ? 3 : confidence === 'unsure' ? 4 : 5)
    : (trapHit ? 1 : 2);
  updateReviewSchedule(cardId, quality);

  // Update daily streak & goal count
  const streak = incrementDailyActivity();

  emit('progress', { cardId, record, streak });
  return { record, streak };
}

export function resetCardProgress(cardId) {
  const map = getProgressMap();
  delete map[cardId];
  writeJSON(KEYS.progress, map);
  const rev = getReviewMap();
  delete rev[cardId];
  writeJSON(KEYS.review, rev);
  emit('progress', { cardId, record: getCardProgress(cardId) });
}

/* --- Spaced Repetition (SM-2 lite) --- */
export function getReviewMap() {
  const data = readJSON(KEYS.review, {});
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

export const LEITNER_DAYS = [0, 1, 3, 7, 21];

export function getReviewRecord(cardId) {
  return getReviewMap()[cardId] || { box: 1, ease: 2.5, intervalDays: 0, reps: 0, dueDate: null };
}

function updateReviewSchedule(cardId, quality) {
  const map = getReviewMap();
  const prev = getReviewRecord(cardId);
  const today = todayIso();
  const prevBox = Math.min(5, Math.max(1, Number(prev.box || (prev.reps ? Math.min(5, prev.reps + 1) : 1))));
  let box = prevBox;
  let reps = Number(prev.reps || 0);

  if (quality < 3) {
    // Miss or trap hit returns to box 1 (due immediately: +0 days)
    box = 1;
    reps = 0;
  } else if (quality >= 4) {
    // Correct first try moves up one box (max 5)
    box = Math.min(5, prevBox + 1);
    reps += 1;
  } else {
    // Guessed / solved with help stays in current box
    box = prevBox;
  }
  const intervalDays = LEITNER_DAYS[box - 1];
  const ease = Math.max(1.3, Number(((prev.ease || 2.5) + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))).toFixed(2)));
  map[cardId] = {
    box,
    ease,
    intervalDays,
    reps,
    dueDate: addDaysIso(today, intervalDays),
    lastQuality: quality,
  };
  writeJSON(KEYS.review, map);
}

export function getDueCardIds(cardIds = null, refDate = todayIso()) {
  const map = getReviewMap();
  const out = [];
  const keys = cardIds || Object.keys(map);
  for (const id of keys) {
    const rec = map[id];
    if (rec && rec.dueDate && rec.dueDate <= refDate) out.push(id);
  }
  return out;
}

/* --- Daily Streak & Goal --- */
export function getStreak() {
  const raw = readJSON(KEYS.streak, DEFAULT_STREAK);
  const s = { ...DEFAULT_STREAK, ...(raw && typeof raw === 'object' ? raw : {}) };
  if (!s.dailyLog || typeof s.dailyLog !== 'object') s.dailyLog = {};
  // Check if current streak expired (missed > 1 day)
  const today = todayIso();
  if (s.lastActiveDate && daysBetween(s.lastActiveDate, today) > 1) {
    s.current = 0;
  }
  return s;
}

export function getTodayCount() {
  const s = getStreak();
  return Number(s.dailyLog[todayIso()] || 0);
}

function incrementDailyActivity() {
  const today = todayIso();
  const s = getStreak();
  const todayDone = Number(s.dailyLog[today] || 0) + 1;
  s.dailyLog[today] = todayDone;

  if (s.lastActiveDate !== today) {
    if (s.lastActiveDate && daysBetween(s.lastActiveDate, today) === 1) {
      s.current = (s.current || 0) + 1;
    } else {
      s.current = 1;
    }
    s.lastActiveDate = today;
  }
  if (s.current > (s.best || 0)) s.best = s.current;

  // Prune log older than 120 days to stay compact
  const cutoff = addDaysIso(today, -120);
  for (const k of Object.keys(s.dailyLog)) {
    if (k < cutoff) delete s.dailyLog[k];
  }

  writeJSON(KEYS.streak, s);
  emit('streak', s);
  return s;
}

export function getDailyHistory(days = 14) {
  const s = getStreak();
  const today = todayIso();
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDaysIso(today, -i);
    out.push({ date, count: Number(s.dailyLog[date] || 0) });
  }
  return out;
}

/* --- Bookmarks --- */
export function getBookmarks() {
  const arr = readJSON(KEYS.bookmarks, []);
  return Array.isArray(arr) ? arr.filter(x => typeof x === 'string') : [];
}

export function getBookmarkSet() {
  return new Set(getBookmarks());
}

export function isBookmarked(cardId) {
  return getBookmarkSet().has(cardId);
}

export function toggleBookmark(cardId) {
  if (!cardId) return false;
  const set = getBookmarkSet();
  let added = false;
  if (set.has(cardId)) {
    set.delete(cardId);
  } else {
    set.add(cardId);
    added = true;
  }
  writeJSON(KEYS.bookmarks, Array.from(set));
  emit('bookmarks', { cardId, added, list: Array.from(set) });
  return added;
}

/* --- Notes --- */
export function getAllNotes() {
  const obj = readJSON(KEYS.notes, {});
  return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
}

export function getNote(cardId) {
  return String(getAllNotes()[cardId] || '');
}

export function setNote(cardId, text) {
  if (!cardId) return;
  const notes = getAllNotes();
  const clean = String(text ?? '').trim();
  if (!clean) delete notes[cardId];
  else notes[cardId] = clean;
  writeJSON(KEYS.notes, notes);
  emit('notes', { cardId, text: clean });
}

/* --- Builder Drafts / Attempts --- */
function getAttemptsMap() {
  const obj = readJSON(KEYS.attempts, {});
  return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
}

export function saveDraft(cardId, partIndex, data) {
  if (!cardId) return;
  const map = getAttemptsMap();
  const key = `${cardId}::p${partIndex}`;
  map[key] = { data, updatedAt: Date.now() };
  // Keep at most 150 drafts
  const keys = Object.keys(map);
  if (keys.length > 150) {
    keys.sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0));
    while (keys.length > 150) delete map[keys.shift()];
  }
  writeJSON(KEYS.attempts, map);
}

export function getDraft(cardId, partIndex) {
  const entry = getAttemptsMap()[`${cardId}::p${partIndex}`];
  return entry ? entry.data : null;
}

export function clearDraft(cardId) {
  if (!cardId) return;
  const map = getAttemptsMap();
  const prefix = `${cardId}::`;
  for (const k of Object.keys(map)) {
    if (k.startsWith(prefix)) delete map[k];
  }
  writeJSON(KEYS.attempts, map);
}

/* --- Custom Cards & Overrides (Admin Editor) --- */
export function getCustomCards() {
  const arr = readJSON(KEYS.customCards, []);
  return Array.isArray(arr) ? arr.filter(c => c && typeof c === 'object' && typeof c.id === 'string') : [];
}

export function saveCustomCard(card) {
  if (!card || !card.id) return false;
  const list = getCustomCards();
  const idx = list.findIndex(c => c.id === card.id);
  const copy = deepClone(card);
  copy._modifiedAt = new Date().toISOString();
  if (idx >= 0) list[idx] = copy;
  else list.push(copy);
  const ok = writeJSON(KEYS.customCards, list);
  emit('customCards', list);
  return ok;
}

export function deleteCustomCard(cardId) {
  const list = getCustomCards().filter(c => c.id !== cardId);
  writeJSON(KEYS.customCards, list);
  emit('customCards', list);
}

export function replaceCustomCards(arr) {
  const clean = Array.isArray(arr) ? arr.filter(c => c && typeof c.id === 'string') : [];
  writeJSON(KEYS.customCards, clean);
  emit('customCards', clean);
}

/* --- Session State --- */
export function getSession() {
  const s = readJSON(KEYS.session, {});
  return s && typeof s === 'object' ? s : {};
}

export function patchSession(partial) {
  const next = { ...getSession(), ...(partial || {}) };
  writeJSON(KEYS.session, next);
  return next;
}

/* --- Export / Import / Reset --- */
export function exportUserData() {
  return {
    app: 'icho-trap-first-trainer',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    prefs: getPrefs(),
    progress: getProgressMap(),
    bookmarks: getBookmarks(),
    notes: getAllNotes(),
    streak: getStreak(),
    review: getReviewMap(),
    customCards: getCustomCards(),
  };
}

export function importUserData(payload, { merge = true } = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'Invalid backup file format (expected a JSON object).' };
  }
  const summary = { progress: 0, bookmarks: 0, notes: 0, customCards: 0 };

  if (payload.prefs && typeof payload.prefs === 'object') {
    const mergedPrefs = merge ? { ...getPrefs(), ...payload.prefs } : payload.prefs;
    updatePrefs(mergedPrefs);
  }
  if (payload.progress && typeof payload.progress === 'object' && !Array.isArray(payload.progress)) {
    const next = merge ? { ...getProgressMap(), ...payload.progress } : { ...payload.progress };
    writeJSON(KEYS.progress, next);
    summary.progress = Object.keys(payload.progress).length;
  }
  if (Array.isArray(payload.bookmarks)) {
    const valid = payload.bookmarks.filter(x => typeof x === 'string');
    const next = merge ? Array.from(new Set([...getBookmarks(), ...valid])) : Array.from(new Set(valid));
    writeJSON(KEYS.bookmarks, next);
    summary.bookmarks = valid.length;
  }
  if (payload.notes && typeof payload.notes === 'object' && !Array.isArray(payload.notes)) {
    const next = merge ? { ...getAllNotes() } : {};
    for (const [k, v] of Object.entries(payload.notes)) {
      if (typeof v === 'string' && v.trim()) {
        next[k] = v.trim();
        summary.notes += 1;
      }
    }
    writeJSON(KEYS.notes, next);
  }
  if (payload.streak && typeof payload.streak === 'object') {
    const incoming = payload.streak;
    if (merge) {
      const cur = getStreak();
      const log = { ...cur.dailyLog };
      if (incoming.dailyLog && typeof incoming.dailyLog === 'object') {
        for (const [d, c] of Object.entries(incoming.dailyLog)) {
          log[d] = Math.max(Number(log[d] || 0), Number(c || 0));
        }
      }
      writeJSON(KEYS.streak, {
        current: Math.max(cur.current || 0, Number(incoming.current || 0)),
        best: Math.max(cur.best || 0, Number(incoming.best || 0)),
        lastActiveDate: (incoming.lastActiveDate || '') > (cur.lastActiveDate || '') ? incoming.lastActiveDate : cur.lastActiveDate,
        dailyLog: log,
      });
    } else {
      writeJSON(KEYS.streak, { ...DEFAULT_STREAK, ...incoming });
    }
  }
  if (payload.review && typeof payload.review === 'object' && !Array.isArray(payload.review)) {
    const next = merge ? { ...getReviewMap(), ...payload.review } : { ...payload.review };
    writeJSON(KEYS.review, next);
  }
  if (Array.isArray(payload.customCards)) {
    const valid = payload.customCards.filter(c => c && typeof c === 'object' && typeof c.id === 'string');
    if (merge) {
      const byId = new Map(getCustomCards().map(c => [c.id, c]));
      for (const c of valid) byId.set(c.id, c);
      writeJSON(KEYS.customCards, Array.from(byId.values()));
    } else {
      writeJSON(KEYS.customCards, valid);
    }
    summary.customCards = valid.length;
  }

  emit('import', summary);
  return { ok: true, summary };
}

export function resetAllProgress({ keepBookmarks = true } = {}) {
  removeRaw(KEYS.progress);
  removeRaw(KEYS.review);
  removeRaw(KEYS.streak);
  removeRaw(KEYS.attempts);
  if (!keepBookmarks) removeRaw(KEYS.bookmarks);
  emit('reset', { keepBookmarks });
}

export function wipeAllData() {
  for (const k of Object.values(KEYS)) removeRaw(k);
  initialized = false;
  initStorage();
  emit('reset', { full: true });
}


/* --- Phase 2 Admin Interactions (Staging & Approval Queue) --- */
export function getAdminInteractions() {
  const raw = readJSON(KEYS.adminInteractions, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

export function getApprovedInteractions() {
  const all = getAdminInteractions();
  const out = {};
  for (const [id, entry] of Object.entries(all)) {
    if (entry && entry.approval === 'approved' && entry.interaction) {
      out[id] = entry.interaction;
    }
  }
  return out;
}

export function stageAdminInteractions(items) {
  if (!Array.isArray(items)) return 0;
  const all = getAdminInteractions();
  let count = 0;
  const now = new Date().toISOString();
  for (const inter of items) {
    if (!inter || typeof inter.id !== 'string' || !inter.id.trim()) continue;
    all[inter.id] = {
      interaction: deepClone(inter),
      approval: all[inter.id]?.approval === 'approved' ? 'pending' : 'pending',
      stagedAt: now,
      reviewedAt: null,
      reviewNote: '',
    };
    count += 1;
  }
  writeJSON(KEYS.adminInteractions, all);
  emit('adminInteractions', all);
  return count;
}

export function setInteractionApproval(cardId, approval, reviewNote = '') {
  const all = getAdminInteractions();
  if (!all[cardId]) return false;
  if (!['pending', 'approved', 'rejected'].includes(approval)) return false;
  all[cardId].approval = approval;
  all[cardId].reviewedAt = new Date().toISOString();
  if (reviewNote !== undefined) all[cardId].reviewNote = String(reviewNote || '');
  writeJSON(KEYS.adminInteractions, all);
  emit('adminInteractions', all);
  return true;
}

export function deleteAdminInteraction(cardId) {
  const all = getAdminInteractions();
  if (!all[cardId]) return false;
  delete all[cardId];
  writeJSON(KEYS.adminInteractions, all);
  emit('adminInteractions', all);
  return true;
}
