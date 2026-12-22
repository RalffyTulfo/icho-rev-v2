/* ==========================================================================
   Builder 1: orbital (aufbau | hybrid | crystal_field | mo)
   - Energy ladder of clickable orbital boxes (empty -> ↑ -> ↑↓ -> empty)
   - Hybrid mode: mix s/p/d orbitals into animated hybrid set + geometry choice
   - MO mode: bond order + unpaired electron inputs
   - Shows electrons left to place; undo + keyboard/touch parity
   ========================================================================== */

import { el } from '../utils.js';
import { mathNode, builderTip, chemNode } from './shared.js';

function countPlaced(state, levels) {
  let total = 0;
  for (const lvl of levels || []) {
    const arr = state.occupancy?.[lvl.id] || [];
    for (const v of arr) total += Number(v) || 0;
  }
  return total;
}

export function createInitialState(part) {
  const occupancy = {};
  for (const lvl of part.levels || []) {
    occupancy[lvl.id] = Array(Math.max(1, Number(lvl.boxes || 1))).fill(0);
  }
  return {
    occupancy,
    mixed: { s: 0, p: 0, d: 0 },
    hybrid: '',
    geometry: '',
    bondOrder: '',
    unpaired: '',
  };
}

export function hasInput(state, part) {
  const placed = countPlaced(state, part.levels);
  if (placed > 0) return true;
  if (part.mode === 'hybrid' && (state.mixed.s + state.mixed.p + state.mixed.d > 0 || state.geometry)) return true;
  if (part.mode === 'mo' && (String(state.bondOrder).trim() !== '' || String(state.unpaired).trim() !== '')) return true;
  return false;
}

export function render(container, part, state, { checkResult = null, onMutate }) {
  container.textContent = '';
  const levels = part.levels || [];
  const totalReq = Number(part.electrons || 0);
  const placed = countPlaced(state, levels);
  const left = totalReq - placed;

  const wrongSet = new Set(checkResult?.wrongKeys || []);
  const rightSet = new Set(checkResult?.rightKeys || []);

  // Electron counter badge
  const counterBadge = el('span', {
    class: `badge ${left === 0 ? 'badge-sage' : left < 0 ? 'badge-trap' : 'badge-accent'}`,
    text: left >= 0 ? `Electrons left: ${left} / ${totalReq}` : `Over by ${Math.abs(left)} e⁻`,
  });
  container.appendChild(el('div', { class: 'builder-controls' },
    counterBadge,
    el('span', { class: 'caption', text: 'Tap or press Enter on any box to cycle: empty → ↑ → ↑↓' }),
  ));

  // Hybrid mixing tray (if mode === 'hybrid')
  if (part.mode === 'hybrid') {
    const mixOk = rightSet.has('mixed');
    const mixBad = wrongSet.has('mixed');
    const mixLabel = state.mixed.s === 0 && state.mixed.p === 0 && state.mixed.d === 0
      ? 'Add atomic orbitals below to form hybrids'
      : `Mixed set: ${state.mixed.s ? `s${state.mixed.s > 1 ? state.mixed.s : ''}` : ''}${state.mixed.p ? `p${state.mixed.p > 1 ? state.mixed.p : ''}` : ''}${state.mixed.d ? `d${state.mixed.d > 1 ? state.mixed.d : ''}` : ''} (${state.mixed.s + state.mixed.p + state.mixed.d} hybrids)`;

    const mixZone = el('div', {
      class: `hybrid-mix-zone ${mixOk ? 'piece-right' : mixBad ? 'piece-wrong' : ''}`.trim(),
      'aria-live': 'polite',
    },
      el('strong', { text: mixLabel }),
    );

    const orbBtns = ['s', 'p', 'd'].map(sub => {
      const cap = sub === 's' ? 1 : sub === 'p' ? 3 : 2;
      return el('div', { class: 'stepper-row' },
        el('span', { class: 'badge', text: sub.toUpperCase() }),
        el('button', {
          type: 'button',
          class: 'stepper-btn',
          'aria-label': `Remove ${sub} orbital`,
          disabled: (state.mixed[sub] || 0) <= 0,
          onClick: () => {
            onMutate(s => { s.mixed[sub] = Math.max(0, (s.mixed[sub] || 0) - 1); });
          },
        }, '−'),
        el('span', { class: 'stepper-val', text: String(state.mixed[sub] || 0) }),
        el('button', {
          type: 'button',
          class: 'stepper-btn',
          'aria-label': `Add ${sub} orbital`,
          disabled: (state.mixed[sub] || 0) >= cap,
          onClick: () => {
            onMutate(s => { s.mixed[sub] = Math.min(cap, (s.mixed[sub] || 0) + 1); });
          },
        }, '+'),
      );
    });

    container.appendChild(el('div', { class: 'stack-sm' },
      el('div', { class: 'builder-controls' }, ...orbBtns),
      mixZone,
    ));
  }

  // Energy ladder (bottom = lowest energy via CSS column-reverse)
  const ladder = el('div', { class: 'orb-ladder', role: 'group', 'aria-label': 'Orbital energy ladder' });
  for (const lvl of levels) {
    const arr = state.occupancy[lvl.id] || Array(lvl.boxes || 1).fill(0);
    const lKey = `level:${lvl.id}`;
    const lvlClasses = ['orb-level'];
    if (rightSet.has(lKey)) lvlClasses.push('piece-right');
    if (wrongSet.has(lKey)) lvlClasses.push('piece-wrong');

    const boxesEl = el('div', { class: 'orb-boxes' });
    arr.forEach((occ, bIdx) => {
      const glyph = occ === 0 ? '' : occ === 1 ? '↑' : '↑↓';
      const stateWord = occ === 0 ? 'empty' : occ === 1 ? 'one electron spin up' : 'two paired electrons';
      const boxBtn = el('button', {
        type: 'button',
        class: 'orb-box',
        'aria-label': `${lvl.id} box ${bIdx + 1}: ${stateWord}. Activate to change.`,
        text: glyph,
        onClick: () => {
          onMutate(s => {
            const cur = s.occupancy[lvl.id][bIdx] || 0;
            s.occupancy[lvl.id][bIdx] = (cur + 1) % 3;
          });
        },
      });
      boxesEl.appendChild(boxBtn);
    });

    ladder.appendChild(el('div', { class: lvlClasses.join(' '), dataset: { checkKey: lKey } },
      mathNode(lvl.label || lvl.id, 'div', 'orb-level-label'),
      boxesEl,
    ));
  }
  container.appendChild(ladder);

  // Hybrid geometry selector
  if (part.mode === 'hybrid' && Array.isArray(part.geometryOptions)) {
    const geoCls = rightSet.has('geometry') ? 'piece-right' : wrongSet.has('geometry') ? 'piece-wrong' : '';
    const geoRow = el('div', { class: 'stack-sm' },
      el('label', { class: 'caption', text: 'Select resulting geometry:' }),
      el('div', { class: 'builder-controls' },
        ...part.geometryOptions.map(opt => {
          const active = state.geometry === opt;
          return el('button', {
            type: 'button',
            class: `piece-chip ${active ? 'piece-selected' : ''} ${active ? geoCls : ''}`.trim(),
            'aria-pressed': active ? 'true' : 'false',
            onClick: () => onMutate(s => { s.geometry = opt; }),
          }, chemNode(opt));
        }),
      ),
    );
    container.appendChild(geoRow);
  }

  // MO quantitative inputs
  if (part.mode === 'mo') {
    const boInput = el('input', {
      type: 'text',
      inputmode: 'decimal',
      class: `input ${rightSet.has('bondOrder') ? 'piece-right' : wrongSet.has('bondOrder') ? 'piece-wrong' : ''}`.trim(),
      placeholder: 'e.g. 2.5',
      value: String(state.bondOrder ?? ''),
      'aria-label': 'Bond order',
      onInput: (e) => onMutate(s => { s.bondOrder = e.target.value; }, { silent: true }),
    });
    const unpInput = el('input', {
      type: 'number',
      min: '0',
      max: '10',
      class: `input ${rightSet.has('unpaired') ? 'piece-right' : wrongSet.has('unpaired') ? 'piece-wrong' : ''}`.trim(),
      placeholder: 'e.g. 0',
      value: String(state.unpaired ?? ''),
      'aria-label': 'Number of unpaired electrons',
      onInput: (e) => onMutate(s => { s.unpaired = e.target.value; }, { silent: true }),
    });
    container.appendChild(el('div', { class: 'calc-result-row' },
      el('div', { class: 'stack-sm' }, el('label', { class: 'caption', text: 'Bond Order' }), boInput),
      el('div', { class: 'stack-sm' }, el('label', { class: 'caption', text: 'Unpaired electrons' }), unpInput),
    ));
  }

  container.appendChild(builderTip('Equivalent boxes within a subshell are interchangeable. Pauli exclusion and Hund’s rule are checked automatically.'));
}
