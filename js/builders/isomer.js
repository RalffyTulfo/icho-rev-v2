/* ==========================================================================
   Builder 3: isomer (octahedral | square_planar | tetrahedral)
   - Rotatable 3D Canvas geometry (pointer drag)
   - Tap/select ligand from tray, then tap any vertex button (full keyboard & touch!)
   - Optional chirality toggle when part.answer.chiral is specified
   ========================================================================== */

import { el } from '../utils.js';
import { ISOMER_SLOTS } from './checker.js';
import { chemNode, makeSelectableChip, builderTip } from './shared.js';

export function createInitialState() {
  return { placed: {}, chiral: null, _selectedLigand: null };
}

export function hasInput(state) {
  return Object.values(state.placed || {}).some(Boolean);
}

const LIGAND_COLORS = ['#B14B29', '#2E6799', '#2E6F40', '#8E5B12', '#6C3D82', '#3F4B58'];

function render3DCanvas(canvasWrap, geometry, ligands, placed, onSlotClick) {
  const slots = ISOMER_SLOTS[geometry] || ISOMER_SLOTS.octahedral;
  const canvas = el('canvas', {
    width: 480,
    height: 320,
    'aria-label': `Rotatable 3D ${geometry.replace('_', ' ')} coordination complex. Drag to rotate.`,
    style: { width: '100%', height: '100%', display: 'block', cursor: 'grab' },
  });
  canvasWrap.textContent = '';
  canvasWrap.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const colMap = new Map(ligands.map((l, i) => [l.label, LIGAND_COLORS[i % LIGAND_COLORS.length]]));

  let yaw = 0.62;
  let pitch = -0.35;
  let drag = null;
  let projectedSlots = [];

  function proj(pos) {
    const [x, y, z] = pos;
    const x1 = x * Math.cos(yaw) - z * Math.sin(yaw);
    const z1 = x * Math.sin(yaw) + z * Math.cos(yaw);
    const y2 = y * Math.cos(pitch) - z1 * Math.sin(pitch);
    const z2 = y * Math.sin(pitch) + z1 * Math.cos(pitch);
    const d = 3.4 / (3.4 - z2);
    return { sx: 240 + x1 * 102 * d, sy: 162 - y2 * 102 * d, z: z2, d };
  }

  function draw() {
    const cs = getComputedStyle(document.documentElement);
    const ink = cs.getPropertyValue('--ink').trim() || '#1A1A18';
    const border = cs.getPropertyValue('--border-strong').trim() || '#B5AFA0';
    const surface = cs.getPropertyValue('--surface').trim() || '#FFFFFF';
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw central metal & bonds to slots
    const center = { sx: 240, sy: 162, z: 0 };
    projectedSlots = slots.map(s => ({ ...s, ...proj(s.pos) }));

    // Draw axial bonds first
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    for (const ps of projectedSlots) {
      ctx.beginPath();
      ctx.moveTo(center.sx, center.sy);
      ctx.lineTo(ps.sx, ps.sy);
      ctx.stroke();
    }

    // Center metal atom
    ctx.beginPath();
    ctx.arc(center.sx, center.sy, 18, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.fillStyle = surface;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M', center.sx, center.sy);

    // Vertices sorted back-to-front
    projectedSlots.slice().sort((a, b) => a.z - b.z).forEach((ps, _, __) => {
      const lbl = placed[ps.id];
      const r = (lbl ? 22 : 16) * ps.d;
      ctx.beginPath();
      ctx.arc(ps.sx, ps.sy, r, 0, Math.PI * 2);
      ctx.fillStyle = lbl ? (colMap.get(lbl) || '#B14B29') : surface;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = lbl ? '#FAF9F5' : border;
      ctx.stroke();
      ctx.fillStyle = lbl ? '#FAF9F5' : ink;
      ctx.font = lbl ? '700 12px system-ui, sans-serif' : '600 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl || ps.label.split(' ')[0], ps.sx, ps.sy);
    });
  }

  let moved = false;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY };
    moved = false;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 3) moved = true;
    yaw += dx * 0.012;
    pitch = Math.max(-1.3, Math.min(1.3, pitch + dy * 0.012));
    drag = { x: e.clientX, y: e.clientY };
    draw();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!moved) {
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
      // Pick closest vertex within hit radius
      let best = null;
      let bestD = 32;
      for (const ps of projectedSlots) {
        const d = Math.hypot(ps.sx - x, ps.sy - y);
        if (d < bestD) { bestD = d; best = ps; }
      }
      if (best && onSlotClick) onSlotClick(best.id);
    }
    drag = null;
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  draw();
}

export function render(container, part, state, { checkResult = null, onMutate }) {
  container.textContent = '';
  const slots = ISOMER_SLOTS[part.geometry] || ISOMER_SLOTS.octahedral;
  const ligands = part.ligands || [];
  const usedCounts = {};
  for (const v of Object.values(state.placed || {})) {
    if (v) usedCounts[v] = (usedCounts[v] || 0) + 1;
  }

  // Ligand tray
  const tray = el('div', { class: 'piece-pool', role: 'group', 'aria-label': 'Available ligands' });
  for (const lig of ligands) {
    const rem = Number(lig.count || 0) - (usedCounts[lig.label] || 0);
    const active = state._selectedLigand === lig.label;
    tray.appendChild(makeSelectableChip({
      id: lig.label,
      label: `${lig.label} (${rem} left)`,
      selected: active,
      disabled: rem <= 0 && !active,
      draggable: false,
      onSelect: () => onMutate(s => { s._selectedLigand = active ? null : lig.label; }),
    }));
  }
  container.appendChild(el('div', { class: 'stack-sm' },
    el('span', { class: 'caption', text: '1. Select a ligand, then 2. tap a position on the 3D complex or slot list below:' }),
    tray,
  ));

  const stage = el('div', { class: 'isomer-stage' });
  const handleSlot = (slotId) => {
    onMutate(s => {
      if (s._selectedLigand) {
        s.placed[slotId] = s._selectedLigand;
        const usedNow = Object.values(s.placed).filter(x => x === s._selectedLigand).length;
        const cap = Number(ligands.find(l => l.label === s._selectedLigand)?.count || 0);
        if (usedNow >= cap) s._selectedLigand = null;
      } else if (s.placed[slotId]) {
        delete s.placed[slotId];
      }
    });
  };
  container.appendChild(stage);
  render3DCanvas(stage, part.geometry, ligands, state.placed || {}, handleSlot);

  // Accessible slot buttons (keyboard & touch parity)
  const slotRow = el('div', { class: 'builder-controls', role: 'group', 'aria-label': 'Coordination positions' });
  for (const s of slots) {
    const lbl = state.placed?.[s.id] || 'empty';
    slotRow.appendChild(el('button', {
      type: 'button',
      class: `piece-chip ${state.placed?.[s.id] ? 'piece-selected' : ''}`.trim(),
      'aria-label': `Position ${s.label}: ${lbl}. Activate to ${state._selectedLigand ? `place ${state._selectedLigand}` : 'clear'}.`,
      onClick: () => handleSlot(s.id),
    }, el('span', { class: 'caption', text: s.label }), chemNode(lbl)));
  }
  container.appendChild(slotRow);

  if (part.answer?.chiral !== undefined) {
    const rightSet = new Set(checkResult?.rightKeys || []);
    const wrongSet = new Set(checkResult?.wrongKeys || []);
    const chCls = rightSet.has('chiral') ? 'piece-right' : wrongSet.has('chiral') ? 'piece-wrong' : '';
    container.appendChild(el('div', { class: 'builder-controls' },
      el('span', { class: 'caption', text: 'Optical activity:' }),
      el('button', {
        type: 'button',
        class: `piece-chip ${state.chiral === true ? 'piece-selected' : ''} ${state.chiral === true ? chCls : ''}`.trim(),
        'aria-pressed': state.chiral === true ? 'true' : 'false',
        onClick: () => onMutate(s => { s.chiral = true; }),
      }, 'Chiral (optically active)'),
      el('button', {
        type: 'button',
        class: `piece-chip ${state.chiral === false ? 'piece-selected' : ''} ${state.chiral === false ? chCls : ''}`.trim(),
        'aria-pressed': state.chiral === false ? 'true' : 'false',
        onClick: () => onMutate(s => { s.chiral = false; }),
      }, 'Achiral (superimposable mirror image)'),
    ));
  }

  container.appendChild(builderTip('Drag the 3D diagram to inspect cis (90°), trans (180°), fac, and mer angles. Tap a filled slot without a ligand selected to clear it.'));
}
