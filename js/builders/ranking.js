/* ==========================================================================
   Builder 6: ranking (vertical reorderable list with optional ties!)
   - End labels: part.from -> part.to
   - Drag or Up/Down buttons + "Tie with above" toggle to match tiers[][]
   ========================================================================== */

import { el } from '../utils.js';
import { chemNode, shuffleForAttempt, builderTip } from './shared.js';

export function createInitialState(part, attemptSeed = 'rank') {
  const shuffled = shuffleForAttempt(part.items || [], `${attemptSeed}:rank`);
  return {
    // Array of tiers (each tier is an array of item ids)
    tiers: shuffled.map(it => [it.id]),
  };
}

export function hasInput(state) {
  return Array.isArray(state.tiers) && state.tiers.length > 0;
}

function flatten(tiers) {
  const out = [];
  (tiers || []).forEach((tier, ti) => {
    tier.forEach((id, pos) => out.push({ id, tierIdx: ti, isTiedWithAbove: pos > 0 }));
  });
  return out;
}

function rebuildFromFlags(rows) {
  const tiers = [];
  for (const r of rows) {
    if (r.isTiedWithAbove && tiers.length > 0) {
      tiers[tiers.length - 1].push(r.id);
    } else {
      tiers.push([r.id]);
    }
  }
  return tiers;
}

export function render(container, part, state, { checkResult = null, onMutate }) {
  container.textContent = '';
  const itemsById = new Map((part.items || []).map(it => [it.id, it]));
  const rightSet = new Set(checkResult?.rightKeys || []);
  const wrongSet = new Set(checkResult?.wrongKeys || []);
  const rows = flatten(state.tiers);

  container.appendChild(el('span', { class: 'rank-end-label', text: `▲ ${part.from || 'Lowest'}` }));
  const list = el('div', { class: 'rank-list', role: 'list', 'aria-label': `Ranking from ${part.from || 'lowest'} to ${part.to || 'highest'}` });

  rows.forEach((r, idx) => {
    const it = itemsById.get(r.id);
    if (!it) return;
    const stCls = rightSet.has(`item:${r.id}`) ? 'piece-right' : wrongSet.has(`item:${r.id}`) ? 'piece-wrong' : '';
    const rowEl = el('div', {
      class: `rank-item ${r.isTiedWithAbove ? 'is-tied' : ''} ${stCls}`.trim(),
      role: 'listitem',
      draggable: 'true',
    },
      el('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } },
        el('span', { class: 'chain-num', text: r.isTiedWithAbove ? '=' : String(r.tierIdx + 1) }),
        chemNode(it.label),
      ),
      el('div', { class: 'row', style: { gap: '4px', flexWrap: 'wrap' } },
        idx > 0 ? el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          'aria-pressed': r.isTiedWithAbove ? 'true' : 'false',
          title: 'Tie with item above',
          onClick: () => onMutate(s => {
            const flat = flatten(s.tiers);
            flat[idx].isTiedWithAbove = !flat[idx].isTiedWithAbove;
            s.tiers = rebuildFromFlags(flat);
          }),
        }, r.isTiedWithAbove ? 'Untie' : 'Tie =') : null,
        el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          disabled: idx === 0,
          'aria-label': `Move ${it.label} up`,
          onClick: () => onMutate(s => {
            const flat = flatten(s.tiers);
            [flat[idx - 1], flat[idx]] = [flat[idx], flat[idx - 1]];
            if (idx - 1 === 0) flat[0].isTiedWithAbove = false;
            s.tiers = rebuildFromFlags(flat);
          }),
        }, '↑'),
        el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          disabled: idx === rows.length - 1,
          'aria-label': `Move ${it.label} down`,
          onClick: () => onMutate(s => {
            const flat = flatten(s.tiers);
            [flat[idx], flat[idx + 1]] = [flat[idx + 1], flat[idx]];
            flat[0].isTiedWithAbove = false;
            s.tiers = rebuildFromFlags(flat);
          }),
        }, '↓'),
      ),
    );

    rowEl.addEventListener('dragstart', (e) => {
      e.dataTransfer?.setData('text/plain', JSON.stringify({ type: 'rank', from: idx }));
    });
    rowEl.addEventListener('dragover', (e) => { e.preventDefault(); rowEl.classList.add('piece-selected'); });
    rowEl.addEventListener('dragleave', () => rowEl.classList.remove('piece-selected'));
    rowEl.addEventListener('drop', (e) => {
      e.preventDefault();
      rowEl.classList.remove('piece-selected');
      try {
        const d = JSON.parse(e.dataTransfer?.getData('text/plain') || '{}');
        if (d.type === 'rank' && typeof d.from === 'number' && d.from !== idx) {
          onMutate(s => {
            const flat = flatten(s.tiers);
            const [moved] = flat.splice(d.from, 1);
            flat.splice(idx, 0, moved);
            flat[0].isTiedWithAbove = false;
            s.tiers = rebuildFromFlags(flat);
          });
        }
      } catch (_) {}
    });

    list.appendChild(rowEl);
  });

  container.appendChild(list);
  container.appendChild(el('span', { class: 'rank-end-label', text: `▼ ${part.to || 'Highest'}` }));
  container.appendChild(builderTip('Use ↑/↓ buttons or drag to reorder. Tap "Tie =" when two items share the same rank.'));
}
