/* ==========================================================================
   Builder 2: structure (Lewis structures + shape + post-check 3D preview)
   - SVG atom canvas: tap/click two atoms (or press Enter) to cycle bond 0→1→2→3→0
   - Selected atom controls: Lone pairs (-/+) and Formal charge (-/+)
   - Shape choice buttons; rotatable 3D preview ONLY shown after checking!
   ========================================================================== */

import { el, svgEl } from '../utils.js';
import { bondKey, chemNode, builderTip } from './shared.js';

export function createInitialState(part) {
  const lonePairs = {};
  const charges = {};
  for (const a of part.atoms || []) {
    lonePairs[a.id] = 0;
    charges[a.id] = 0;
  }
  return {
    bonds: {},
    lonePairs,
    charges,
    shape: '',
    _selectedAtom: null,
  };
}

export function hasInput(state) {
  if (Object.values(state.bonds || {}).some(v => Number(v) > 0)) return true;
  if (Object.values(state.lonePairs || {}).some(v => Number(v) > 0)) return true;
  if (Object.values(state.charges || {}).some(v => Number(v) !== 0)) return true;
  if (state.shape) return true;
  return false;
}

function layoutAtoms(atoms, w = 480, h = 290) {
  const n = atoms.length;
  const cx = w / 2;
  const cy = h / 2;
  if (n === 1) return [{ ...atoms[0], x: cx, y: cy }];
  if (n === 2) return [
    { ...atoms[0], x: cx - 85, y: cy },
    { ...atoms[1], x: cx + 85, y: cy },
  ];
  // Place first atom (usually central atom) at center, others on a circle
  const out = [{ ...atoms[0], x: cx, y: cy }];
  const outer = atoms.slice(1);
  const r = Math.min(w, h) * 0.36;
  const startAngle = outer.length === 2 ? Math.PI : -Math.PI / 2;
  outer.forEach((a, i) => {
    const ang = startAngle + (Math.PI * 2 * i) / outer.length;
    out.push({ ...a, x: cx + Math.cos(ang) * r * 1.18, y: cy + Math.sin(ang) * r * 0.92 });
  });
  return out;
}

function drawBondLines(svg, a, b, order, color, width = 3) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const offsets = order === 1 ? [0] : order === 2 ? [-5.5, 5.5] : [-8.5, 0, 8.5];
  for (const off of offsets) {
    svg.appendChild(svgEl('line', {
      x1: (a.x + nx * off).toFixed(1),
      y1: (a.y + ny * off).toFixed(1),
      x2: (b.x + nx * off).toFixed(1),
      y2: (b.y + ny * off).toFixed(1),
      stroke: color,
      'stroke-width': String(width),
      'stroke-linecap': 'round',
    }));
  }
}

function mount3DPreview(wrap, atoms, bondsMap) {
  const canvas = el('canvas', { width: 320, height: 210, style: { width: '100%', height: '190px', display: 'block', cursor: 'grab' }, 'aria-label': 'Post-check rotatable 3D molecular preview' });
  wrap.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const pos = atoms.map((a, i) => {
    if (i === 0) return { ...a, x: 0, y: 0, z: 0 };
    const k = atoms.length - 1;
    const ang = ((i - 1) / k) * Math.PI * 2;
    const zOff = k >= 3 ? ((i % 2 === 0 ? 1 : -1) * 0.35) : 0;
    return { ...a, x: Math.cos(ang), y: Math.sin(ang), z: zOff };
  });
  let yaw = 0.45;
  let pitch = -0.25;
  let drag = null;

  function draw() {
    const cs = getComputedStyle(document.documentElement);
    const ink = cs.getPropertyValue('--ink').trim() || '#1A1A18';
    const accent = cs.getPropertyValue('--accent').trim() || '#B14B29';
    const surface = cs.getPropertyValue('--surface').trim() || '#FFF';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const sc = 68;
    const proj = (p) => {
      const x1 = p.x * Math.cos(yaw) - p.z * Math.sin(yaw);
      const z1 = p.x * Math.sin(yaw) + p.z * Math.cos(yaw);
      const y2 = p.y * Math.cos(pitch) - z1 * Math.sin(pitch);
      const z2 = p.y * Math.sin(pitch) + z1 * Math.cos(pitch);
      const d = 3.2 / (3.2 - z2);
      return { sx: cx + x1 * sc * d, sy: cy - y2 * sc * d, z: z2, d, el: p.el, id: p.id };
    };
    const pts = pos.map(proj);
    const byId = new Map(pts.map(p => [p.id, p]));
    ctx.strokeStyle = ink;
    for (const [k, ord] of Object.entries(bondsMap)) {
      if (!ord) continue;
      const [idA, idB] = k.split('|');
      const pa = byId.get(idA);
      const pb = byId.get(idB);
      if (!pa || !pb) continue;
      ctx.lineWidth = ord === 1 ? 3 : ord === 2 ? 4.5 : 6;
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
      ctx.stroke();
    }
    pts.sort((a, b) => a.z - b.z).forEach((p, idx) => {
      const r = (p.id === atoms[0].id ? 20 : 15) * p.d;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
      ctx.fillStyle = p.el === 'H' ? surface : accent;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.fillStyle = p.el === 'H' ? ink : '#FAF9F5';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.el, p.sx, p.sy);
    });
  }

  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    yaw += (e.clientX - drag.x) * 0.015;
    pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - drag.y) * 0.015));
    drag = { x: e.clientX, y: e.clientY };
    draw();
  });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  draw();
}

export function render(container, part, state, { checkResult = null, checkedOnce = false, onMutate }) {
  container.textContent = '';
  const atoms = layoutAtoms(part.atoms || []);
  const byId = new Map(atoms.map(a => [a.id, a]));
  const wrongSet = new Set(checkResult?.wrongKeys || []);
  const rightSet = new Set(checkResult?.rightKeys || []);
  const cs = getComputedStyle(document.documentElement);
  const ink = cs.getPropertyValue('--ink').trim() || '#1A1A18';
  const sage = cs.getPropertyValue('--sage').trim() || '#2E6F40';
  const trap = cs.getPropertyValue('--trap-text').trim() || '#9E3122';
  const accent = cs.getPropertyValue('--accent').trim() || '#B14B29';
  const surface = cs.getPropertyValue('--surface').trim() || '#FFFFFF';

  const svg = svgEl('svg', { viewBox: '0 0 480 290', role: 'group', 'aria-label': 'Lewis structure drawing canvas' });

  // Draw bonds first
  for (const [bk, order] of Object.entries(state.bonds || {})) {
    if (!order) continue;
    const [aId, bId] = bk.split('|');
    const a = byId.get(aId);
    const b = byId.get(bId);
    if (!a || !b) continue;
    const col = rightSet.has(`bond:${bk}`) ? sage : wrongSet.has(`bond:${bk}`) ? trap : ink;
    drawBondLines(svg, a, b, order, col, 3.2);
  }

  // Draw atoms + lone pairs + charges
  for (const atom of atoms) {
    const selected = state._selectedAtom === atom.id;
    const aRight = rightSet.has(`atom:${atom.id}`);
    const aWrong = wrongSet.has(`atom:${atom.id}`);
    const strokeCol = selected ? accent : aRight ? sage : aWrong ? trap : ink;
    const lp = Number(state.lonePairs?.[atom.id] || 0);
    const chg = Number(state.charges?.[atom.id] || 0);

    const handleAtomClick = () => {
      onMutate(s => {
        if (!s._selectedAtom) {
          s._selectedAtom = atom.id;
        } else if (s._selectedAtom === atom.id) {
          s._selectedAtom = null;
        } else {
          const bk = bondKey(s._selectedAtom, atom.id);
          s.bonds[bk] = ((s.bonds[bk] || 0) + 1) % 4;
          if (s.bonds[bk] === 0) delete s.bonds[bk];
          s._selectedAtom = null;
        }
      });
    };

    const g = svgEl('g', {
      class: 'struct-atom-node',
      role: 'button',
      tabindex: '0',
      'aria-label': `Atom ${atom.el} (${atom.id}), ${lp} lone pairs, formal charge ${chg}. ${state._selectedAtom && state._selectedAtom !== atom.id ? 'Press Enter to cycle bond.' : 'Press Enter to select.'}`,
      onClick: handleAtomClick,
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleAtomClick();
        }
      },
    });

    // Selection halo
    if (selected) {
      g.appendChild(svgEl('circle', { cx: atom.x, cy: atom.y, r: 30, fill: 'none', stroke: accent, 'stroke-width': '2.5', 'stroke-dasharray': '4 3' }));
    }
    g.appendChild(svgEl('circle', { cx: atom.x, cy: atom.y, r: 24, fill: surface, stroke: strokeCol, 'stroke-width': selected || aRight || aWrong ? '3' : '2' }));
    const lbl = svgEl('text', {
      x: atom.x,
      y: atom.y + 5,
      'text-anchor': 'middle',
      fill: ink,
      'font-size': '16',
      'font-weight': '700',
      'font-family': 'system-ui, sans-serif',
    });
    lbl.textContent = atom.el;
    g.appendChild(lbl);

    // Lone pairs as dot pairs placed evenly around atom rim
    const lpAngles = [-Math.PI / 2, Math.PI / 2, 0, Math.PI];
    for (let i = 0; i < Math.min(4, lp); i += 1) {
      const ang = lpAngles[i];
      const rx = atom.x + Math.cos(ang) * 32;
      const ry = atom.y + Math.sin(ang) * 32;
      const tx = -Math.sin(ang) * 4.5;
      const ty = Math.cos(ang) * 4.5;
      g.appendChild(svgEl('circle', { cx: rx - tx, cy: ry - ty, r: 3, fill: accent }));
      g.appendChild(svgEl('circle', { cx: rx + tx, cy: ry + ty, r: 3, fill: accent }));
    }

    // Formal charge badge
    if (chg !== 0) {
      const chgTxt = chg > 0 ? (chg === 1 ? '+' : `${chg}+`) : (chg === -1 ? '−' : `${Math.abs(chg)}−`);
      g.appendChild(svgEl('circle', { cx: atom.x + 20, cy: atom.y - 20, r: 10, fill: accent }));
      const ct = svgEl('text', { x: atom.x + 20, y: atom.y - 16, 'text-anchor': 'middle', fill: '#FAF9F5', 'font-size': '11', 'font-weight': '700' });
      ct.textContent = chgTxt;
      g.appendChild(ct);
    }

    svg.appendChild(g);
  }

  container.appendChild(el('div', { class: 'struct-canvas-wrap' }, svg));

  // Selected atom lone-pair & formal-charge toolbar
  const selAtom = atoms.find(a => a.id === state._selectedAtom);
  if (selAtom) {
    const lp = Number(state.lonePairs?.[selAtom.id] || 0);
    const chg = Number(state.charges?.[selAtom.id] || 0);
    container.appendChild(el('div', { class: 'builder-controls' },
      el('span', { class: 'badge badge-accent', text: `Selected: ${selAtom.el} (${selAtom.id})` }),
      el('div', { class: 'stepper-row' },
        el('span', { class: 'caption', text: 'Lone pairs' }),
        el('button', { type: 'button', class: 'stepper-btn', 'aria-label': 'Remove lone pair', onClick: () => onMutate(s => { s.lonePairs[selAtom.id] = Math.max(0, (s.lonePairs[selAtom.id] || 0) - 1); }) }, '−'),
        el('span', { class: 'stepper-val', text: String(lp) }),
        el('button', { type: 'button', class: 'stepper-btn', 'aria-label': 'Add lone pair', onClick: () => onMutate(s => { s.lonePairs[selAtom.id] = Math.min(4, (s.lonePairs[selAtom.id] || 0) + 1); }) }, '+'),
      ),
      el('div', { class: 'stepper-row' },
        el('span', { class: 'caption', text: 'Charge' }),
        el('button', { type: 'button', class: 'stepper-btn', 'aria-label': 'Decrease formal charge', onClick: () => onMutate(s => { s.charges[selAtom.id] = Math.max(-3, (s.charges[selAtom.id] || 0) - 1); }) }, '−'),
        el('span', { class: 'stepper-val', text: chg > 0 ? `+${chg}` : String(chg) }),
        el('button', { type: 'button', class: 'stepper-btn', 'aria-label': 'Increase formal charge', onClick: () => onMutate(s => { s.charges[selAtom.id] = Math.min(3, (s.charges[selAtom.id] || 0) + 1); }) }, '+'),
      ),
      el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => onMutate(s => { s._selectedAtom = null; }) }, 'Deselect'),
    ));
  } else {
    container.appendChild(builderTip('Tap one atom to edit lone pairs/charge, or tap two atoms in sequence to cycle single → double → triple → no bond.'));
  }

  // Shape options
  if (Array.isArray(part.shapeOptions) && part.shapeOptions.length) {
    const shCls = rightSet.has('shape') ? 'piece-right' : wrongSet.has('shape') ? 'piece-wrong' : '';
    container.appendChild(el('div', { class: 'stack-sm' },
      el('label', { class: 'caption', text: 'Molecular shape:' }),
      el('div', { class: 'builder-controls' },
        ...part.shapeOptions.map(opt => {
          const active = state.shape === opt;
          return el('button', {
            type: 'button',
            class: `piece-chip ${active ? 'piece-selected' : ''} ${active ? shCls : ''}`.trim(),
            'aria-pressed': active ? 'true' : 'false',
            onClick: () => onMutate(s => { s.shape = opt; }),
          }, chemNode(opt));
        }),
      ),
    ));
  }

  // 3D rotatable preview strictly AFTER first check (never spoils the answer beforehand!)
  if (checkedOnce) {
    const prevWrap = el('div', { class: 'card stack-sm' },
      el('span', { class: 'caption', text: '3D preview (drag to rotate — unlocked after checking):' }),
    );
    mount3DPreview(prevWrap, part.atoms || [], state.bonds || {});
    container.appendChild(prevWrap);
  }
}
