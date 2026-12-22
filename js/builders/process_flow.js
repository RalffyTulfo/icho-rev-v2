/* ==========================================================================
   Builder 10: process_flow (directed node arrows + condition chips per arrow)
   - Tap "From" node then "To" node to create an arrow (a → b)
   - Toggle condition chips directly on each created arrow card
   ========================================================================== */

import { el } from '../utils.js';
import { chemNode, shuffleForAttempt, builderTip } from './shared.js';

export function createInitialState() {
  return { links: [], on: {}, _fromNode: null };
}

export function hasInput(state) {
  return (state.links || []).length > 0;
}

export function render(container, part, state, { checkResult = null, attemptSeed = 'flow', onMutate }) {
  container.textContent = '';
  const nodes = part.nodes || [];
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const conditions = shuffleForAttempt(part.conditions || [], `${attemptSeed}:flow`);
  const rightSet = new Set(checkResult?.rightKeys || []);
  const wrongSet = new Set(checkResult?.wrongKeys || []);

  // Node selector buttons (tap source -> tap destination to draw arrow)
  const nodesWrap = el('div', { class: 'flow-nodes', role: 'group', 'aria-label': 'Process nodes' });
  for (const n of nodes) {
    const active = state._fromNode === n.id;
    nodesWrap.appendChild(el('button', {
      type: 'button',
      class: `piece-chip ${active ? 'piece-selected' : ''}`.trim(),
      'aria-pressed': active ? 'true' : 'false',
      onClick: () => onMutate(s => {
        if (!s._fromNode) {
          s._fromNode = n.id;
        } else if (s._fromNode === n.id) {
          s._fromNode = null;
        } else {
          const exists = s.links.some(([a, b]) => a === s._fromNode && b === n.id);
          if (!exists) s.links.push([s._fromNode, n.id]);
          s._fromNode = null;
        }
      }),
    }, chemNode(n.label)));
  }

  container.appendChild(el('span', {
    class: 'caption',
    text: state._fromNode
      ? `Selected source: ${nodeMap.get(state._fromNode)?.label || state._fromNode}. Now tap a destination node to connect with →`
      : '1. Tap a source node, then 2. tap a destination node to add a directed arrow:',
  }));
  container.appendChild(nodesWrap);

  // Links list with condition chips
  const linksList = el('div', { class: 'flow-links-list', role: 'group', 'aria-label': 'Connected arrows and conditions' });
  if (!(state.links || []).length) {
    linksList.appendChild(el('div', { class: 'piece-pool' },
      el('span', { class: 'caption', text: 'No arrows yet. Connect two nodes above to start building the process flow.' }),
    ));
  } else {
    state.links.forEach(([a, b], idx) => {
      const lk = `${a}>${b}`;
      const isBadLink = wrongSet.has(`extraLink:${lk}`) || wrongSet.has(`on:${lk}`);
      const isGoodLink = rightSet.has(`link:${lk}`) && !wrongSet.has(`on:${lk}`);
      const selectedConds = new Set(state.on?.[lk] || []);

      const condRow = el('div', { class: 'builder-controls' },
        ...conditions.map(c => {
          const on = selectedConds.has(c.id);
          return el('button', {
            type: 'button',
            class: `piece-chip ${on ? 'piece-selected' : ''}`.trim(),
            'aria-pressed': on ? 'true' : 'false',
            onClick: () => onMutate(s => {
              const cur = new Set(s.on[lk] || []);
              if (cur.has(c.id)) cur.delete(c.id);
              else cur.add(c.id);
              s.on[lk] = Array.from(cur);
            }),
          }, chemNode(c.label));
        }),
      );

      linksList.appendChild(el('div', { class: `flow-link-card ${isBadLink ? 'piece-wrong' : isGoodLink ? 'piece-right' : ''}`.trim() },
        el('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
          el('strong', null, chemNode(nodeMap.get(a)?.label || a), ' → ', chemNode(nodeMap.get(b)?.label || b)),
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            'aria-label': `Remove arrow ${a} to ${b}`,
            onClick: () => onMutate(s => {
              s.links.splice(idx, 1);
              delete s.on[lk];
            }),
          }, 'Remove arrow'),
        ),
        conditions.length ? el('div', { class: 'stack-sm' },
          el('span', { class: 'caption', text: 'Attach condition / reagent chips to this arrow (optional):' }),
          condRow,
        ) : null,
      ));
    });
  }

  container.appendChild(linksList);
  container.appendChild(builderTip('Add arrows in exact sequence and toggle all condition chips that belong on each arrow.'));
}
