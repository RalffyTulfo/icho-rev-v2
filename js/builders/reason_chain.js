/* ==========================================================================
   Builder 7: reason_chain (cause → mechanism → effect with decoy tiles)
   - Numbered chain slots; drag or tap-to-place; reorder or remove cleanly
   ========================================================================== */

import { el } from '../utils.js';
import { chemNode, makeSelectableChip, makeDropZone, shuffleForAttempt, builderTip } from './shared.js';

export function createInitialState(part) {
  const slots = Math.max(1, (part.answer?.chain || []).length);
  return { chain: Array(slots).fill(null), _selectedTile: null };
}

export function hasInput(state) {
  return (state.chain || []).some(Boolean);
}

export function render(container, part, state, { checkResult = null, attemptSeed = 'chain', onMutate }) {
  container.textContent = '';
  const tilesById = new Map((part.tiles || []).map(t => [t.id, t]));
  const rightSet = new Set(checkResult?.rightKeys || []);
  const wrongSet = new Set(checkResult?.wrongKeys || []);
  const used = new Set((state.chain || []).filter(Boolean));
  const poolTiles = shuffleForAttempt((part.tiles || []).filter(t => !used.has(t.id)), `${attemptSeed}:chain`);

  const slotsWrap = el('div', { class: 'chain-slots', role: 'group', 'aria-label': 'Causal explanation chain' });
  state.chain.forEach((tid, idx) => {
    const filled = Boolean(tid && tilesById.has(tid));
    const stCls = rightSet.has(`slot:${idx}`) ? 'piece-right' : wrongSet.has(`slot:${idx}`) ? 'piece-wrong' : '';
    const slotLabel = idx === 0 ? 'Cause' : idx === state.chain.length - 1 ? 'Effect' : `Link ${idx + 1}`;
    const slotEl = el('div', {
      class: `chain-slot ${filled ? 'is-filled' : ''} ${stCls}`.trim(),
      role: 'button',
      tabindex: '0',
      'aria-label': `${slotLabel}: ${filled ? tilesById.get(tid).label : 'empty'}. ${state._selectedTile ? 'Activate to place selected statement.' : 'Activate to clear.'}`,
      onClick: () => onMutate(s => {
        if (s._selectedTile) {
          const prevIdx = s.chain.indexOf(s._selectedTile);
          if (prevIdx !== -1) s.chain[prevIdx] = null;
          s.chain[idx] = s._selectedTile;
          s._selectedTile = null;
        } else if (s.chain[idx]) {
          s.chain[idx] = null;
        }
      }),
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          slotEl.click();
        }
      },
    },
      el('span', { class: 'chain-num', text: String(idx + 1) }),
      el('div', { style: { flex: '1' } },
        filled
          ? chemNode(tilesById.get(tid).label)
          : el('span', { class: 'caption', text: `${slotLabel} — drop or tap a tile to place here` }),
      ),
      filled ? el('button', {
        type: 'button',
        class: 'btn btn-ghost btn-sm',
        'aria-label': `Remove statement from link ${idx + 1}`,
        onClick: (e) => {
          e.stopPropagation();
          onMutate(s => { s.chain[idx] = null; });
        },
      }, '×') : null,
    );

    makeDropZone(slotEl, {
      acceptType: 'reason-tile',
      onDropItem: (id) => onMutate(s => {
        const prevIdx = s.chain.indexOf(id);
        if (prevIdx !== -1) s.chain[prevIdx] = null;
        s.chain[idx] = id;
        s._selectedTile = null;
      }),
    });

    slotsWrap.appendChild(slotEl);
  });

  const pool = el('div', { class: 'piece-pool', role: 'group', 'aria-label': 'Statement tiles (includes decoys)' });
  for (const t of poolTiles) {
    pool.appendChild(makeSelectableChip({
      id: t.id,
      label: t.label,
      dragType: 'reason-tile',
      selected: state._selectedTile === t.id,
      onSelect: (id) => onMutate(s => {
        if (s._selectedTile === id) {
          s._selectedTile = null;
        } else {
          // Quick ergonomic tap: select to place into chosen slot (keyboard friendly)
          s._selectedTile = id;
        }
      }),
    }));
  }

  container.appendChild(slotsWrap);
  container.appendChild(el('span', { class: 'caption', text: 'Statement tray (some are tempting misconceptions — leave decoys unused):' }));
  container.appendChild(pool);
  container.appendChild(builderTip('Tap or drag a statement into slots 1 → N (cause first, effect last). Tap a filled slot to remove it.'));
}
