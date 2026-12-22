/* ==========================================================================
   Builder 9: placement (ladder | curve | labels)
   - Axis labels from part.axis.{x, y}
   - Snap items into ordered slots via drag or tap-to-select + tap-slot
   ========================================================================== */

import { el } from '../utils.js';
import { chemNode, makeSelectableChip, makeDropZone, shuffleForAttempt, builderTip } from './shared.js';

export function createInitialState() {
  return { placed: {}, _selectedItem: null };
}

export function hasInput(state) {
  return Object.values(state.placed || {}).some(Boolean);
}

export function render(container, part, state, { checkResult = null, attemptSeed = 'place', onMutate }) {
  container.textContent = '';
  const itemsById = new Map((part.items || []).map(it => [it.id, it]));
  const rightSet = new Set(checkResult?.rightKeys || []);
  const wrongSet = new Set(checkResult?.wrongKeys || []);
  const placedValues = state.placed || {};
  const itemInSlot = new Map();
  for (const [iid, sid] of Object.entries(placedValues)) itemInSlot.set(sid, iid);

  const slots = (part.slots || []).slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const layoutClass = part.layout === 'ladder' ? 'placement-slots is-ladder' : 'placement-slots';

  if (part.axis?.y || part.axis?.x) {
    container.appendChild(el('div', { class: 'row', style: { gap: '12px', flexWrap: 'wrap' } },
      part.axis.y ? el('span', { class: 'badge', text: `Y-axis: ${part.axis.y}` }) : null,
      part.axis.x ? el('span', { class: 'badge', text: `X-axis: ${part.axis.x}` }) : null,
    ));
  }

  const slotList = el('div', { class: layoutClass, role: 'group', 'aria-label': `Placement ${part.layout || 'slots'}` });
  for (const s of slots) {
    const occItemId = itemInSlot.get(s.id);
    const occItem = occItemId ? itemsById.get(occItemId) : null;
    const stCls = occItemId
      ? (rightSet.has(`item:${occItemId}`) ? 'piece-right' : wrongSet.has(`item:${occItemId}`) ? 'piece-wrong' : '')
      : '';
    const slotEl = el('div', {
      class: `placement-slot ${occItem ? 'is-filled' : ''} ${stCls}`.trim(),
      role: 'button',
      tabindex: '0',
      'aria-label': `${s.label}: ${occItem ? occItem.label : 'empty'}. ${state._selectedItem ? 'Activate to place selected item.' : 'Activate to clear.'}`,
      onClick: () => onMutate(st => {
        if (st._selectedItem) {
          // Evict previous occupant of this slot
          for (const [k, v] of Object.entries(st.placed)) {
            if (v === s.id) delete st.placed[k];
          }
          st.placed[st._selectedItem] = s.id;
          st._selectedItem = null;
        } else if (occItemId) {
          delete st.placed[occItemId];
        }
      }),
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          slotEl.click();
        }
      },
    },
      chemNode(s.label, 'strong'),
      occItem
        ? el('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } },
          el('span', { class: 'badge badge-accent' }, chemNode(occItem.label)),
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            'aria-label': `Remove ${occItem.label}`,
            onClick: (e) => { e.stopPropagation(); onMutate(st => { delete st.placed[occItemId]; }); },
          }, '×'),
        )
        : el('span', { class: 'caption', text: 'Tap or drop item here' }),
    );

    makeDropZone(slotEl, {
      acceptType: 'place-item',
      onDropItem: (id) => onMutate(st => {
        for (const [k, v] of Object.entries(st.placed)) {
          if (v === s.id) delete st.placed[k];
        }
        st.placed[id] = s.id;
        st._selectedItem = null;
      }),
    });

    slotList.appendChild(slotEl);
  }
  container.appendChild(slotList);

  const unplaced = shuffleForAttempt((part.items || []).filter(it => !placedValues[it.id]), `${attemptSeed}:place`);
  const pool = el('div', { class: 'piece-pool', role: 'group', 'aria-label': 'Items to place' });
  for (const it of unplaced) {
    pool.appendChild(makeSelectableChip({
      id: it.id,
      label: it.label,
      dragType: 'place-item',
      selected: state._selectedItem === it.id,
      onSelect: (id) => onMutate(st => { st._selectedItem = st._selectedItem === id ? null : id; }),
    }));
  }
  container.appendChild(pool);
  container.appendChild(builderTip('Drag or tap an item, then tap its matching slot.'));
}
