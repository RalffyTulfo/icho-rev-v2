/* ==========================================================================
   IChO Trap-First Trainer — Offline KaTeX + mhchem Safe Math Engine
   - Uses katex.render(..., { throwOnError: true, trust: false })
   - Dispatches plain ASCII keyEquations cleanly to monospace formatter
   - Zero innerHTML usage; raw-text fallback on KaTeX parse error
   ========================================================================== */

import { el } from './utils.js';

const warnedExprs = new Set();

export function isKatexAvailable() {
  return typeof window !== 'undefined' && Boolean(window.katex && typeof window.katex.render === 'function');
}

function warnOnce(expr, err) {
  const key = String(expr).slice(0, 120);
  if (warnedExprs.has(key)) return;
  warnedExprs.add(key);
  if (typeof console !== 'undefined' && console.warn) {
    console.warn('[math] KaTeX fallback for:', key, err?.message || err);
  }
}

/**
 * Render a pure LaTeX / mhchem expression into a DOM node.
 * Always falls back to raw monospace text if KaTeX throws or isn't loaded.
 */
export function renderTex(expr, { display = false, className = '' } = {}) {
  const raw = String(expr ?? '').trim();
  const wrapper = el(display ? 'div' : 'span', {
    class: [display ? 'math-display-wrap' : 'math-inline-wrap', className].filter(Boolean).join(' '),
  });
  if (!raw) return wrapper;

  if (!isKatexAvailable()) {
    wrapper.appendChild(el('span', { class: 'math-fallback', text: raw, title: 'KaTeX unavailable' }));
    return wrapper;
  }

  try {
    window.katex.render(raw, wrapper, {
      throwOnError: true,
      displayMode: display,
      strict: false,
      trust: false,
      output: 'htmlAndMathml',
    });
  } catch (err) {
    warnOnce(raw, err);
    wrapper.textContent = '';
    wrapper.appendChild(el('span', {
      class: 'math-fallback',
      text: raw,
      title: `Math render fallback: ${err?.message || 'parse error'}`,
    }));
  }
  return wrapper;
}

/**
 * Tokenize mixed prose containing $...$, $$...$$, \(...\), \[...\].
 * Handles escaped \$ outside math spans cleanly.
 */
export function tokenizeMath(text) {
  const src = String(text ?? '');
  const tokens = [];
  let buf = '';
  let i = 0;

  const flushText = () => {
    if (buf) {
      tokens.push({ type: 'text', value: buf });
      buf = '';
    }
  };

  while (i < src.length) {
    // Escaped dollar sign
    if (src[i] === '\\' && src[i + 1] === '$') {
      buf += '$';
      i += 2;
      continue;
    }
    // Display \[ ... \]
    if (src[i] === '\\' && src[i + 1] === '[') {
      const end = src.indexOf('\\]', i + 2);
      if (end !== -1) {
        flushText();
        tokens.push({ type: 'display', value: src.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    // Inline \( ... \)
    if (src[i] === '\\' && src[i + 1] === '(') {
      const end = src.indexOf('\\)', i + 2);
      if (end !== -1) {
        flushText();
        tokens.push({ type: 'inline', value: src.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    // Display $$ ... $$
    if (src[i] === '$' && src[i + 1] === '$') {
      const end = src.indexOf('$$', i + 2);
      if (end !== -1) {
        flushText();
        tokens.push({ type: 'display', value: src.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    // Inline $ ... $
    if (src[i] === '$') {
      let j = i + 1;
      let found = -1;
      while (j < src.length) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '$') { found = j; break; }
        j += 1;
      }
      if (found !== -1 && found > i + 1) {
        flushText();
        tokens.push({ type: 'inline', value: src.slice(i + 1, found) });
        i = found + 1;
        continue;
      }
    }
    buf += src[i];
    i += 1;
  }
  flushText();
  return tokens;
}

/**
 * Render mixed prose + math into a DocumentFragment (or into targetEl if passed).
 * Preserves newlines as <br> inside text runs.
 */
export function renderMathText(text, targetEl = null) {
  const frag = document.createDocumentFragment();
  const tokens = tokenizeMath(text);

  for (const tok of tokens) {
    if (tok.type === 'text') {
      const lines = tok.value.split('\n');
      lines.forEach((line, idx) => {
        if (idx > 0) frag.appendChild(document.createElement('br'));
        if (line) frag.appendChild(document.createTextNode(line));
      });
    } else if (tok.type === 'inline') {
      frag.appendChild(renderTex(tok.value, { display: false }));
    } else if (tok.type === 'display') {
      frag.appendChild(renderTex(tok.value, { display: true }));
    }
  }

  if (targetEl) {
    targetEl.textContent = '';
    targetEl.appendChild(frag);
    return targetEl;
  }
  return frag;
}

/**
 * Render multi-paragraph prose (splitting on blank lines) safely with math.
 */
export function renderMathParagraphs(text, className = '') {
  const wrap = el('div', { class: ['stack-sm', className].filter(Boolean).join(' ') });
  const blocks = String(text ?? '').trim().split(/\n{2,}/);
  for (const block of blocks) {
    if (!block.trim()) continue;
    const p = el('p');
    renderMathText(block.trim(), p);
    wrap.appendChild(p);
  }
  return wrap;
}

/**
 * Heuristic dispatcher for icho-cards.json keyEquations (123 unique entries mixing
 * pure LaTeX + mhchem with plain ASCII shorthand like "BO = (n_bonding - n_antibonding) / 2").
 */
export function looksLikeLatex(eq) {
  const s = String(eq ?? '').trim();
  if (!s) return false;
  // Explicit LaTeX / mhchem commands always go through KaTeX
  if (/\\[a-zA-Z]+/.test(s)) return true;
  // Plain ASCII shorthand cues common in icho-cards.json
  if (/^[A-Za-z][A-Za-z ]{2,}:\s/.test(s)) return false;
  if (/\s(->|<->|=>)\s/.test(s)) return false;
  if (/_[A-Za-z]{2,}\b/.test(s) && !/_\{/.test(s)) return false;
  if (/\b(Delta|Sum|sqrt|mu_B|deg)\b/.test(s)) return false;
  if (/\s\*\s|\*\w/.test(s)) return false;
  // Braced subscripts/superscripts or compact LaTeX math (e.g. A_r = ..., e^- = Z - q)
  if (/[\^_]\{/.test(s)) return true;
  if (/[A-Za-z0-9]_[A-Za-z0-9]\b/.test(s) && !/[A-Za-z]+_[A-Za-z]{2,}/.test(s)) return true;
  if (/[A-Za-z0-9]\^[+\-0-9]/.test(s) && !/\s->\s/.test(s)) return true;
  // Pure simple symbolic equation like "A = Z + N"
  if (/^[A-Za-z0-9\s=+\-(),./<>]+$/.test(s) && s.includes('=')) return true;
  return false;
}

/**
 * Safely format a plain ASCII chemistry/algebra equation with readable Unicode arrows/symbols
 * and subtle styling for multi-word variables (no innerHTML).
 */
export function renderPlainEquation(eq) {
  let formatted = String(eq ?? '').trim()
    .replace(/\s*<->\s*/g, ' ⇌ ')
    .replace(/\s*->\s*/g, ' → ')
    .replace(/\bDelta\s+/g, 'Δ')
    .replace(/\bDelta_o\b/g, 'Δₒ')
    .replace(/\bDelta_t\b/g, 'Δₜ')
    .replace(/\bmu_B\b/g, 'μB')
    .replace(/\bdeg\b/g, '°')
    .replace(/\s*<=\s*/g, ' ≤ ')
    .replace(/\s*>=\s*/g, ' ≥ ')
    .replace(/\*/g, ' · ');

  const node = el('span', { class: 'eq-plain' });
  const rx = /([A-Za-z]+_[A-Za-z0-9]+|Sum\([^)]*\)|sqrt\([^)]*\))/g;
  const parts = formatted.split(rx);
  parts.forEach((part, idx) => {
    if (!part) return;
    if (idx % 2 === 1) {
      node.appendChild(el('span', { class: 'eq-var', text: part }));
    } else {
      node.appendChild(document.createTextNode(part));
    }
  });
  return node;
}

/**
 * Render a keyEquation item (chip content). Dispatches LaTeX vs plain ASCII cleanly.
 */
export function renderEquation(eq, { display = false } = {}) {
  const s = String(eq ?? '').trim();
  if (!s) return el('span');
  if (looksLikeLatex(s)) {
    return renderTex(s, { display });
  }
  return renderPlainEquation(s);
}

/**
 * Parse numeric input strings for Calculation Builder & tools:
 * Supports scientific notation (1.5e-3, 1.5x10^-3, 1.5×10^-3), Unicode minus,
 * fractions (3/4), percentages optional, commas stripped.
 */
export function parseNumberInput(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  let s = String(raw ?? '').trim();
  if (!s) return NaN;
  s = s.replace(/−/g, '-').replace(/,/g, '').replace(/\s+/g, '');
  // Normalize 1.5×10^-3 or 1.5x10^(-3) or 1.5*10**-3
  const sciMatch = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))[×xX\*]10\^?\(?([+-]?\d+)\)?$/);
  if (sciMatch) {
    const mant = parseFloat(sciMatch[1]);
    const exp = parseInt(sciMatch[2], 10);
    return mant * Math.pow(10, exp);
  }
  // Simple fraction a/b
  const fracMatch = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))\/([+-]?(?:\d+\.?\d*|\.\d+))$/);
  if (fracMatch) {
    const denom = parseFloat(fracMatch[2]);
    return denom === 0 ? NaN : parseFloat(fracMatch[1]) / denom;
  }
  // Direct float / e-notation
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) {
    return parseFloat(s);
  }
  return NaN;
}

/**
 * Count significant figures from a numeric string (e.g. "0.0250" -> 3, "1.20e4" -> 3).
 */
export function countSigFigs(raw) {
  let s = String(raw ?? '').trim().replace(/−/g, '-').replace(/,/g, '').replace(/\s+/g, '');
  if (!s) return 0;
  s = s.replace(/^[+-]/, '');
  // Split off scientific exponent
  const sci = s.split(/[eE]|[×xX\*]10\^?\(?/);
  let mant = sci[0];
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(mant)) return 0;
  if (mant.includes('.')) {
    const stripped = mant.replace(/^0+/, '').replace('.', '');
    // Handle cases like 0.0040 -> stripped is '0040' -> strip leading zeros after dot
    const firstNonZero = stripped.search(/[1-9]/);
    if (firstNonZero === -1) return mant.replace('.', '').length;
    return stripped.slice(firstNonZero).length;
  }
  // Integer without decimal point: trailing zeros ambiguous, count up to last non-zero
  const trimmed = mant.replace(/^0+/, '').replace(/0+$/, '');
  return trimmed.length || 1;
}

/**
 * Check numeric equality within relative/absolute tolerance and optional sig-fig window.
 */
export function withinTolerance(actual, expected, { rel = 0.02, abs = 1e-12, sigFigs = null, rawStr = '' } = {}) {
  const a = typeof actual === 'number' ? actual : parseNumberInput(actual);
  const e = typeof expected === 'number' ? expected : parseNumberInput(expected);
  if (!Number.isFinite(a) || !Number.isFinite(e)) {
    return { ok: false, reason: 'invalid_number', sigFigsOk: false };
  }
  const diff = Math.abs(a - e);
  const limit = Math.max(abs, Math.abs(e) * rel);
  const valueOk = diff <= limit;
  let sigFigsOk = true;
  if (sigFigs && rawStr) {
    const got = countSigFigs(rawStr);
    // Accept exact match or ±1 sig fig only if strictly flagged via min/max later
    sigFigsOk = got === sigFigs;
  }
  return {
    ok: valueOk,
    diff,
    relErr: e !== 0 ? diff / Math.abs(e) : diff,
    sigFigsOk,
    gotSigFigs: rawStr ? countSigFigs(rawStr) : null,
  };
}
