/* ==========================================================================
   IChO Trap-First Trainer — Core DOM, Date, Formatting & UI Utilities
   Strict XSS safety: DOM builders use createElement/textContent, no innerHTML.
   ========================================================================== */

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Safely create an HTML element with attributes and children.
 * Handles class/className, dataset, style object, on* listeners, boolean attrs.
 */
export function el(tag, attrs = null, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === null || val === undefined || val === false) continue;
      if (key === 'class' || key === 'className') {
        node.className = Array.isArray(val) ? val.filter(Boolean).join(' ') : String(val);
      } else if (key === 'dataset' && typeof val === 'object') {
        for (const [dk, dv] of Object.entries(val)) {
          if (dv !== null && dv !== undefined) node.dataset[dk] = String(dv);
        }
      } else if (key === 'style' && typeof val === 'object') {
        for (const [sk, sv] of Object.entries(val)) {
          if (sv === null || sv === undefined) continue;
          if (sk.startsWith('--')) node.style.setProperty(sk, String(sv));
          else node.style[sk] = String(sv);
        }
      } else if (key.startsWith('on') && typeof val === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === 'text') {
        node.textContent = String(val);
      } else if (key === 'value' && (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'option')) {
        node.value = String(val);
      } else if (key === 'checked' || key === 'disabled' || key === 'selected' || key === 'required' || key === 'hidden' || key === 'open' || key === 'readOnly' || key === 'multiple') {
        if (val) {
          node[key] = true;
          if (key === 'disabled' || key === 'hidden' || key === 'open') node.setAttribute(key.toLowerCase(), '');
        }
      } else if (val === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }
  appendChildren(node, children);
  return node;
}

/**
 * Safely create an SVG element in the SVG namespace.
 */
export function svgEl(tag, attrs = null, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === null || val === undefined || val === false) continue;
      if (key === 'class' || key === 'className') {
        node.setAttribute('class', Array.isArray(val) ? val.filter(Boolean).join(' ') : String(val));
      } else if (key.startsWith('on') && typeof val === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === 'dataset' && typeof val === 'object') {
        for (const [dk, dv] of Object.entries(val)) {
          if (dv !== null && dv !== undefined) node.dataset[dk] = String(dv);
        }
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(parent, list) {
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

export function clear(node) {
  if (!node) return node;
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeRegExp(str) {
  return String(str ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

let _uidSeq = 0;
export function uid(prefix = 'icho') {
  _uidSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${_uidSeq.toString(36)}`;
}

export function debounce(fn, wait = 160) {
  let timer = null;
  const debounced = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}

export function throttle(fn, wait = 100) {
  let last = 0;
  let timer = null;
  return (...args) => {
    const now = Date.now();
    const remaining = wait - (now - last);
    if (remaining <= 0) {
      clearTimeout(timer);
      timer = null;
      last = now;
      fn(...args);
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        last = Date.now();
        fn(...args);
      }, remaining);
    }
  };
}

/** Local calendar date YYYY-MM-DD (avoids UTC off-by-one for streaks). */
export function todayIso(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(iso, deltaDays) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return todayIso(dt);
}

export function daysBetween(isoA, isoB) {
  if (!isoA || !isoB) return 0;
  const [y1, m1, d1] = String(isoA).split('-').map(Number);
  const [y2, m2, d2] = String(isoB).split('-').map(Number);
  const a = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const b = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((b - a) / 86400000);
}

export function formatRelativeDate(iso) {
  if (!iso) return 'Never';
  const dayPart = String(iso).slice(0, 10);
  const diff = daysBetween(dayPart, todayIso());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff === -1) return 'Tomorrow';
  if (diff > 1 && diff < 30) return `${diff}d ago`;
  if (diff < -1 && diff > -30) return `In ${Math.abs(diff)}d`;
  return dayPart;
}

export function stripQTag(title) {
  return String(title || '').replace(/\s*\(Q\d+\s*\/\s*\d+\)\s*$/i, '').trim();
}

export function subunitPrefix(moduleCode) {
  const m = String(moduleCode || '').trim().match(/^(\d+(?:\.\d+)*)/);
  return m ? m[1] : String(moduleCode || '').trim();
}

export function questionIndex(moduleCode) {
  const m = String(moduleCode || '').match(/Q(\d+)/i);
  return m ? parseInt(m[1], 10) : 1;
}

export function unitNumber(unitStr) {
  const m = String(unitStr || '').match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

export function compareCode(a, b) {
  const pa = String(a || '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] ?? -1;
    const db = pb[i] ?? -1;
    if (da !== db) return da - db;
  }
  return 0;
}

/** Deterministic PRNG (Mulberry32) for repeatable shuffles when desired. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function shuffle(arr, seed = null) {
  const out = Array.isArray(arr) ? arr.slice() : [];
  const rand = seed === null || seed === undefined
    ? Math.random
    : mulberry32(typeof seed === 'string' ? hashString(seed) : Number(seed));
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function groupBy(arr, keyFn) {
  const map = new Map();
  for (const item of arr) {
    const k = keyFn(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
}

export function unique(arr) {
  return Array.from(new Set(arr));
}

export function deepClone(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (typeof structuredClone === 'function') {
    try { return structuredClone(obj); } catch (_) { /* fallback below */ }
  }
  return JSON.parse(JSON.stringify(obj));
}

export function safeJsonParse(str, fallback = null) {
  try {
    return JSON.parse(str);
  } catch (_) {
    return fallback;
  }
}

export function normalizeWhitespace(str) {
  return String(str ?? '').replace(/\s+/g, ' ').trim();
}

export function isFinePointer() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches);
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export function downloadFile(filename, content, mimeType = 'application/json;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 500);
}

export function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error || new Error('File read failed'));
    reader.readAsText(file);
  });
}

export async function copyText(text) {
  const value = String(text ?? '');
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (_) { /* fallback below */ }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (_) {
    return false;
  }
}

/** Accessible screen-reader announcement region. */
export function announce(message, politeness = 'polite') {
  let region = document.getElementById('sr-announcer');
  if (!region) {
    region = el('div', {
      id: 'sr-announcer',
      class: 'sr-only',
      role: 'status',
      'aria-live': politeness,
      'aria-atomic': 'true',
    });
    document.body.appendChild(region);
  }
  region.setAttribute('aria-live', politeness);
  region.textContent = '';
  requestAnimationFrame(() => {
    region.textContent = String(message ?? '');
  });
}

/** Top-right stacked toast notifications (never obscures Trainer Check bar). */
export function showToast(message, type = 'info', duration = 3400) {
  let stack = document.getElementById('toast-stack');
  if (!stack) {
    stack = el('div', { id: 'toast-stack', class: 'toast-stack', 'aria-live': 'polite' });
    document.body.appendChild(stack);
  }
  const typeClass = type === 'success' ? 'is-success' : type === 'error' ? 'is-error' : 'is-info';
  const toast = el('div', { class: `toast ${typeClass}`, role: type === 'error' ? 'alert' : 'status' });
  const textNode = el('span', { text: String(message ?? '') });
  const closeBtn = el('button', {
    type: 'button',
    class: 'toast-close',
    'aria-label': 'Dismiss notification',
    onClick: () => dismiss(),
  }, icon('x', 15));
  toast.append(textNode, closeBtn);
  stack.appendChild(toast);

  // Cap stack to 4 visible toasts
  while (stack.children.length > 4) {
    stack.firstElementChild?.remove();
  }

  let closed = false;
  let timer = duration > 0 ? setTimeout(dismiss, duration) : null;

  function dismiss() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    toast.remove();
  }

  return dismiss;
}

/** Basic keyboard focus trap for drawers & modals. Returns cleanup fn. */
export function trapFocus(container) {
  if (!container) return () => {};
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');

  const previousActive = document.activeElement;
  const focusables = () => Array.from(container.querySelectorAll(selector))
    .filter(n => n.offsetParent !== null || n.getClientRects().length > 0);

  const first = focusables()[0];
  if (first && !container.contains(document.activeElement)) {
    first.focus({ preventScroll: true });
  }

  function onKeyDown(e) {
    if (e.key !== 'Tab') return;
    const list = focusables();
    if (list.length === 0) {
      e.preventDefault();
      return;
    }
    const start = list[0];
    const end = list[list.length - 1];
    if (e.shiftKey && document.activeElement === start) {
      e.preventDefault();
      end.focus();
    } else if (!e.shiftKey && document.activeElement === end) {
      e.preventDefault();
      start.focus();
    }
  }

  container.addEventListener('keydown', onKeyDown);
  return () => {
    container.removeEventListener('keydown', onKeyDown);
    if (previousActive && typeof previousActive.focus === 'function' && document.contains(previousActive)) {
      previousActive.focus({ preventScroll: true });
    }
  };
}

/** Safely highlight search terms inside a text node without innerHTML. */
export function highlightMatches(text, query) {
  const frag = document.createDocumentFragment();
  const src = String(text ?? '');
  const q = String(query ?? '').trim();
  if (!q) {
    frag.appendChild(document.createTextNode(src));
    return frag;
  }
  const tokens = unique(q.split(/\s+/).filter(t => t.length >= 2));
  if (!tokens.length) {
    frag.appendChild(document.createTextNode(src));
    return frag;
  }
  const rx = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = src.split(rx);
  parts.forEach((part, idx) => {
    if (!part) return;
    if (idx % 2 === 1) {
      frag.appendChild(el('mark', { class: 'search-hl', text: part }));
    } else {
      frag.appendChild(document.createTextNode(part));
    }
  });
  return frag;
}

/** Custom animated SVG checkbox matching components.css. */
export function createCheckbox({ id, label, checked = false, onChange = null, className = '' }) {
  const inputId = id || uid('chk');
  const input = el('input', {
    id: inputId,
    type: 'checkbox',
    class: 'chk-input',
    checked: Boolean(checked),
    onChange: e => onChange && onChange(e.target.checked, e),
  });
  const tick = svgEl('svg', {
    class: 'chk-tick',
    viewBox: '0 0 18 18',
    width: '14',
    height: '14',
    fill: 'none',
    'aria-hidden': 'true',
  }, svgEl('path', {
    d: 'M3.5 9.5L7.2 13L14.5 5',
    stroke: 'currentColor',
    'stroke-width': '2.4',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  }));
  const box = el('span', { class: 'chk-box', 'aria-hidden': 'true' }, tick);
  return el('label', { class: `chk-label ${className}`.trim(), for: inputId }, input, box, el('span', { text: label }));
}

/* Crisp Lucide-style inline SVG icons built via svgEl (zero innerHTML). */
const ICON_PATHS = {
  home: [['path', { d: 'M3 10.5L12 3l9 7.5' }], ['path', { d: 'M5.5 9.5V20h13V9.5' }]],
  book: [['path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z' }], ['path', { d: 'M4 19a2 2 0 0 1 2-2h14' }]],
  target: [['circle', { cx: 12, cy: 12, r: 9 }], ['circle', { cx: 12, cy: 12, r: 5 }], ['circle', { cx: 12, cy: 12, r: 1.5, fill: 'currentColor' }]],
  grid: [['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1.5 }], ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1.5 }], ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1.5 }], ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 1.5 }]],
  flask: [['path', { d: 'M9 3h6' }], ['path', { d: 'M10 3v6.2L4.8 18.6A1.8 1.8 0 0 0 6.4 21h11.2a1.8 1.8 0 0 0 1.6-2.4L14 9.2V3' }], ['path', { d: 'M7.5 15h9' }]],
  search: [['circle', { cx: 11, cy: 11, r: 7 }], ['path', { d: 'M20 20l-3.8-3.8' }]],
  settings: [['circle', { cx: 12, cy: 12, r: 3 }], ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }]],
  sun: [['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' }]],
  moon: [['path', { d: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z' }]],
  monitor: [['rect', { x: 2, y: 3, width: 20, height: 14, rx: 2 }], ['path', { d: 'M8 21h8M12 17v4' }]],
  bookmark: [['path', { d: 'M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17l-6-4-6 4z' }]],
  bookmarkFilled: [['path', { d: 'M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17l-6-4-6 4z', fill: 'currentColor' }]],
  check: [['path', { d: 'M4.5 12.5l5 5 10-10' }]],
  x: [['path', { d: 'M18 6L6 18M6 6l12 12' }]],
  alert: [['path', { d: 'M12 3L2.5 19.5h19L12 3z' }], ['path', { d: 'M12 9.5v4.5M12 17h.01' }]],
  arrowRight: [['path', { d: 'M5 12h14M13 6l6 6-6 6' }]],
  arrowLeft: [['path', { d: 'M19 12H5M11 6l-6 6 6 6' }]],
  chevronDown: [['path', { d: 'M6 9l6 6 6-6' }]],
  chevronRight: [['path', { d: 'M9 6l6 6-6 6' }]],
  plus: [['path', { d: 'M12 5v14M5 12h14' }]],
  minus: [['path', { d: 'M5 12h14' }]],
  rotate: [['path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }], ['path', { d: 'M3 3v5h5' }]],
  refresh: [['path', { d: 'M20 7v5h-5' }], ['path', { d: 'M4 17v-5h5' }], ['path', { d: 'M5.6 9A7 7 0 0 1 18.4 8L20 12' }], ['path', { d: 'M18.4 15A7 7 0 0 1 5.6 16L4 12' }]],
  calculator: [['rect', { x: 4, y: 2, width: 16, height: 20, rx: 2 }], ['rect', { x: 7, y: 5, width: 10, height: 4, rx: 1 }], ['path', { d: 'M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01' }]],
  table: [['rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }], ['path', { d: 'M3 10h18M9 4v16M15 4v16' }]],
  printer: [['path', { d: 'M6 9V3h12v6' }], ['rect', { x: 3, y: 9, width: 18, height: 8, rx: 2 }], ['path', { d: 'M6 15h12v6H6z' }]],
  download: [['path', { d: 'M12 3v12M7 10l5 5 5-5M4 20h16' }]],
  upload: [['path', { d: 'M12 15V3M7 8l5-5 5 5M4 20h16' }]],
  trash: [['path', { d: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6' }]],
  volume: [['path', { d: 'M11 5L6 9H3v6h3l5 4z' }], ['path', { d: 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13' }]],
  volumeOff: [['path', { d: 'M11 5L6 9H3v6h3l5 4z' }], ['path', { d: 'M21 9l-6 6M15 9l6 6' }]],
  sparkles: [['path', { d: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z' }], ['path', { d: 'M19 3v3M20.5 4.5h-3M5 17v3M6.5 18.5h-3' }]],
  filter: [['path', { d: 'M3 5h18l-7 8v6l-4-2v-4z' }]],
  keyboard: [['rect', { x: 2, y: 5, width: 20, height: 14, rx: 2 }], ['path', { d: 'M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8' }]],
  info: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 11v5M12 8h.01' }]],
  clock: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v5l3.5 2' }]],
  flame: [['path', { d: 'M12 2.5c2 3 5 5.6 5 9.5a5 5 0 1 1-10 0c0-2 .8-3.6 2-5-.2 1.5.8 2.5 1.8 2.5-.6-2.5-.2-4.8 1.2-7z' }]],
  layers: [['path', { d: 'M12 3l9 5-9 5-9-5z' }], ['path', { d: 'M3 12l9 5 9-5' }], ['path', { d: 'M3 16l9 5 9-5' }]],
  edit: [['path', { d: 'M12 20h9' }], ['path', { d: 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z' }]],
  eye: [['path', { d: 'M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
  eyeOff: [['path', { d: 'M3 3l18 18' }], ['path', { d: 'M10.6 10.6a2 2 0 0 0 2.8 2.8' }], ['path', { d: 'M9.9 5.2A10.4 10.4 0 0 1 12 5c6.2 0 10 7 10 7a17 17 0 0 1-3.2 4.3' }], ['path', { d: 'M6.6 6.6A17.2 17.2 0 0 0 2 12s3.8 7 10 7c1.6 0 3.1-.4 4.4-1' }]],
  menu: [['path', { d: 'M4 7h16M4 12h16M4 17h16' }]],
  copy: [['rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }], ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }]],
  atom: [['circle', { cx: 12, cy: 12, r: 1.6, fill: 'currentColor' }], ['ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8 }], ['ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8, transform: 'rotate(60 12 12)' }], ['ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8, transform: 'rotate(-60 12 12)' }]],
  lock: [['rect', { x: 4, y: 11, width: 16, height: 10, rx: 2 }], ['path', { d: 'M8 11V7a4 4 0 1 1 8 0v4' }]],
  unlock: [['rect', { x: 4, y: 11, width: 16, height: 10, rx: 2 }], ['path', { d: 'M8 11V7a4 4 0 0 1 7.6-1.7' }]],
  bookmarkFill: [['path', { d: 'M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17l-6-4-6 4z', fill: 'currentColor' }]],
  flag: [['path', { d: 'M4 21V4' }], ['path', { d: 'M4 5h12l-2.5 4L16 13H4' }]],
  list: [['path', { d: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01' }]],
  print: [['path', { d: 'M6 9V3h12v6' }], ['rect', { x: 3, y: 9, width: 18, height: 8, rx: 2 }], ['path', { d: 'M6 15h12v6H6z' }]],
  share: [['circle', { cx: 18, cy: 5, r: 3 }], ['circle', { cx: 6, cy: 12, r: 3 }], ['circle', { cx: 18, cy: 19, r: 3 }], ['path', { d: 'M8.6 13.5l6.8 4M15.4 6.5l-6.8 4' }]],
  shield: [['path', { d: 'M12 3l7.5 3.2v5.6c0 4.6-3.2 8.4-7.5 9.7-4.3-1.3-7.5-5.1-7.5-9.7V6.2L12 3z' }], ['path', { d: 'M9 12.2l2 2 4-4.2' }]],
  sparkle: [['path', { d: 'M12 3l1.9 5.3L19.2 10l-5.3 1.9L12 17.2l-1.9-5.3L4.8 10l5.3-1.7z' }]],
  timer: [['path', { d: 'M9 2h6M12 14l3-3' }], ['circle', { cx: 12, cy: 14, r: 8 }]],
};

export function icon(name, size = 18, attrs = null) {
  let resolvedSize = size;
  let resolvedAttrs = attrs;
  if (size && typeof size === 'object') {
    const { size: objSize = 18, ...rest } = size;
    resolvedSize = objSize;
    resolvedAttrs = { ...rest, ...(attrs || {}) };
  }
  const numSize = Number(resolvedSize) || 18;
  const spec = ICON_PATHS[name] || ICON_PATHS.info;
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24',
    width: numSize,
    height: numSize,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.9',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    ...(resolvedAttrs || {}),
  });
  for (const [tag, pAttrs] of spec) {
    svg.appendChild(svgEl(tag, pAttrs));
  }
  return svg;
}
