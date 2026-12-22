/* ==========================================================================
   IChO Trap-First Trainer — Shared Helpers for Interactive Answer Builders
   Provides safe math-enabled labels, trap-free UI primitives, undo snapshots,
   drag + tap-to-select + keyboard helpers, and seeded shuffling.
   Zero innerHTML usage.
   ========================================================================== */

import { el, shuffle, deepClone } from '../utils.js';
import { renderMathText } from '../math.js';

/** Render a piece label / ask / hint string with KaTeX math safely. */
export function mathNode(text, tag = 'span', className = '') {
  const node = el(tag, className ? { class: className } : null);
  renderMathText(String(text ?? ''), node);
  return node;
}

/** Format a plain chemical formula with Unicode subscripts for clean display. */
export function formatChemPlain(formula) {
  const subs = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' };
  const s = String(formula ?? '');
  if (s.includes('$') || s.includes('\\')) return s;
  // Convert trailing/inner digits after letters or closing parens to subscripts, preserve leading coeff
  return s.replace(/([A-Za-z)\]])(\d+)/g, (_, a, d) => a + d.split('').map(c => subs[c] || c).join(''));
}

/** Build a chemistry chip label (renders LaTeX if present, else clean subscripts). */
export function chemNode(label, tag = 'span', className = '') {
  const s = String(label ?? '');
  if (s.includes('$') || s.includes('\\')) {
    return mathNode(s, tag, className);
  }
  return el(tag, { class: className || undefined, text: formatChemPlain(s) });
}

/** Seeded shuffle wrapper so attempts stay repeatable within a single attemptSeed. */
export function shuffleForAttempt(arr, seedKey) {
  return shuffle(Array.isArray(arr) ? arr : [], seedKey || Math.random());
}

/** Clone builder state safely for undo history stacks. */
export function snapshotState(state) {
  return deepClone(state);
}

/**
 * Create a lightweight undo history manager around a state object.
 * Max depth keeps memory bounded for rapid clicks.
 */
export function createHistory(maxDepth = 40) {
  const stack = [];
  return {
    push(state) {
      stack.push(snapshotState(state));
      if (stack.length > maxDepth) stack.shift();
    },
    pop() {
      return stack.length ? stack.pop() : null;
    },
    canUndo() {
      return stack.length > 0;
    },
    clear() {
      stack.length = 0;
    },
  };
}

/**
 * Attach HTML5 drag-and-drop AND pointer-friendly tap-select semantics cleanly.
 * `onSelect()` runs on click/Enter/Space; `dragData` sets text/plain payload for drop zones.
 */
export function makeSelectableChip({
  id,
  label,
  selected = false,
  disabled = false,
  status = null, // 'right' | 'wrong' | null
  ariaLabel = '',
  className = '',
  draggable = true,
  dragType = 'piece',
  onSelect = null,
}) {
  const classes = ['piece-chip', className];
  if (selected) classes.push('piece-selected');
  if (status === 'right') classes.push('piece-right');
  if (status === 'wrong') classes.push('piece-wrong');

  const btn = el('button', {
    type: 'button',
    class: classes.filter(Boolean).join(' '),
    draggable: draggable && !disabled ? 'true' : null,
    disabled,
    dataset: { pieceId: String(id), dragType },
    'aria-pressed': selected ? 'true' : 'false',
    'aria-label': ariaLabel || undefined,
    onClick: () => { if (!disabled && onSelect) onSelect(id); },
  }, chemNode(label));

  if (draggable && !disabled) {
    btn.addEventListener('dragstart', (e) => {
      e.dataTransfer?.setData('text/plain', JSON.stringify({ type: dragType, id: String(id) }));
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      btn.classList.add('piece-selected');
    });
    btn.addEventListener('dragend', () => {
      if (!selected) btn.classList.remove('piece-selected');
    });
  }

  return btn;
}

/** Attach drop target handlers to any element (accepts drag payload matching `acceptType`). */
export function makeDropZone(zoneEl, { acceptType = 'piece', onDropItem }) {
  if (!zoneEl) return;
  zoneEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    zoneEl.classList.add('piece-selected');
  });
  zoneEl.addEventListener('dragleave', () => {
    zoneEl.classList.remove('piece-selected');
  });
  zoneEl.addEventListener('drop', (e) => {
    e.preventDefault();
    zoneEl.classList.remove('piece-selected');
    const raw = e.dataTransfer?.getData('text/plain');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw);
      if (payload && payload.id && (!acceptType || payload.type === acceptType)) {
        onDropItem(String(payload.id), payload);
      }
    } catch (_) {
      // Ignore unrelated drag drops
    }
  });
}

/** Apply right/wrong class feedback cleanly to a node. */
export function applyStatusClass(node, status) {
  if (!node) return;
  node.classList.remove('piece-right', 'piece-wrong');
  if (status === 'right') node.classList.add('piece-right');
  else if (status === 'wrong') node.classList.add('piece-wrong');
}

/** Normalize an undirected atom pair key so (a,b) === (b,a). */
export function bondKey(a, b) {
  return String(a) < String(b) ? `${a}|${b}` : `${b}|${a}`;
}

/** Sort a numeric array descending (for multiset comparison of orbital boxes). */
export function sortNumsDesc(arr) {
  return (Array.isArray(arr) ? arr : []).map(n => Number(n) || 0).sort((a, b) => b - a);
}

/** Shallow equality of two sorted numeric arrays. */
export function sameMultiset(a, b) {
  const sa = sortNumsDesc(a);
  const sb = sortNumsDesc(b);
  if (sa.length !== sb.length) return false;
  for (let i = 0; i < sa.length; i += 1) {
    if (sa[i] !== sb[i]) return false;
  }
  return true;
}

/** Check whether a value is a non-empty plain object. */
export function isPlainObject(v) {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

/** Shared status note shown under builder stage for keyboard/touch hint. */
export function builderTip(text) {
  return el('p', { class: 'caption', text });
}
