/* ==========================================================================
   Builder 5: calculation (step tiles + numeric input + optional unit select)
   - Drag or tap tiles into the working area (with up/down reorder + remove)
   - Supports sci notation: 1.6e-19, 1.6 x 10^-19, commas, fractions
   ========================================================================== */

import { el } from '../utils.js';
import { mathNode, makeSelectableChip, makeDropZone, shuffleForAttempt, builderTip } from './shared.js';

export function createInitialState(part) {
  const values = {};
  const units = {};
  for (const r of part.results || []) {
    values[r.id] = '';
    units[r.id] = Array.isArray(r.unitOptions) && r.unitOptions.length ? r.unitOptions[0] : '';
  }
  return { steps: [], values, units };
}

export function hasInput(state) {
  if ((state.steps || []).length > 0) return true;
  return Object.values(state.values || {}).some(v => String(v ?? '').trim() !== '');
}

export function render(container, part, state, { checkResult = null, attemptSeed = 'calc', onMutate }) {
  container.textContent = '';
  const rightSet = new Set(checkResult?.rightKeys || []);
  const wrongSet = new Set(checkResult?.wrongKeys || []);
  const tilesById = new Map((part.tiles || []).map(t => [t.id, t]));
  const chosenSet = new Set(state.steps || []);
  const poolTiles = shuffleForAttempt(
    (part.tiles || []).filter(t => !chosenSet.has(t.id)),
    `${attemptSeed}:calc`,
  );

  // Working area for ordered steps
  const workspace = el('div', { class: 'calc-workspace', 'aria-label': 'Ordered calculation steps' });
  if (!(state.steps || []).length) {
    workspace.appendChild(el('span', { class: 'caption', text: 'Tap or drag step tiles below into this workspace in derivation order.' }));
  } else {
    state.steps.forEach((tid, idx) => {
      const tile = tilesById.get(tid);
      if (!tile) return;
      const stCls = rightSet.has(`step:${idx}`) ? 'piece-right' : wrongSet.has(`step:${idx}`) ? 'piece-wrong' : '';
      workspace.appendChild(el('div', { class: `calc-step-slot ${stCls}`.trim() },
        el('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } },
          el('span', { class: 'chain-num', text: String(idx + 1) }),
          mathNode(tile.tex || tile.label || tid),
        ),
        el('div', { class: 'row', style: { gap: '4px' } },
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            disabled: idx === 0,
            'aria-label': `Move step ${idx + 1} up`,
            onClick: () => onMutate(s => { [s.steps[idx - 1], s.steps[idx]] = [s.steps[idx], s.steps[idx - 1]]; }),
          }, '↑'),
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            disabled: idx === state.steps.length - 1,
            'aria-label': `Move step ${idx + 1} down`,
            onClick: () => onMutate(s => { [s.steps[idx], s.steps[idx + 1]] = [s.steps[idx + 1], s.steps[idx]]; }),
          }, '↓'),
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            'aria-label': `Remove step ${idx + 1}`,
            onClick: () => onMutate(s => { s.steps.splice(idx, 1); }),
          }, '×'),
        ),
      ));
    });
  }

  makeDropZone(workspace, {
    acceptType: 'calc-tile',
    onDropItem: (id) => {
      if (!chosenSet.has(id) && tilesById.has(id)) {
        onMutate(s => { s.steps.push(id); });
      }
    },
  });

  // Pool of available tiles (includes decoys)
  const pool = el('div', { class: 'piece-pool', role: 'group', 'aria-label': 'Available calculation step tiles' });
  for (const t of poolTiles) {
    pool.appendChild(makeSelectableChip({
      id: t.id,
      label: t.tex || t.label || t.id,
      dragType: 'calc-tile',
      onSelect: (id) => onMutate(s => { if (!s.steps.includes(id)) s.steps.push(id); }),
    }));
  }

  container.appendChild(el('div', { class: 'stack-sm' },
    el('span', { class: 'caption', text: 'Your derivation (drag or tap to add; leave wrong steps in the tray):' }),
    workspace,
    pool,
  ));

  // Final result inputs
  const resultsWrap = el('div', { class: 'stack-sm' });
  for (const res of part.results || []) {
    const valCls = rightSet.has(`val:${res.id}`) ? 'piece-right' : wrongSet.has(`val:${res.id}`) ? 'piece-wrong' : '';
    const unitCls = rightSet.has(`unit:${res.id}`) ? 'piece-right' : wrongSet.has(`unit:${res.id}`) ? 'piece-wrong' : '';
    const hasUnits = Array.isArray(res.unitOptions) && res.unitOptions.length > 0;

    const inputEl = el('input', {
      type: 'text',
      inputmode: 'decimal',
      class: `input ${valCls}`.trim(),
      value: String(state.values?.[res.id] ?? ''),
      placeholder: 'e.g. 32.9 or 1.6e-19',
      'aria-label': `${res.label} numeric value`,
      onInput: (e) => onMutate(s => { s.values[res.id] = e.target.value; }, { silent: true }),
    });

    const row = el('div', { class: 'calc-result-row' },
      el('div', { class: 'stack-sm' }, el('label', { class: 'caption', text: res.label }), inputEl),
      hasUnits ? el('div', { class: 'stack-sm' },
        el('label', { class: 'caption', text: 'Unit' }),
        el('select', {
          class: `select ${unitCls}`.trim(),
          'aria-label': `${res.label} unit`,
          onChange: (e) => onMutate(s => { s.units[res.id] = e.target.value; }),
        }, ...res.unitOptions.map(u => el('option', { value: u, text: u, selected: state.units?.[res.id] === u }))),
      ) : null,
    );
    resultsWrap.appendChild(row);
  }
  container.appendChild(resultsWrap);
  container.appendChild(builderTip('Accepts standard decimals, commas (1,200), fractions (3/4), and scientific notation (1.6e-19 or 1.6 x 10^-19).'));
}
