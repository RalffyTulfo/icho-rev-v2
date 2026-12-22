/* ==========================================================================
   Builder 8: compare_table (responsive matrix on desktop, 1-row stack on phone)
   - Chips can be reused unless exhausted; tap-select chip then tap cell OR drag
   ========================================================================== */

import { el } from '../utils.js';
import { chemNode, makeSelectableChip, makeDropZone, shuffleForAttempt, builderTip } from './shared.js';

export function createInitialState() {
  return { cells: {}, _selectedChip: null };
}

export function hasInput(state) {
  return Object.values(state.cells || {}).some(Boolean);
}

export function render(container, part, state, { checkResult = null, attemptSeed = 'cmp', onMutate }) {
  container.textContent = '';
  const rows = part.rows || [];
  const cols = part.columns || [];
  const chipsById = new Map((part.chips || []).map(c => [c.id, c]));
  const rightSet = new Set(checkResult?.rightKeys || []);
  const wrongSet = new Set(checkResult?.wrongKeys || []);
  const poolChips = shuffleForAttempt(part.chips || [], `${attemptSeed}:cmp`);

  // Chip tray
  const pool = el('div', { class: 'piece-pool', role: 'group', 'aria-label': 'Property chips' });
  for (const ch of poolChips) {
    pool.appendChild(makeSelectableChip({
      id: ch.id,
      label: ch.label,
      dragType: 'cmp-chip',
      selected: state._selectedChip === ch.id,
      onSelect: (id) => onMutate(s => { s._selectedChip = s._selectedChip === id ? null : id; }),
    }));
  }
  container.appendChild(el('span', { class: 'caption', text: '1. Tap or drag a chip below, then 2. place it into a cell (chips may be reused):' }));
  container.appendChild(pool);

  const makeCellBtn = (r, c) => {
    const ck = `${r.id}|${c.id}`;
    const chipId = state.cells?.[ck];
    const chip = chipId ? chipsById.get(chipId) : null;
    const stCls = rightSet.has(`cell:${ck}`) ? 'piece-right' : wrongSet.has(`cell:${ck}`) ? 'piece-wrong' : '';
    const btn = el('button', {
      type: 'button',
      class: `compare-cell-btn ${chip ? 'piece-selected' : ''} ${stCls}`.trim(),
      'aria-label': `${r.label}, ${c.label}: ${chip ? chip.label : 'empty'}. ${state._selectedChip ? 'Activate to place chip.' : 'Activate to clear.'}`,
      onClick: () => onMutate(s => {
        if (s._selectedChip) s.cells[ck] = s._selectedChip;
        else if (s.cells[ck]) delete s.cells[ck];
      }),
    }, chip ? chemNode(chip.label) : el('span', { class: 'caption', text: '—' }));

    makeDropZone(btn, {
      acceptType: 'cmp-chip',
      onDropItem: (id) => onMutate(s => { s.cells[ck] = id; s._selectedChip = null; }),
    });
    return btn;
  };

  // Desktop matrix table
  const table = el('table', { class: 'compare-matrix' },
    el('thead', null,
      el('tr', null, el('th', { scope: 'col', text: '' }), ...cols.map(c => el('th', { scope: 'col' }, chemNode(c.label)))),
    ),
    el('tbody', null,
      ...rows.map(r => el('tr', null,
        el('th', { scope: 'row' }, chemNode(r.label)),
        ...cols.map(c => el('td', null, makeCellBtn(r, c))),
      )),
    ),
  );
  container.appendChild(el('div', { class: 'compare-table-wrap' }, table));

  // Mobile row-by-row cards (<680px via builders.css)
  const mobileWrap = el('div', { class: 'compare-mobile-rows' });
  for (const r of rows) {
    mobileWrap.appendChild(el('div', { class: 'card stack-sm' },
      chemNode(r.label, 'strong'),
      ...cols.map(c => el('div', { class: 'stack-sm' },
        chemNode(c.label, 'span', 'caption'),
        makeCellBtn(r, c),
      )),
    ));
  }
  container.appendChild(mobileWrap);
  container.appendChild(builderTip('Tap a filled cell with no chip selected to clear it.'));
}
