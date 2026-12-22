/* ==========================================================================
   IChO Trap-First Trainer — Application Shell (Phases 1–5)
   Strict DOM construction (zero innerHTML / eval), offline-ready, accessible.
   ========================================================================== */

import {
  el, clear, icon, debounce, copyText, downloadFile, readFileAsText,
  showToast, announce, trapFocus, createCheckbox, safeJsonParse,
} from './utils.js';
import { renderMathText, renderEquation, isKatexAvailable } from './math.js';
import {
  initStorage, getPrefs, updatePrefs, getResolvedTheme, getLegacyStatus,
  getLegacyCardsBackup, clearLegacyCards, getSession, getProgressMap,
  getBookmarkSet, getDueCardIds, getStreak, getTodayCount, getCardProgress,
  recordCardResult, exportUserData, importUserData, resetAllProgress,
  wipeAllData, subscribe, VALID_THEMES, VALID_ACCENTS, VALID_TEXT_SIZES,
  VALID_DENSITIES, VALID_MOTIONS, VALID_ORDERS, VALID_TIMER_MODES,
} from './storage.js';
import {
  loadData, getCards, getCardById, getUnits, getSubunits, getStats,
  searchAll, getNextRecommendedCard, ELEMENTS, ICHO_CONSTANTS,
} from './data.js';
import { startRouter, navigate, getCurrentRoute, syncNavAria } from './router.js';
import {
  mountBackgroundOrbitals, triggerThemeIconSpin, createSkeleton,
  dissolveClear, burstConfetti,
} from './motion.js';
import { setSoundEnabled, playMilestone, playTick } from './sound.js';

import { renderLanding } from './views/landing.js';
import { renderLessons } from './views/lessons.js';
import { renderTrainer } from './views/trainer.js';
import { renderDeck } from './views/deck.js';
import { renderLabs } from './views/labs.js';

const APP_VERSION = '2.0.0';

const ACCENT_META = {
  terracotta: { label: 'Terracotta', hex: '#C96442' },
  cobalt:     { label: 'Cobalt',     hex: '#2563EB' },
  forest:     { label: 'Forest',     hex: '#2E6F40' },
  plum:       { label: 'Plum',       hex: '#7C3AED' },
  ochre:      { label: 'Ochre',      hex: '#9A6700' },
};

const TEXT_SIZE_LABELS = {
  sm: 'Small',
  md: 'Standard',
  lg: 'Large',
  xl: 'Extra Large',
};

const ORDER_LABELS = {
  syllabus: 'Syllabus order',
  shuffled: 'Shuffled',
  weakest:  'Weakest first',
};

const TIMER_LABELS = {
  hidden:    'Hidden',
  countup:   'Count up',
  countdown: 'Countdown',
};

const THEME_LABELS = {
  system: 'Device',
  light:  'Light',
  dark:   'Dark',
};

const MOTION_LABELS = {
  full: 'Full',
  calm: 'Calm',
  off:  'Off',
};

const DENSITY_LABELS = {
  comfortable: 'Comfortable',
  compact:     'Compact',
};

let activeCleanup = null;
let openOverlayClose = null;
let lastFocusEl = null;
let fabOpen = false;
let calcAns = 0;
let currentThemeWrap = null;
let headerElements = null;
let mainEl = null;
let printAreaEl = null;
let fabWrapEl = null;
let fabMenuEl = null;
let fabMainBtn = null;
let bannerHostEl = null;
let swRegistration = null;
let initialHashWasEmpty = false;

/* --------------------------------------------------------------------------
   Safe Recursive-Descent Scientific Calculator (no eval / no Function)
   -------------------------------------------------------------------------- */
const CALC_CONSTANTS = {
  pi: Math.PI,
  e: Math.E,
  R: 8.314462618,
  F: 96485.33212,
  Na: 6.02214076e23,
  h: 6.62607015e-34,
  c: 2.99792458e8,
  kB: 1.380649e-23,
};

function tokenizeCalc(expr) {
  const src = String(expr || '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\u2212/g, '-')
    .replace(/π/g, 'pi')
    .replace(/,/g, '');
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < src.length && /[0-9.]/.test(src[i])) {
        numStr += src[i++];
      }
      if (i < src.length && (src[i] === 'e' || src[i] === 'E')) {
        const next = src[i + 1];
        const next2 = src[i + 2];
        if (/[0-9]/.test(next) || ((next === '+' || next === '-') && /[0-9]/.test(next2))) {
          numStr += src[i++];
          if (src[i] === '+' || src[i] === '-') numStr += src[i++];
          while (i < src.length && /[0-9]/.test(src[i])) numStr += src[i++];
        }
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${numStr}"`);
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) id += src[i++];
      tokens.push({ type: 'id', value: id });
      continue;
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Unexpected symbol "${ch}"`);
  }
  return tokens;
}

function evalCalc(expr, ansVal = 0) {
  const tokens = tokenizeCalc(expr);
  if (!tokens.length) throw new Error('Enter an expression');
  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseExpr() {
    let left = parseTerm();
    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  }

  function parseUnary() {
    const t = peek();
    if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const v = parseUnary();
      return t.value === '-' ? -v : v;
    }
    return parsePower();
  }

  function parsePower() {
    let base = parsePrimary();
    if (peek() && peek().type === 'op' && peek().value === '^') {
      consume();
      const exp = parseUnary(); // right-associative
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Incomplete expression');
    if (t.type === 'num') { consume(); return t.value; }
    if (t.type === 'op' && t.value === '(') {
      consume();
      const v = parseExpr();
      if (!peek() || peek().type !== 'op' || peek().value !== ')') {
        throw new Error('Missing closing parenthesis');
      }
      consume();
      return v;
    }
    if (t.type === 'id') {
      const name = consume().value;
      if (peek() && peek().type === 'op' && peek().value === '(') {
        consume();
        const arg = parseExpr();
        if (!peek() || peek().type !== 'op' || peek().value !== ')') {
          throw new Error(`Missing ")" after ${name}(`);
        }
        consume();
        switch (name.toLowerCase()) {
          case 'sqrt': if (arg < 0) throw new Error('Square root of negative number'); return Math.sqrt(arg);
          case 'log':
          case 'log10': if (arg <= 0) throw new Error('log requires positive input'); return Math.log10(arg);
          case 'ln': if (arg <= 0) throw new Error('ln requires positive input'); return Math.log(arg);
          case 'exp': return Math.exp(arg);
          case 'abs': return Math.abs(arg);
          case 'sin': return Math.sin(arg);
          case 'cos': return Math.cos(arg);
          case 'tan': return Math.tan(arg);
          case 'asin': return Math.asin(arg);
          case 'acos': return Math.acos(arg);
          case 'atan': return Math.atan(arg);
          default: throw new Error(`Unknown function "${name}"`);
        }
      }
      if (name.toLowerCase() === 'ans') return ansVal;
      if (Object.prototype.hasOwnProperty.call(CALC_CONSTANTS, name)) return CALC_CONSTANTS[name];
      if (Object.prototype.hasOwnProperty.call(CALC_CONSTANTS, name.toLowerCase())) return CALC_CONSTANTS[name.toLowerCase()];
      throw new Error(`Unknown name "${name}"`);
    }
    throw new Error(`Unexpected token "${t.value}"`);
  }

  const result = parseExpr();
  if (pos < tokens.length) throw new Error(`Unexpected "${tokens[pos].value}"`);
  if (!Number.isFinite(result)) throw new Error('Result is not a finite number');
  return result;
}

function formatCalcResult(val) {
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 1e6 || abs < 1e-4) {
    return val.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return Number(val.toPrecision(10)).toString();
}

/* --------------------------------------------------------------------------
   Overlay Helper (accessible Modal & Drawer with Escape + Focus Trap)
   -------------------------------------------------------------------------- */
function closeActiveOverlay() {
  if (typeof openOverlayClose === 'function') {
    const fn = openOverlayClose;
    openOverlayClose = null;
    fn();
  }
}

function openModal({ title, bodyEl, maxWidth = '640px', ariaLabel = null, onOpen = null }) {
  closeActiveOverlay();
  closeFab();
  lastFocusEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const titleId = `modal-title-${Date.now()}`;
  const closeBtn = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-icon',
    'aria-label': 'Close dialog',
  }, icon('x', 18));

  const panel = el('div', {
    class: 'modal-panel',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': title ? titleId : null,
    'aria-label': !title ? (ariaLabel || 'Dialog') : null,
    style: { maxWidth },
  },
    el('div', { class: 'modal-header' },
      title ? el('h2', { id: titleId, style: { margin: 0, fontSize: 'var(--fs-lg)' } }, title) : el('span', {}),
      closeBtn
    ),
    el('div', { class: 'modal-body' }, bodyEl)
  );

  const backdrop = el('div', { class: 'modal-backdrop' }, panel);
  document.body.appendChild(backdrop);
  const releaseTrap = trapFocus(panel);

  const doClose = () => {
    releaseTrap();
    backdrop.remove();
    document.body.style.overflow = '';
    if (lastFocusEl && document.contains(lastFocusEl)) {
      try { lastFocusEl.focus(); } catch (_) {}
    }
    lastFocusEl = null;
  };

  closeBtn.addEventListener('click', () => closeActiveOverlay());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeActiveOverlay();
  });

  document.body.style.overflow = 'hidden';
  openOverlayClose = doClose;
  if (typeof onOpen === 'function') onOpen(panel);
  else closeBtn.focus();
  return doClose;
}

function openDrawer({ title, bodyEl, onOpen = null }) {
  closeActiveOverlay();
  closeFab();
  lastFocusEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const titleId = `drawer-title-${Date.now()}`;
  const closeBtn = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-icon',
    'aria-label': 'Close panel',
  }, icon('x', 18));

  const panel = el('div', {
    class: 'drawer-panel',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': titleId,
  },
    el('div', { class: 'drawer-header' },
      el('h2', { id: titleId, style: { margin: 0, fontSize: 'var(--fs-lg)' } }, title),
      closeBtn
    ),
    el('div', { class: 'drawer-body' }, bodyEl)
  );

  const backdrop = el('div', { class: 'drawer-backdrop' }, panel);
  document.body.appendChild(backdrop);
  const releaseTrap = trapFocus(panel);

  const doClose = () => {
    releaseTrap();
    backdrop.remove();
    document.body.style.overflow = '';
    if (lastFocusEl && document.contains(lastFocusEl)) {
      try { lastFocusEl.focus(); } catch (_) {}
    }
    lastFocusEl = null;
  };

  closeBtn.addEventListener('click', () => closeActiveOverlay());
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeActiveOverlay();
  });

  document.body.style.overflow = 'hidden';
  openOverlayClose = doClose;
  if (typeof onOpen === 'function') onOpen(panel);
  else closeBtn.focus();
  return doClose;
}

/* --------------------------------------------------------------------------
   Global Fuzzy Search Modal (Ctrl/Cmd + K)
   -------------------------------------------------------------------------- */
function renderHighlightedPlain(text, query) {
  const src = String(text || '');
  const q = String(query || '').trim();
  const frag = document.createDocumentFragment();
  if (!q) {
    frag.appendChild(document.createTextNode(src));
    return frag;
  }
  const tokens = q.split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length);
  const escaped = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) {
    frag.appendChild(document.createTextNode(src));
    return frag;
  }
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = src.split(re);
  for (const part of parts) {
    if (!part) continue;
    if (tokens.some(t => t.toLowerCase() === part.toLowerCase())) {
      frag.appendChild(el('mark', { class: 'search-hl' }, part));
    } else {
      frag.appendChild(document.createTextNode(part));
    }
  }
  return frag;
}

function openSearchModal() {
  const resultsEl = el('div', { class: 'cmd-results stack-sm', role: 'listbox', 'aria-label': 'Search results' });
  const input = el('input', {
    type: 'search',
    class: 'input',
    placeholder: 'Search cards, lessons, formulas, codes (e.g. Haber, 1.2.4, VSEPR)…',
    'aria-label': 'Search cards, lessons, formulas, and codes',
    autocomplete: 'off',
    style: { paddingLeft: '38px', paddingRight: '42px' },
  });
  const clearBtn = el('button', {
    type: 'button',
    class: 'search-clear-btn hidden',
    'aria-label': 'Clear search',
  }, icon('x', 16));

  const searchWrap = el('div', { class: 'search-wrap' },
    el('span', { class: 'search-icon', 'aria-hidden': 'true' }, icon('search', 16)),
    input,
    clearBtn
  );

  let flatItems = [];
  let activeIdx = -1;

  function updateActiveItem(nextIdx) {
    if (!flatItems.length) { activeIdx = -1; return; }
    activeIdx = (nextIdx + flatItems.length) % flatItems.length;
    flatItems.forEach((entry, idx) => {
      entry.btn.classList.toggle('is-active', idx === activeIdx);
      entry.btn.setAttribute('aria-selected', idx === activeIdx ? 'true' : 'false');
    });
    flatItems[activeIdx].btn.scrollIntoView({ block: 'nearest' });
  }

  function renderResults(rawQuery) {
    clear(resultsEl);
    flatItems = [];
    activeIdx = -1;
    const q = rawQuery.trim();
    clearBtn.classList.toggle('hidden', !q);

    if (!q) {
      resultsEl.appendChild(
        el('div', { class: 'muted', style: { fontSize: 'var(--fs-sm)', padding: 'var(--sp-3) var(--sp-1)' } },
          'Type any keyword, formula, unit code (e.g. 2.4.2), or concept. Use ↑/↓ and Enter to jump.')
      );
      return;
    }

    const res = searchAll(q, { limit: 18 });
    if (!res.total) {
      resultsEl.appendChild(
        el('div', { class: 'surface-subtle', style: { padding: 'var(--sp-4)', borderRadius: 'var(--radius-md)', textAlign: 'center' } },
          el('p', { style: { margin: 0, fontWeight: 600 } }, `No matches for "${q}"`),
          el('p', { class: 'muted', style: { margin: '6px 0 0', fontSize: 'var(--fs-sm)' } }, 'Try a shorter keyword or subunit code such as 1.1.1, 3.1, or Ksp.')
        )
      );
      return;
    }

    const addGroup = (label, rows) => {
      if (!rows.length) return;
      resultsEl.appendChild(el('div', { class: 'cmd-group-label' }, `${label} (${rows.length})`));
      for (const row of rows) {
        const idx = flatItems.length;
        const btn = el('button', {
          type: 'button',
          class: 'cmd-item',
          role: 'option',
          'aria-selected': 'false',
        },
          el('div', { class: 'row-between', style: { gap: 'var(--sp-2)', width: '100%' } },
            el('div', { style: { minWidth: 0, flex: '1' } },
              el('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap', marginBottom: '2px' } },
                row.code ? el('span', { class: 'badge badge-code mono' }, renderHighlightedPlain(row.code, q)) : null,
                el('span', { style: { fontWeight: 600, fontSize: 'var(--fs-sm)' } },
                  row.titleHasMath ? renderMathText(row.title) : renderHighlightedPlain(row.title, q))
              ),
              row.sub ? el('div', { class: 'muted', style: { fontSize: 'var(--fs-xs)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                row.subHasMath ? renderMathText(row.sub) : renderHighlightedPlain(row.sub, q)) : null
            ),
            el('span', { class: 'soft', 'aria-hidden': 'true' }, icon('arrowRight', 15))
          )
        );
        btn.addEventListener('click', () => {
          closeActiveOverlay();
          row.go();
        });
        btn.addEventListener('mouseenter', () => updateActiveItem(idx));
        resultsEl.appendChild(btn);
        flatItems.push({ btn, go: row.go });
      }
    };

    addGroup('Lessons', res.lessons.map(s => ({
      code: s.code,
      title: s.title,
      titleHasMath: String(s.title || '').includes('$'),
      sub: s.tldr || '',
      subHasMath: String(s.tldr || '').includes('$'),
      go: () => navigate('lessons', s.code),
    })));

    addGroup('Cards', res.cards.map(c => ({
      code: c.moduleCode || c.id,
      title: c.cleanTitle || c.title,
      titleHasMath: String(c.cleanTitle || c.title || '').includes('$'),
      sub: c.prompt || c.trapMisconception || '',
      subHasMath: String(c.prompt || c.trapMisconception || '').includes('$'),
      go: () => navigate('trainer', c.id),
    })));

    addGroup('Virtual Labs', res.labs.map(l => ({
      code: l.code || l.labType,
      title: l.label,
      titleHasMath: false,
      sub: `Subunits: ${(l.subunitCodes || []).join(', ')}`,
      subHasMath: false,
      go: () => navigate('labs', l.labType),
    })));

    updateActiveItem(0);
  }

  const debouncedSearch = debounce(() => renderResults(input.value), 120);
  input.addEventListener('input', debouncedSearch);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      updateActiveItem(activeIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      updateActiveItem(activeIdx - 1);
    } else if (e.key === 'Enter' && activeIdx >= 0 && flatItems[activeIdx]) {
      e.preventDefault();
      const target = flatItems[activeIdx];
      closeActiveOverlay();
      target.go();
    }
  });
  clearBtn.addEventListener('click', () => {
    dissolveClear(input, () => {
      renderResults('');
      input.focus();
    });
  });

  renderResults('');
  const body = el('div', { class: 'stack' }, searchWrap, resultsEl);
  openModal({
    title: 'Quick search',
    bodyEl: body,
    maxWidth: '680px',
    onOpen: () => input.focus(),
  });
}

/* --------------------------------------------------------------------------
   Settings Drawer (All Phase 3 Preferences + Export / Import / Reset)
   -------------------------------------------------------------------------- */
function makeSegmented(options, currentVal, labels, onSelect, ariaLabel) {
  const wrap = el('div', { class: 'row', role: 'group', 'aria-label': ariaLabel, style: { flexWrap: 'wrap', gap: '6px' } });
  const btns = new Map();
  const refresh = (val) => {
    for (const [k, b] of btns.entries()) {
      const active = k === val;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  };
  for (const opt of options) {
    const btn = el('button', {
      type: 'button',
      class: 'chip',
      'aria-pressed': opt === currentVal ? 'true' : 'false',
    }, labels[opt] || opt);
    btn.addEventListener('click', () => {
      refresh(opt);
      onSelect(opt);
    });
    btns.set(opt, btn);
    wrap.appendChild(btn);
  }
  refresh(currentVal);
  return wrap;
}

function openSettingsDrawer() {
  const prefs = getPrefs();
  const body = el('div', { class: 'stack' });

  // Appearance group
  const accentRow = el('div', { class: 'swatch-row', role: 'group', 'aria-label': 'Accent color' });
  const accentBtns = new Map();
  const syncSwatches = (val) => {
    for (const [k, b] of accentBtns.entries()) {
      b.classList.toggle('is-active', k === val);
      b.setAttribute('aria-pressed', k === val ? 'true' : 'false');
    }
  };
  for (const acc of VALID_ACCENTS) {
    const meta = ACCENT_META[acc] || { label: acc, hex: '#C96442' };
    const b = el('button', {
      type: 'button',
      class: 'swatch-btn',
      title: meta.label,
      'aria-label': `Accent: ${meta.label}`,
      'aria-pressed': acc === prefs.accent ? 'true' : 'false',
    }, el('span', { class: 'swatch-dot', style: { background: meta.hex } }), el('span', {}, meta.label));
    b.addEventListener('click', () => {
      updatePrefs({ accent: acc });
      syncSwatches(acc);
    });
    accentBtns.set(acc, b);
    accentRow.appendChild(b);
  }
  syncSwatches(prefs.accent);

  body.appendChild(el('div', { class: 'setting-group stack-sm' },
    el('h3', { style: { margin: 0, fontSize: 'var(--fs-sm)', textTransform: 'uppercase', letterSpacing: '0.05em' }, class: 'soft' }, 'Appearance'),
    el('div', { class: 'setting-row' },
      el('span', { class: 'field-label', style: { margin: 0 } }, 'Theme'),
      makeSegmented(VALID_THEMES, prefs.theme, THEME_LABELS, (v) => {
        updatePrefs({ theme: v });
        syncThemeButton();
      }, 'Theme')
    ),
    el('div', { class: 'stack-sm' },
      el('span', { class: 'field-label', style: { margin: 0 } }, 'Accent colour (WCAG 4.5:1+)'),
      accentRow
    ),
    el('div', { class: 'setting-row' },
      el('span', { class: 'field-label', style: { margin: 0 } }, 'Text size'),
      makeSegmented(VALID_TEXT_SIZES, prefs.textSize, TEXT_SIZE_LABELS, (v) => updatePrefs({ textSize: v }), 'Text size')
    ),
    el('div', { class: 'setting-row' },
      el('span', { class: 'field-label', style: { margin: 0 } }, 'Card spacing'),
      makeSegmented(VALID_DENSITIES, prefs.density, DENSITY_LABELS, (v) => updatePrefs({ density: v }), 'Card spacing')
    )
  ));

  // Motion & Sound group
  const volValLabel = el('span', { class: 'mono muted', style: { fontSize: 'var(--fs-xs)' } }, `${Math.round((prefs.soundVolume ?? 0.7) * 100)}%`);
  const volSlider = el('input', {
    type: 'range',
    min: '0',
    max: '100',
    step: '5',
    value: String(Math.round((prefs.soundVolume ?? 0.7) * 100)),
    'aria-label': 'Sound volume',
    style: { width: '140px' },
  });
  volSlider.addEventListener('input', () => {
    const vol = Number(volSlider.value) / 100;
    volValLabel.textContent = `${volSlider.value}%`;
    updatePrefs({ soundVolume: vol });
  });

  body.appendChild(el('div', { class: 'setting-group stack-sm' },
    el('h3', { style: { margin: 0, fontSize: 'var(--fs-sm)', textTransform: 'uppercase', letterSpacing: '0.05em' }, class: 'soft' }, 'Motion & Sound'),
    el('div', { class: 'setting-row' },
      el('span', { class: 'field-label', style: { margin: 0 } }, 'Motion'),
      makeSegmented(VALID_MOTIONS, prefs.motion, MOTION_LABELS, (v) => updatePrefs({ motion: v }), 'Motion level')
    ),
    createCheckbox({
      id: 'set-sound',
      label: 'Play gentle sound cues (off by default)',
      checked: Boolean(prefs.sound),
      onChange: (checked) => {
        updatePrefs({ sound: checked });
        setSoundEnabled(checked);
        if (checked) playTick();
      },
    }),
    el('div', { class: 'setting-row' },
      el('label', { class: 'field-label', style: { margin: 0 } }, 'Sound volume'),
      el('div', { class: 'row', style: { gap: '8px' } }, volSlider, volValLabel)
    ),
    createCheckbox({
      id: 'set-confetti',
      label: 'Milestone confetti bursts',
      checked: Boolean(prefs.confetti),
      onChange: (checked) => updatePrefs({ confetti: checked }),
    })
  ));

  // Study Preferences group
  const goalInput = el('input', {
    type: 'number',
    class: 'input',
    min: '1',
    max: '100',
    value: String(prefs.dailyGoal || 10),
    'aria-label': 'Daily card goal',
    style: { width: '90px' },
  });
  goalInput.addEventListener('change', () => {
    const val = Math.max(1, Math.min(100, Math.round(Number(goalInput.value) || 10)));
    goalInput.value = String(val);
    updatePrefs({ dailyGoal: val });
  });

  body.appendChild(el('div', { class: 'setting-group stack-sm' },
    el('h3', { style: { margin: 0, fontSize: 'var(--fs-sm)', textTransform: 'uppercase', letterSpacing: '0.05em' }, class: 'soft' }, 'Study'),
    el('div', { class: 'setting-row' },
      el('span', { class: 'field-label', style: { margin: 0 } }, 'Card order'),
      makeSegmented(VALID_ORDERS, prefs.order, ORDER_LABELS, (v) => updatePrefs({ order: v }), 'Study card order')
    ),
    el('div', { class: 'setting-row' },
      el('span', { class: 'field-label', style: { margin: 0 } }, 'Timer'),
      makeSegmented(VALID_TIMER_MODES, prefs.timerMode, TIMER_LABELS, (v) => updatePrefs({ timerMode: v }), 'Timer mode')
    ),
    el('div', { class: 'setting-row' },
      el('span', { class: 'field-label', style: { margin: 0 } }, 'Daily goal (cards)'),
      goalInput
    ),
    createCheckbox({
      id: 'set-atom-tally',
      label: 'Show live atom tally helper in equation balancing',
      checked: Boolean(prefs.atomTally),
      onChange: (checked) => updatePrefs({ atomTally: checked }),
    }),
    createCheckbox({
      id: 'set-trap-first',
      label: 'Trap-first mode (prompt misconception check first)',
      checked: Boolean(prefs.trapFirstMode),
      onChange: (checked) => updatePrefs({ trapFirstMode: checked }),
    }),
    createCheckbox({
      id: 'set-beyond',
      label: 'Include beyond-syllabus stretch cards',
      checked: Boolean(prefs.showBeyondSyllabus),
      onChange: (checked) => updatePrefs({ showBeyondSyllabus: checked }),
    }),
    createCheckbox({
      id: 'set-auto-adv',
      label: 'Auto-advance after marking a card',
      checked: Boolean(prefs.autoAdvance),
      onChange: (checked) => updatePrefs({ autoAdvance: checked }),
    }),
    createCheckbox({
      id: 'set-skip-landing',
      label: 'Skip landing page on next visit (open Trainer directly)',
      checked: Boolean(prefs.skipLanding),
      onChange: (checked) => updatePrefs({ skipLanding: checked }),
    })
  ));

  // Print Unit Summary
  const unitSelect = el('select', { class: 'select', 'aria-label': 'Unit to print' });
  for (const u of getUnits()) {
    unitSelect.appendChild(el('option', { value: u.id }, `Unit ${u.id} (${u.cardCount} cards)`));
  }
  const printBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, icon('printer', 16), 'Print summary');
  printBtn.addEventListener('click', () => {
    closeActiveOverlay();
    printUnitSummary(unitSelect.value);
  });

  body.appendChild(el('div', { class: 'setting-group stack-sm' },
    el('h3', { style: { margin: 0, fontSize: 'var(--fs-sm)', textTransform: 'uppercase', letterSpacing: '0.05em' }, class: 'soft' }, 'Print Summary'),
    el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, unitSelect, printBtn)
  ));

  // Data Export / Import / Reset
  const exportBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, icon('download', 16), 'Export progress');
  exportBtn.addEventListener('click', () => {
    const payload = exportUserData();
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`icho-progress-${stamp}.json`, JSON.stringify(payload, null, 2));
    showToast('Progress exported to JSON file.', 'sage');
  });

  const fileInput = el('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', 'aria-label': 'Import progress file' });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const txt = await readFileAsText(file);
      const parsed = safeJsonParse(txt, null);
      if (!parsed) throw new Error('File is not valid JSON.');
      const res = importUserData(parsed, { merge: true });
      if (!res.ok) throw new Error(res.error || 'Import failed.');
      showToast(`Progress imported (${res.summary.progress} card records, ${res.summary.bookmarks} bookmarks).`, 'sage');
      rerenderCurrentRoute();
    } catch (err) {
      showToast(err.message || 'Could not import progress file.', 'trap', 5000);
    }
  });
  const importBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, icon('upload', 16), 'Import progress');
  importBtn.addEventListener('click', () => fileInput.click());

  const resetBtn = el('button', { type: 'button', class: 'btn btn-danger btn-sm' }, icon('trash', 16), 'Reset progress…');
  resetBtn.addEventListener('click', () => openResetConfirmModal('progress'));

  const wipeBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, 'Wipe all local data…');
  wipeBtn.addEventListener('click', () => openResetConfirmModal('all'));

  body.appendChild(el('div', { class: 'setting-group stack-sm' },
    el('h3', { style: { margin: 0, fontSize: 'var(--fs-sm)', textTransform: 'uppercase', letterSpacing: '0.05em' }, class: 'soft' }, 'Backup & Reset'),
    el('p', { class: 'muted', style: { margin: 0, fontSize: 'var(--fs-xs)' } }, 'All progress stays on this device only. No account or server is used.'),
    el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, exportBtn, importBtn, fileInput),
    el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', marginTop: '4px' } }, resetBtn, wipeBtn)
  ));

  body.appendChild(el('div', { class: 'muted', style: { fontSize: 'var(--fs-xs)', paddingTop: '4px' } },
    `IChO Trap-First Trainer v${APP_VERSION} · Self-hosted KaTeX: ${isKatexAvailable() ? 'ready' : 'plain-text fallback'}`
  ));

  openDrawer({ title: 'Settings', bodyEl: body });
}

function openResetConfirmModal(scope = 'progress') {
  const keyword = scope === 'all' ? 'DELETE' : 'RESET';
  const input = el('input', {
    type: 'text',
    class: 'input mono',
    placeholder: `Type ${keyword} to confirm`,
    'aria-label': `Type ${keyword} to confirm`,
  });
  const confirmBtn = el('button', { type: 'button', class: 'btn btn-danger', disabled: true },
    scope === 'all' ? 'Wipe everything' : 'Reset study progress');
  input.addEventListener('input', () => {
    confirmBtn.disabled = input.value.trim().toUpperCase() !== keyword;
  });
  confirmBtn.addEventListener('click', () => {
    if (scope === 'all') {
      wipeAllData();
      showToast('All local data cleared.', 'info');
    } else {
      resetAllProgress({ keepBookmarks: true });
      showToast('Study progress reset (bookmarks kept).', 'info');
    }
    closeActiveOverlay();
    syncThemeButton();
    rerenderCurrentRoute();
  });
  const cancelBtn = el('button', { type: 'button', class: 'btn btn-ghost' }, 'Cancel');
  cancelBtn.addEventListener('click', () => closeActiveOverlay());

  const body = el('div', { class: 'stack' },
    el('p', { style: { margin: 0 } },
      scope === 'all'
        ? 'This erases preferences, progress, bookmarks, notes, and streaks from this browser. Export a backup first if you might want them later.'
        : 'This clears card mastery, review boxes, attempt history, and daily streak (your bookmarks remain).'
    ),
    el('label', { class: 'stack-sm' },
      el('span', { class: 'field-label', style: { margin: 0 } }, `Type ${keyword} to enable the button:`),
      input
    ),
    el('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } }, cancelBtn, confirmBtn)
  );
  openModal({ title: scope === 'all' ? 'Wipe all local data?' : 'Reset study progress?', bodyEl: body, maxWidth: '460px' });
}

/* --------------------------------------------------------------------------
   Tools Drawer: Periodic Table, Constants, Calculator, Report, Shortcuts
   -------------------------------------------------------------------------- */
function buildPeriodicTablePanel() {
  const detail = el('div', { class: 'surface-subtle', style: { padding: 'var(--sp-3)', borderRadius: 'var(--radius-md)', minHeight: '62px' } },
    el('span', { class: 'muted', style: { fontSize: 'var(--fs-sm)' } }, 'Tap an element to inspect atomic number, mass, group, period, and block.')
  );
  const grid = el('div', { class: 'ptable-grid', role: 'grid', 'aria-label': 'Periodic table' });

  for (const row of ELEMENTS) {
    // Support array tuple [z, sym, name, mass, group, period, block] OR object
    const z = Array.isArray(row) ? row[0] : row.z;
    const sym = Array.isArray(row) ? row[1] : row.sym;
    const name = Array.isArray(row) ? row[2] : row.name;
    const mass = Array.isArray(row) ? row[3] : row.mass;
    const grp = Array.isArray(row) ? row[4] : row.group;
    const per = Array.isArray(row) ? row[5] : row.period;
    const blk = Array.isArray(row) ? row[6] : row.block;

    const btn = el('button', {
      type: 'button',
      class: 'pt-cell',
      title: `${name} (${z})`,
      'aria-label': `${name}, atomic number ${z}, mass ${mass}`,
      style: {
        gridColumn: String(grp),
        gridRow: String(per),
      },
    },
      el('span', { class: 'soft', style: { fontSize: '0.58rem' } }, String(z)),
      el('strong', {}, sym),
      el('span', { class: 'muted', style: { fontSize: '0.56rem' } }, String(mass))
    );
    btn.addEventListener('click', () => {
      clear(detail);
      detail.appendChild(el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
        el('div', { class: 'row', style: { gap: '10px' } },
          el('span', { class: 'badge badge-accent mono' }, `Z = ${z}`),
          el('strong', { style: { fontSize: 'var(--fs-lg)' } }, `${sym} — ${name}`)
        ),
        el('span', { class: 'mono muted', style: { fontSize: 'var(--fs-sm)' } }, `${mass} g mol⁻¹`)
      ));
      detail.appendChild(el('div', { class: 'muted', style: { fontSize: 'var(--fs-xs)', marginTop: '4px' } },
        `Period ${per} · Group ${grp} · ${blk}-block`
      ));
    });
    grid.appendChild(btn);
  }

  return el('div', { class: 'stack-sm' },
    detail,
    el('div', { class: 'ptable-scroll' }, grid),
    el('p', { class: 'muted', style: { margin: 0, fontSize: 'var(--fs-xs)' } },
      'Compact reference grid. Scroll horizontally on narrow phones.'
    )
  );
}

function buildConstantsPanel() {
  const list = el('div', { class: 'stack-sm' });
  for (const c of ICHO_CONSTANTS) {
    const copyBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': `Copy ${c.name}` }, 'Copy');
    copyBtn.addEventListener('click', async () => {
      const ok = await copyText(`${c.sym} = ${c.val}`);
      showToast(ok ? `Copied ${c.sym}.` : 'Clipboard unavailable.', ok ? 'sage' : 'warn');
    });
    list.appendChild(el('div', {
      class: 'surface-subtle row-between',
      style: { padding: 'var(--sp-3)', borderRadius: 'var(--radius-md)', gap: 'var(--sp-2)' },
    },
      el('div', { style: { minWidth: 0, flex: '1' } },
        el('div', { class: 'row', style: { gap: '8px' } },
          el('span', { class: 'badge badge-code mono' }, c.sym),
          el('strong', { style: { fontSize: 'var(--fs-sm)' } }, c.name)
        ),
        el('div', { class: 'mono muted', style: { fontSize: 'var(--fs-xs)', marginTop: '4px', wordBreak: 'break-word' } }, c.val)
      ),
      copyBtn
    ));
  }
  return list;
}

function buildCalculatorPanel() {
  const displayErr = el('div', { class: 'muted', style: { fontSize: 'var(--fs-xs)', minHeight: '18px', color: 'var(--trap)' } });
  const ansLine = el('div', { class: 'mono muted', style: { fontSize: 'var(--fs-xs)', textAlign: 'right' } }, `Ans = ${formatCalcResult(calcAns)}`);
  const exprInput = el('input', {
    type: 'text',
    class: 'input mono',
    placeholder: 'e.g. -log(2.5e-4) or R*298.15*ln(10)/F',
    'aria-label': 'Calculator expression',
    style: { fontSize: 'var(--fs-base)', textAlign: 'right' },
  });
  const resultEl = el('div', { class: 'calc-display mono', 'aria-live': 'polite' }, '0');

  function runCalc() {
    displayErr.textContent = '';
    try {
      const val = evalCalc(exprInput.value, calcAns);
      calcAns = val;
      resultEl.textContent = formatCalcResult(val);
      ansLine.textContent = `Ans = ${formatCalcResult(calcAns)}`;
    } catch (err) {
      displayErr.textContent = err.message || 'Invalid expression';
    }
  }

  function insertText(tok) {
    const s = exprInput.selectionStart ?? exprInput.value.length;
    const e = exprInput.selectionEnd ?? exprInput.value.length;
    exprInput.value = exprInput.value.slice(0, s) + tok + exprInput.value.slice(e);
    const next = s + tok.length;
    exprInput.focus();
    try { exprInput.setSelectionRange(next, next); } catch (_) {}
  }

  exprInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runCalc();
    }
  });

  const grid = el('div', { class: 'calc-grid' });
  const keys = [
    ['C', () => { exprInput.value = ''; resultEl.textContent = '0'; displayErr.textContent = ''; }],
    ['⌫', () => { exprInput.value = exprInput.value.slice(0, -1); exprInput.focus(); }],
    ['(', () => insertText('(')],
    [')', () => insertText(')')],
    ['log', () => insertText('log(')],
    ['ln', () => insertText('ln(')],
    ['√', () => insertText('sqrt(')],
    ['^', () => insertText('^')],
    ['7', () => insertText('7')],
    ['8', () => insertText('8')],
    ['9', () => insertText('9')],
    ['÷', () => insertText('/')],
    ['4', () => insertText('4')],
    ['5', () => insertText('5')],
    ['6', () => insertText('6')],
    ['×', () => insertText('*')],
    ['1', () => insertText('1')],
    ['2', () => insertText('2')],
    ['3', () => insertText('3')],
    ['−', () => insertText('-')],
    ['0', () => insertText('0')],
    ['.', () => insertText('.')],
    ['e±', () => insertText('e')],
    ['+', () => insertText('+')],
  ];
  for (const [label, fn] of keys) {
    const b = el('button', { type: 'button', class: 'btn btn-ghost btn-sm mono' }, label);
    b.addEventListener('click', fn);
    grid.appendChild(b);
  }

  const constRow = el('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } });
  for (const sym of ['R', 'F', 'Na', 'h', 'c', 'kB', 'pi', 'Ans']) {
    const b = el('button', { type: 'button', class: 'chip mono' }, sym);
    b.addEventListener('click', () => insertText(sym));
    constRow.appendChild(b);
  }

  const eqBtn = el('button', { type: 'button', class: 'btn btn-primary', style: { width: '100%' } }, 'Calculate (=)');
  eqBtn.addEventListener('click', runCalc);

  return el('div', { class: 'stack-sm' },
    ansLine,
    resultEl,
    exprInput,
    displayErr,
    eqBtn,
    constRow,
    grid,
    el('p', { class: 'muted', style: { margin: 0, fontSize: 'var(--fs-xs)' } },
      'Supports log (base 10), ln, sqrt, exp, sin/cos/tan (radians), scientific notation (1.6e-19), and constants above.'
    )
  );
}

function buildReportPanel(card = null) {
  const r = getCurrentRoute();
  const activeCard = card || (r.route === 'trainer' && r.param ? getCardById(r.param) : null);
  const noteInput = el('textarea', {
    class: 'textarea',
    rows: '4',
    placeholder: 'Describe what looks wrong (e.g. typo, wrong sign, layout issue, unclear trap)…',
    'aria-label': 'Problem description',
  });
  const preview = el('pre', {
    class: 'surface-subtle mono',
    style: { padding: 'var(--sp-3)', borderRadius: 'var(--radius-md)', fontSize: 'var(--fs-xs)', overflowX: 'auto', margin: 0, whiteSpace: 'pre-wrap' },
  });

  const buildPayload = () => {
    const ua = navigator.userAgent || 'unknown';
    const vw = `${window.innerWidth}x${window.innerHeight}`;
    return [
      `IChO Trap-First Trainer Bug/Content Report (v${APP_VERSION})`,
      `Card ID: ${activeCard ? activeCard.id : '(none open)'}`,
      activeCard ? `Module: ${activeCard.moduleCode} — ${activeCard.cleanTitle}` : null,
      `Route: ${window.location.hash || '#/'}`,
      `Viewport: ${vw}`,
      `Device: ${ua}`,
      `Note: ${noteInput.value.trim() || '(no note added)'}`,
    ].filter(Boolean).join('\n');
  };

  preview.textContent = buildPayload();
  noteInput.addEventListener('input', () => { preview.textContent = buildPayload(); });

  const copyBtn = el('button', { type: 'button', class: 'btn btn-primary' }, 'Copy report text');
  copyBtn.addEventListener('click', async () => {
    const ok = await copyText(buildPayload());
    showToast(ok ? 'Report copied — paste it into a message or email to send.' : 'Could not access clipboard. Select and copy manually.', ok ? 'sage' : 'warn', 4500);
  });

  return el('div', { class: 'stack-sm' },
    el('p', { class: 'muted', style: { margin: 0, fontSize: 'var(--fs-sm)' } },
      'Nothing is sent automatically. Copy the formatted report below and send it to your teacher.'
    ),
    el('label', { class: 'stack-sm' },
      el('span', { class: 'field-label', style: { margin: 0 } }, 'Your note'),
      noteInput
    ),
    preview,
    copyBtn
  );
}

function buildShortcutsPanel() {
  const rows = [
    ['Ctrl / Cmd + K', 'Open quick search'],
    ['?', 'Show keyboard shortcuts'],
    ['Esc', 'Close active dialog, drawer, or menu'],
    ['← / →', 'Previous / Next card (in Trainer)'],
    ['Enter', 'Check answer (in interactive builder)'],
    ['H', 'Next hint (in interactive builder)'],
    ['Z', 'Undo last step (in interactive builder)'],
    ['B', 'Toggle bookmark on current card'],
  ];
  const list = el('div', { class: 'stack-sm' });
  for (const [key, desc] of rows) {
    list.appendChild(el('div', { class: 'setting-row' },
      el('kbd', { class: 'kbd-hint mono' }, key),
      el('span', { class: 'muted', style: { fontSize: 'var(--fs-sm)' } }, desc)
    ));
  }
  return list;
}

function openToolsDrawer(initialTab = 'calc', reportCard = null) {
  const tabs = [
    { id: 'ptable',    label: 'Table',     build: () => buildPeriodicTablePanel() },
    { id: 'constants', label: 'Constants', build: () => buildConstantsPanel() },
    { id: 'calc',      label: 'Calc',      build: () => buildCalculatorPanel() },
    { id: 'report',    label: 'Report',    build: () => buildReportPanel(reportCard) },
    { id: 'keys',      label: 'Keys',      build: () => buildShortcutsPanel() },
  ];
  const host = el('div', { class: 'stack-sm' });
  const bar = el('div', { class: 'row', role: 'tablist', 'aria-label': 'Study tools', style: { flexWrap: 'wrap', gap: '6px' } });
  const btns = new Map();

  const activate = (id) => {
    const t = tabs.find(x => x.id === id) || tabs[0];
    for (const [k, b] of btns.entries()) {
      const active = k === t.id;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    clear(host);
    host.appendChild(t.build());
  };

  for (const t of tabs) {
    const b = el('button', { type: 'button', class: 'chip', role: 'tab', 'aria-selected': 'false' }, t.label);
    b.addEventListener('click', () => activate(t.id));
    btns.set(t.id, b);
    bar.appendChild(b);
  }

  activate(initialTab);
  openDrawer({ title: 'Study tools', bodyEl: el('div', { class: 'stack' }, bar, host) });
}

/* --------------------------------------------------------------------------
   Exam Mode Modal (No hints, timed session, trap summary)
   -------------------------------------------------------------------------- */
function openExamModal(presetUnits = null) {
  const units = getUnits();
  const chosenUnits = new Set(presetUnits && presetUnits.length ? presetUnits : units.map(u => u.id));
  const unitRow = el('div', { class: 'row', style: { flexWrap: 'wrap', gap: '6px' } });
  for (const u of units) {
    const cb = createCheckbox({
      id: `exam-u-${u.id}`,
      label: `Unit ${u.id}`,
      checked: chosenUnits.has(u.id),
      onChange: (ck) => { if (ck) chosenUnits.add(u.id); else chosenUnits.delete(u.id); },
    });
    unitRow.appendChild(cb);
  }
  const countSel = el('select', { class: 'select', 'aria-label': 'Number of cards' },
    ...['5', '10', '15', '20'].map(n => el('option', { value: n, selected: n === '10' ? 'selected' : null }, `${n} cards`))
  );
  const minsSel = el('select', { class: 'select', 'aria-label': 'Time limit' },
    ...['10', '20', '30', '45', '60'].map(n => el('option', { value: n, selected: n === '20' ? 'selected' : null }, `${n} minutes`))
  );
  const startBtn = el('button', { type: 'button', class: 'btn btn-primary' }, 'Start timed exam');

  const body = el('div', { class: 'stack' },
    el('p', { class: 'muted', style: { margin: 0, fontSize: 'var(--fs-sm)' } },
      'Hints are hidden until you submit. Results report every trap hit and link missed cards for retry.'
    ),
    el('div', { class: 'stack-sm' }, el('span', { class: 'field-label', style: { margin: 0 } }, 'Units'), unitRow),
    el('div', { class: 'row', style: { gap: '12px', flexWrap: 'wrap' } },
      el('label', { class: 'stack-sm', style: { flex: '1', minWidth: '140px' } },
        el('span', { class: 'field-label', style: { margin: 0 } }, 'Questions'), countSel
      ),
      el('label', { class: 'stack-sm', style: { flex: '1', minWidth: '140px' } },
        el('span', { class: 'field-label', style: { margin: 0 } }, 'Time limit'), minsSel
      )
    ),
    startBtn
  );

  startBtn.addEventListener('click', () => {
    const pool = getCards().filter(c => chosenUnits.has(c.unit));
    if (!pool.length) {
      showToast('Select at least one unit with cards.', 'warn');
      return;
    }
    const copy = pool.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    const picked = copy.slice(0, Math.min(Number(countSel.value), copy.length));
    const totalSec = Number(minsSel.value) * 60;
    runExamSession(picked, totalSec);
  });

  openModal({ title: 'Exam mode', bodyEl: body, maxWidth: '540px' });
}

function runExamSession(cards, totalSeconds) {
  let idx = 0;
  let remaining = totalSeconds;
  let finished = false;
  const results = cards.map(c => ({ card: c, scratch: '', outcome: null })); // 'correct' | 'trap' | 'missed'

  const timerBadge = el('span', { class: 'badge badge-warn mono', 'aria-live': 'off' });
  const progLabel = el('span', { class: 'muted', style: { fontSize: 'var(--fs-sm)' } });
  const stage = el('div', { class: 'stack' });
  const host = el('div', { class: 'stack' },
    el('div', { class: 'row-between' }, progLabel, timerBadge),
    stage
  );

  const fmtTime = (s) => {
    const mm = String(Math.floor(Math.max(0, s) / 60)).padStart(2, '0');
    const ss = String(Math.max(0, s) % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };
  timerBadge.textContent = fmtTime(remaining);

  const intervalId = window.setInterval(() => {
    if (finished) return;
    remaining -= 1;
    timerBadge.textContent = fmtTime(remaining);
    if (remaining <= 0) finishExam();
  }, 1000);

  function finishExam() {
    if (finished) return;
    finished = true;
    window.clearInterval(intervalId);
    let correct = 0;
    let traps = 0;
    const reviewRows = [];
    for (const r of results) {
      if (r.outcome === 'correct') {
        correct += 1;
        recordCardResult(r.card.id, { correct: true, trapHit: false });
      } else if (r.outcome === 'trap') {
        traps += 1;
        recordCardResult(r.card.id, { correct: false, trapHit: true });
      } else if (r.outcome === 'missed') {
        recordCardResult(r.card.id, { correct: false, trapHit: false });
      }
      if (r.outcome !== 'correct') reviewRows.push(r);
    }
    const pct = Math.round((correct / cards.length) * 100);
    if (pct >= 80) {
      playMilestone();
      burstConfetti({ count: 36 });
    }
    progLabel.textContent = 'Exam complete';
    timerBadge.textContent = `Time left: ${fmtTime(remaining)}`;
    clear(stage);
    stage.appendChild(el('div', { class: 'callout callout-sage' },
      el('div', { class: 'callout-title' }, `Score: ${correct} / ${cards.length} (${pct}%)`),
      el('p', { style: { margin: 0, fontSize: 'var(--fs-sm)' } },
        `Traps hit: ${traps} · Unanswered or missed: ${cards.length - correct - traps}`
      )
    ));
    if (reviewRows.length) {
      stage.appendChild(el('h3', { style: { margin: 0, fontSize: 'var(--fs-base)' } }, 'Traps & cards to review'));
      const list = el('div', { class: 'stack-sm' });
      for (const r of reviewRows) {
        const goBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, 'Open card');
        goBtn.addEventListener('click', () => {
          closeActiveOverlay();
          navigate('trainer', r.card.id);
        });
        list.appendChild(el('div', {
          class: 'surface-subtle stack-sm',
          style: { padding: 'var(--sp-3)', borderRadius: 'var(--radius-md)' },
        },
          el('div', { class: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
            el('span', { style: { fontWeight: 600, fontSize: 'var(--fs-sm)' } },
              `${r.card.moduleCode}: ${r.card.cleanTitle}`
            ),
            el('span', { class: r.outcome === 'trap' ? 'badge badge-trap' : 'badge badge-warn' },
              r.outcome === 'trap' ? 'Trap hit' : (r.outcome === 'missed' ? 'Missed' : 'Unanswered')
            )
          ),
          r.card.trapMisconception
            ? el('div', { class: 'muted', style: { fontSize: 'var(--fs-xs)' } }, 'Trap: ', renderMathText(r.card.trapMisconception))
            : null,
          goBtn
        ));
      }
      stage.appendChild(list);
    }
    const doneBtn = el('button', { type: 'button', class: 'btn btn-primary' }, 'Close & retry mistakes');
    doneBtn.addEventListener('click', () => {
      closeActiveOverlay();
      if (reviewRows.length) navigate('trainer', null, { mode: 'mistakes' });
    });
    stage.appendChild(doneBtn);
  }

  function renderQuestion() {
    const item = results[idx];
    const c = item.card;
    progLabel.textContent = `Question ${idx + 1} of ${cards.length} · ${c.moduleCode}`;
    clear(stage);

    const scratch = el('textarea', {
      class: 'textarea',
      rows: '4',
      placeholder: 'Write your reasoning or numeric answer before revealing the solution…',
      'aria-label': 'Exam scratchpad',
    });
    scratch.value = item.scratch;
    scratch.addEventListener('input', () => { item.scratch = scratch.value; });

    const revealBox = el('div', { class: 'stack-sm hidden' });
    const revBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Reveal solution & self-mark');
    revBtn.addEventListener('click', () => {
      revealBox.classList.remove('hidden');
      revBtn.disabled = true;
    });

    const markRow = el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } });
    const setOutcome = (out, btn) => {
      item.outcome = out;
      for (const child of markRow.children) child.classList.remove('is-selected');
      btn.classList.add('is-selected');
    };
    const bOk = el('button', { type: 'button', class: 'btn btn-sage btn-sm' }, icon('check', 15), 'Correct');
    const bTrap = el('button', { type: 'button', class: 'btn btn-trap btn-sm' }, icon('alert', 15), 'Fell for trap');
    const bMiss = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, icon('x', 15), 'Missed');
    bOk.addEventListener('click', () => setOutcome('correct', bOk));
    bTrap.addEventListener('click', () => setOutcome('trap', bTrap));
    bMiss.addEventListener('click', () => setOutcome('missed', bMiss));
    markRow.append(bOk, bTrap, bMiss);

    revealBox.appendChild(el('div', { class: 'callout callout-trap' },
      el('div', { class: 'callout-title' }, 'Trap to watch'),
      renderMathText(c.trapMisconception || c.trapWhy || 'Compare your working carefully against the mark scheme.')
    ));
    if (c.workedSolution) {
      revealBox.appendChild(el('div', { class: 'surface-subtle', style: { padding: 'var(--sp-3)', borderRadius: 'var(--radius-md)', fontSize: 'var(--fs-sm)' } },
        renderMathText(c.workedSolution)
      ));
    }
    revealBox.appendChild(markRow);

    const prevBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', disabled: idx === 0 }, icon('arrowLeft', 15), 'Prev');
    prevBtn.addEventListener('click', () => { idx -= 1; renderQuestion(); });
    const nextBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' },
      idx < cards.length - 1 ? 'Next' : 'Finish & score',
      icon('arrowRight', 15)
    );
    nextBtn.addEventListener('click', () => {
      if (idx < cards.length - 1) { idx += 1; renderQuestion(); }
      else finishExam();
    });

    stage.append(
      el('h3', { style: { margin: 0, fontSize: 'var(--fs-lg)' } }, renderMathText(c.cleanTitle)),
      el('div', { class: 'trainer-prompt' }, renderMathText(c.prompt || c.question || '')),
      scratch,
      revBtn,
      revealBox,
      el('div', { class: 'row-between', style: { marginTop: 'var(--sp-2)' } }, prevBtn, nextBtn)
    );
  }

  renderQuestion();
  const baseClose = openModal({ title: 'Exam session (no hints)', bodyEl: host, maxWidth: '720px' });
  const prevClose = openOverlayClose;
  openOverlayClose = () => {
    finished = true;
    window.clearInterval(intervalId);
    if (prevClose) prevClose();
    else baseClose();
  };
}

/* --------------------------------------------------------------------------
   Print Unit Summary (Clean .print-only sheet)
   -------------------------------------------------------------------------- */
function printUnitSummary(unitId) {
  if (!printAreaEl) return;
  clear(printAreaEl);
  const subs = getSubunits(unitId);
  printAreaEl.appendChild(el('h1', { style: { marginTop: 0 } }, `IChO Trap-First Trainer — Unit ${unitId} Summary`));
  printAreaEl.appendChild(el('p', { class: 'muted' }, `Generated ${new Date().toLocaleDateString()} · ${subs.length} subunits`));
  for (const s of subs) {
    const traps = (s.cards || []).filter(c => c.trapMisconception || c.trapWhy);
    const eqWrap = el('div', { class: 'stack-sm' });
    for (const eq of (s.keyEquations || []).slice(0, 6)) {
      eqWrap.appendChild(el('div', { class: 'mono', style: { fontSize: '0.88rem' } }, renderEquation(eq)));
    }
    const trapList = el('ul', { style: { margin: '4px 0 0', paddingLeft: '18px' } });
    for (const t of traps.slice(0, 5)) {
      trapList.appendChild(el('li', { style: { marginBottom: '4px' } },
        el('strong', {}, `${t.moduleCode}: `),
        renderMathText(t.trapMisconception || t.trapWhy)
      ));
    }
    printAreaEl.appendChild(el('section', { class: 'lesson-print-item', style: { marginBottom: '18px', borderTop: '1px solid #ccc', paddingTop: '10px' } },
      el('h2', { style: { fontSize: '1.15rem', margin: '0 0 6px' } }, `${s.code} — ${s.title}`),
      s.tldr ? el('p', { style: { margin: '0 0 6px' } }, el('strong', {}, 'TL;DR: '), renderMathText(s.tldr)) : null,
      s.lessonCore ? el('p', { style: { margin: '0 0 8px' } }, renderMathText(s.lessonCore)) : null,
      eqWrap,
      traps.length ? el('div', { style: { marginTop: '6px' } }, el('strong', {}, 'Key Traps:'), trapList) : null
    ));
  }
  window.print();
}

/* --------------------------------------------------------------------------
   Gooey "+" Floating Action Button
   -------------------------------------------------------------------------- */
function closeFab() {
  fabOpen = false;
  if (fabWrapEl) fabWrapEl.classList.remove('is-open');
  if (fabMenuEl) fabMenuEl.classList.add('hidden');
  if (fabMainBtn) fabMainBtn.setAttribute('aria-expanded', 'false');
}

function toggleFab() {
  fabOpen = !fabOpen;
  if (fabWrapEl) fabWrapEl.classList.toggle('is-open', fabOpen);
  if (fabMenuEl) fabMenuEl.classList.toggle('hidden', !fabOpen);
  if (fabMainBtn) fabMainBtn.setAttribute('aria-expanded', fabOpen ? 'true' : 'false');
}

function buildFab() {
  const items = [
    { id: 'calc',      label: 'Calculator',      ic: 'calculator', fn: () => openToolsDrawer('calc') },
    { id: 'ptable',    label: 'Periodic table',  ic: 'table',      fn: () => openToolsDrawer('ptable') },
    { id: 'constants', label: 'Constants',       ic: 'sparkles',   fn: () => openToolsDrawer('constants') },
    { id: 'report',    label: 'Report problem',  ic: 'alert',      fn: () => openToolsDrawer('report') },
  ];
  fabMenuEl = el('div', { class: 'fab-menu hidden', role: 'menu', 'aria-label': 'Quick study tools' });
  for (const it of items) {
    const b = el('button', { type: 'button', class: 'fab-item', role: 'menuitem' },
      icon(it.ic, 16), el('span', {}, it.label)
    );
    b.addEventListener('click', () => { closeFab(); it.fn(); });
    fabMenuEl.appendChild(b);
  }
  fabMainBtn = el('button', {
    type: 'button',
    class: 'fab-main',
    'aria-label': 'Open study tools menu',
    'aria-expanded': 'false',
    'aria-haspopup': 'menu',
  }, el('span', { class: 'fab-plus', 'aria-hidden': 'true' }, icon('plus', 22)));
  fabMainBtn.addEventListener('click', toggleFab);

  fabWrapEl = el('div', { class: 'fab-wrap no-print' }, fabMainBtn, fabMenuEl);
  document.addEventListener('click', (e) => {
    if (fabOpen && fabWrapEl && !fabWrapEl.contains(e.target)) closeFab();
  });
  return fabWrapEl;
}

/* --------------------------------------------------------------------------
   Header, Bottom Nav & Theme Toggle
   -------------------------------------------------------------------------- */
function syncThemeButton() {
  if (!currentThemeWrap) return;
  const resolved = getResolvedTheme();
  clear(currentThemeWrap);
  currentThemeWrap.appendChild(icon(resolved === 'dark' ? 'sun' : 'moon', 18));
}

function buildShell() {
  const skipLink = el('a', { href: '#main-content', class: 'skip-link' }, 'Skip to content');

  const brandBtn = el('button', {
    type: 'button',
    class: 'brand-btn',
    'aria-label': 'IChO Trap-First Trainer home',
  },
    el('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'IChO'),
    el('span', { class: 'brand-text-sub' }, 'Trap-First Trainer')
  );
  brandBtn.addEventListener('click', () => navigate('landing'));

  const navItems = [
    { route: 'lessons', label: 'Lessons', ic: 'book' },
    { route: 'trainer', label: 'Trainer', ic: 'target' },
    { route: 'labs',    label: 'Labs',    ic: 'flask' },
    { route: 'deck',    label: 'Deck',    ic: 'grid' },
  ];

  const desktopNav = el('nav', { class: 'desktop-nav row', 'aria-label': 'Primary' });
  const bottomNav = el('nav', { class: 'bottom-nav no-print', 'aria-label': 'Mobile navigation' });

  for (const item of navItems) {
    const dLink = el('a', {
      href: `#/${item.route}`,
      class: 'nav-tab',
      'data-nav-route': item.route,
    }, icon(item.ic, 16), el('span', {}, item.label));
    desktopNav.appendChild(dLink);

    const mLink = el('a', {
      href: `#/${item.route}`,
      class: 'bottom-nav-item',
      'data-nav-route': item.route,
    }, icon(item.ic, 18), el('span', {}, item.label));
    bottomNav.appendChild(mLink);
  }

  const searchBtn = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm btn-search-trigger',
    'aria-label': 'Search cards and lessons (Ctrl+K)',
  }, icon('search', 16), el('span', { class: 'search-label' }, 'Search'), el('kbd', { class: 'kbd-hint mono' }, 'Ctrl+K'));
  searchBtn.addEventListener('click', openSearchModal);

  currentThemeWrap = el('span', { class: 'theme-icon-wrap', 'aria-hidden': 'true' });
  syncThemeButton();
  const themeBtn = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-icon',
    'aria-label': 'Toggle light and dark theme',
  }, currentThemeWrap);
  themeBtn.addEventListener('click', () => {
    const next = getResolvedTheme() === 'dark' ? 'light' : 'dark';
    triggerThemeIconSpin(currentThemeWrap);
    updatePrefs({ theme: next });
    syncThemeButton();
  });

  const settingsBtn = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-icon',
    'aria-label': 'Open settings',
  }, icon('settings', 18));
  settingsBtn.addEventListener('click', openSettingsDrawer);

  const header = el('header', { class: 'site-header no-print' },
    el('div', { class: 'container header-inner' },
      brandBtn,
      desktopNav,
      el('div', { class: 'header-actions row', style: { gap: '4px' } },
        searchBtn,
        themeBtn,
        settingsBtn
      )
    )
  );

  bannerHostEl = el('div', { class: 'container no-print', style: { marginTop: 'var(--sp-3)' } });
  mainEl = el('main', { id: 'main-content', class: 'app-main', tabindex: '-1' });
  printAreaEl = el('div', { class: 'print-only container', 'aria-hidden': 'true' });

  const root = document.getElementById('app') || document.body;
  clear(root);
  root.append(skipLink, header, bannerHostEl, mainEl, printAreaEl, bottomNav, buildFab());
  headerElements = { header, bottomNav };
}

/* --------------------------------------------------------------------------
   Legacy Migration Notices & Offline Service Worker
   -------------------------------------------------------------------------- */
function showLegacyNotices() {
  const legacy = getLegacyStatus();
  if (legacy.deletedGhKey) {
    showToast('Legacy GitHub token removed from this device for security.', 'info', 4800);
  }
  if (legacy.legacyCardsCount > 0 && bannerHostEl) {
    const dlBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, icon('download', 14), 'Export backup');
    dlBtn.addEventListener('click', () => {
      const backup = getLegacyCardsBackup();
      downloadFile('legacy-icho-cards-v5-backup.json', JSON.stringify(backup || [], null, 2));
    });
    const clrBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, 'Clear old key');
    const bar = el('div', { class: 'status-banner is-info row-between', style: { flexWrap: 'wrap', gap: '8px', marginBottom: 'var(--sp-2)' } },
      el('span', { style: { fontSize: 'var(--fs-sm)' } },
        `Found ${legacy.legacyCardsCount} legacy card(s) under icho_trainer_cards_v5. Progress is preserved safely under v2 keys.`
      ),
      el('div', { class: 'row', style: { gap: '6px' } }, dlBtn, clrBtn)
    );
    clrBtn.addEventListener('click', () => {
      clearLegacyCards();
      bar.remove();
      showToast('Legacy card key cleared.', 'info');
    });
    bannerHostEl.appendChild(bar);
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  const allowed = proto === 'https:' || host === 'localhost' || host === '127.0.0.1';
  if (!allowed) return;

  navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
    swRegistration = reg;
    const showUpdateBanner = (worker) => {
      if (!bannerHostEl || bannerHostEl.querySelector('.sw-update-banner')) return;
      const reloadBtn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Refresh now');
      const dismissBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, 'Later');
      const bar = el('div', { class: 'status-banner is-sage sw-update-banner row-between', style: { flexWrap: 'wrap', gap: '8px', marginBottom: 'var(--sp-2)' } },
        el('span', { style: { fontSize: 'var(--fs-sm)', fontWeight: 500 } }, 'A newer version of IChO Trap-First Trainer is ready.'),
        el('div', { class: 'row', style: { gap: '6px' } }, reloadBtn, dismissBtn)
      );
      reloadBtn.addEventListener('click', () => {
        worker.postMessage({ type: 'SKIP_WAITING' });
      });
      dismissBtn.addEventListener('click', () => bar.remove());
      bannerHostEl.appendChild(bar);
    };

    if (reg.waiting) showUpdateBanner(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const incoming = reg.installing;
      if (!incoming) return;
      incoming.addEventListener('statechange', () => {
        if (incoming.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBanner(incoming);
        }
      });
    });
  }).catch(() => {
    // Non-fatal offline registration error (e.g. private browsing)
  });

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

/* --------------------------------------------------------------------------
   Route Rendering
   -------------------------------------------------------------------------- */
let lastRouteObj = null;

function mountRoute(routeObj) {
  lastRouteObj = routeObj;
  closeFab();
  if (typeof activeCleanup === 'function') {
    try { activeCleanup(); } catch (_) {}
    activeCleanup = null;
  }
  if (!mainEl) return;
  clear(mainEl);

  const r = routeObj.route;
  if (r === 'landing') {
    activeCleanup = renderLanding(mainEl);
  } else if (r === 'lessons') {
    activeCleanup = renderLessons(mainEl, routeObj.param);
  } else if (r === 'trainer') {
    activeCleanup = renderTrainer(mainEl, routeObj.param, routeObj.query || {}, {
      onReport: (card) => openToolsDrawer('report', card),
      onStatsChange: () => {},
    });
  } else if (r === 'deck') {
    activeCleanup = renderDeck(mainEl, routeObj.query || {}, {
      onOpenExam: (units) => openExamModal(units),
    });
  } else if (r === 'labs') {
    activeCleanup = renderLabs(mainEl, routeObj.param);
  } else {
    activeCleanup = renderLanding(mainEl);
  }
  syncNavAria(r);
}

function rerenderCurrentRoute() {
  if (lastRouteObj) mountRoute(lastRouteObj);
}

/* --------------------------------------------------------------------------
   Global Keyboard Shortcuts
   -------------------------------------------------------------------------- */
function bindGlobalKeys() {
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearchModal();
      return;
    }
    if (e.key === 'Escape') {
      if (openOverlayClose) { e.preventDefault(); closeActiveOverlay(); return; }
      if (fabOpen) { e.preventDefault(); closeFab(); return; }
    }
    const tag = (e.target?.tagName || '').toLowerCase();
    const editing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
    if (!editing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
      e.preventDefault();
      openToolsDrawer('keys');
    }
  });
}

/* --------------------------------------------------------------------------
   Boot Sequence
   -------------------------------------------------------------------------- */
async function boot() {
  initialHashWasEmpty = !window.location.hash || window.location.hash === '#' || window.location.hash === '#/';
  initStorage();
  const prefs = getPrefs();
  setSoundEnabled(Boolean(prefs.sound));

  buildShell();
  mountBackgroundOrbitals();
  bindGlobalKeys();
  showLegacyNotices();

  // Delayed skeleton (>300 ms rule, Phase 5)
  let skeletonShown = false;
  const skelTimer = window.setTimeout(() => {
    skeletonShown = true;
    clear(mainEl);
    mainEl.appendChild(el('div', { class: 'container', style: { padding: 'var(--sp-8) 0' } },
      el('p', { class: 'muted', style: { marginBottom: 'var(--sp-4)' } }, 'Loading cards…'),
      createSkeleton('card', 2)
    ));
  }, 300);

  try {
    await loadData();
    window.clearTimeout(skelTimer);
    if (skeletonShown) clear(mainEl);
  } catch (err) {
    window.clearTimeout(skelTimer);
    clear(mainEl);
    const retryBtn = el('button', { type: 'button', class: 'btn btn-primary' }, icon('refresh', 16), 'Retry loading');
    retryBtn.addEventListener('click', () => window.location.reload());
    mainEl.appendChild(el('div', { class: 'container', style: { padding: 'var(--sp-8) 0' } },
      el('div', { class: 'callout callout-trap stack-sm' },
        el('div', { class: 'callout-title' }, 'Could not load study cards'),
        el('p', { style: { margin: 0 } }, err.message || 'Check your connection or local server and try again.'),
        retryBtn
      )
    ));
    announce('Error loading study cards', 'assertive');
    return;
  }

  // Keep system theme icon accurate if OS theme changes
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', () => syncThemeButton());
  } catch (_) {}

  subscribe('prefs', () => syncThemeButton());

  // Respect "Skip this next time" only on bare initial load
  if (initialHashWasEmpty && getPrefs().skipLanding) {
    const sess = getSession();
    startRouter(mountRoute);
    navigate('trainer', sess.lastCardId || null, null, { replace: true });
  } else {
    startRouter(mountRoute);
  }

  registerServiceWorker();
}

boot();
