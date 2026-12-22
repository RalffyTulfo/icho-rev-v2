/* ==========================================================================
   Builder 4: balance (stoichiometric equation balancing + decoys + tally)
   - Species cards with large 44px steppers
   - Toggleable live atom & charge tally table (switch off for exam mode!)
   ========================================================================== */

import { el } from '../utils.js';
import { chemNode, builderTip } from './shared.js';

/** Simple chemical formula parser supporting nested parens & charges, e.g. Ca(OH)2, SO4^2-, e- */
export function parseFormulaCounts(formula) {
  const atoms = {};
  let charge = 0;
  let f = String(formula || '').trim();
  if (f === 'e-' || f === 'e^-') return { atoms: {}, charge: -1 };
  const chMatch = f.match(/\^?(\d*)([+-])$/);
  if (chMatch && !/^[A-Za-z]+\d+$/.test(f)) {
    const mag = chMatch[1] ? parseInt(chMatch[1], 10) : 1;
    charge = chMatch[2] === '+' ? mag : -mag;
    f = f.slice(0, f.length - chMatch[0].length);
  }
  const stack = [{}];
  const rx = /([A-Z][a-z]?|\(|\)|(\d+))/g;
  const tokens = f.match(rx) || [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok === '(') {
      stack.push({});
      i += 1;
    } else if (tok === ')') {
      const grp = stack.pop() || {};
      let mult = 1;
      if (i + 1 < tokens.length && /^\d+$/.test(tokens[i + 1])) {
        mult = parseInt(tokens[i + 1], 10);
        i += 1;
      }
      const top = stack[stack.length - 1];
      for (const [k, v] of Object.entries(grp)) top[k] = (top[k] || 0) + v * mult;
      i += 1;
    } else if (/^[A-Z][a-z]?$/.test(tok)) {
      let mult = 1;
      if (i + 1 < tokens.length && /^\d+$/.test(tokens[i + 1])) {
        mult = parseInt(tokens[i + 1], 10);
        i += 1;
      }
      const top = stack[stack.length - 1];
      top[tok] = (top[tok] || 0) + mult;
      i += 1;
    } else {
      i += 1;
    }
  }
  const root = stack[0] || {};
  for (const [k, v] of Object.entries(root)) atoms[k] = (atoms[k] || 0) + v;
  return { atoms, charge };
}

export function createInitialState(part) {
  const left = {};
  const right = {};
  for (const sp of part.left || []) left[sp] = 0;
  for (const sp of part.right || []) right[sp] = 0;
  for (const sp of part.extra || []) left[sp] = 0;
  return { left, right, showTally: true };
}

export function hasInput(state) {
  const vals = [...Object.values(state.left || {}), ...Object.values(state.right || {})];
  return vals.some(v => Number(v) > 0);
}

function speciesCard(sp, side, val, status, onChange) {
  const cls = ['balance-species'];
  if (status === 'right') cls.push('piece-right');
  if (status === 'wrong') cls.push('piece-wrong');
  return el('div', { class: cls.join(' ') },
    chemNode(sp, 'strong'),
    el('div', { class: 'stepper-row' },
      el('button', {
        type: 'button',
        class: 'stepper-btn',
        'aria-label': `Decrease coefficient of ${sp}`,
        onClick: () => onChange(Math.max(0, val - 1)),
      }, '−'),
      el('span', { class: 'stepper-val', 'aria-live': 'polite', text: String(val) }),
      el('button', {
        type: 'button',
        class: 'stepper-btn',
        'aria-label': `Increase coefficient of ${sp}`,
        onClick: () => onChange(Math.min(24, val + 1)),
      }, '+'),
    ),
  );
}

export function render(container, part, state, { checkResult = null, onMutate }) {
  container.textContent = '';
  const rightSet = new Set(checkResult?.rightKeys || []);
  const wrongSet = new Set(checkResult?.wrongKeys || []);

  const eq = el('div', { class: 'balance-eq', role: 'group', 'aria-label': 'Balanced chemical equation' });
  const leftList = [...(part.left || []), ...(part.extra || [])];

  leftList.forEach((sp, idx) => {
    if (idx > 0) eq.appendChild(el('span', { text: '+' }));
    const isExtra = (part.extra || []).includes(sp);
    const key = isExtra ? `extra:${sp}` : `left:${sp}`;
    const st = rightSet.has(key) ? 'right' : wrongSet.has(key) ? 'wrong' : null;
    eq.appendChild(speciesCard(sp, 'left', Number(state.left?.[sp] || 0), st, (v) => {
      onMutate(s => { s.left[sp] = v; });
    }));
  });
  eq.appendChild(el('strong', { text: '→', style: { fontSize: '1.3rem', padding: '0 6px' } }));
  (part.right || []).forEach((sp, idx) => {
    if (idx > 0) eq.appendChild(el('span', { text: '+' }));
    const key = `right:${sp}`;
    const st = rightSet.has(key) ? 'right' : wrongSet.has(key) ? 'wrong' : null;
    eq.appendChild(speciesCard(sp, 'right', Number(state.right?.[sp] || 0), st, (v) => {
      onMutate(s => { s.right[sp] = v; });
    }));
  });
  container.appendChild(eq);

  // Tally toggle
  const toggleBtn = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm',
    'aria-pressed': state.showTally ? 'true' : 'false',
    onClick: () => onMutate(s => { s.showTally = !s.showTally; }, { recordUndo: false }),
  }, state.showTally ? 'Hide live atom tally' : 'Show live atom tally');
  container.appendChild(el('div', { class: 'builder-controls' }, toggleBtn));

  if (state.showTally) {
    const leftAtoms = {};
    const rightAtoms = {};
    let leftChg = 0;
    let rightChg = 0;
    for (const [sp, c] of Object.entries(state.left || {})) {
      if (!c) continue;
      const p = parseFormulaCounts(sp);
      leftChg += p.charge * c;
      for (const [elSym, n] of Object.entries(p.atoms)) leftAtoms[elSym] = (leftAtoms[elSym] || 0) + n * c;
    }
    for (const [sp, c] of Object.entries(state.right || {})) {
      if (!c) continue;
      const p = parseFormulaCounts(sp);
      rightChg += p.charge * c;
      for (const [elSym, n] of Object.entries(p.atoms)) rightAtoms[elSym] = (rightAtoms[elSym] || 0) + n * c;
    }
    const allEls = Array.from(new Set([...Object.keys(leftAtoms), ...Object.keys(rightAtoms)])).sort();
    const tbody = el('tbody');
    for (const sym of allEls) {
      const l = leftAtoms[sym] || 0;
      const r = rightAtoms[sym] || 0;
      const balanced = l === r && l > 0;
      tbody.appendChild(el('tr', null,
        el('th', { scope: 'row', text: sym }),
        el('td', { text: String(l) }),
        el('td', { text: String(r) }),
        el('td', { class: balanced ? 'piece-right' : '', text: balanced ? '✓ Balanced' : 'Diff ' + (l - r) }),
      ));
    }
    if (leftChg !== 0 || rightChg !== 0) {
      tbody.appendChild(el('tr', null,
        el('th', { scope: 'row', text: 'Charge' }),
        el('td', { text: leftChg > 0 ? `+${leftChg}` : String(leftChg) }),
        el('td', { text: rightChg > 0 ? `+${rightChg}` : String(rightChg) }),
        el('td', { class: leftChg === rightChg ? 'piece-right' : '', text: leftChg === rightChg ? '✓ Balanced' : 'Mismatch' }),
      ));
    }
    container.appendChild(el('table', { class: 'tally-table' },
      el('thead', null, el('tr', null, el('th', { text: 'Atom' }), el('th', { text: 'Left' }), el('th', { text: 'Right' }), el('th', { text: 'Status' }))),
      tbody,
    ));
  }

  container.appendChild(builderTip('Leave unused/decoy species at 0. Use the lowest whole-number stoichiometric coefficients.'));
}
