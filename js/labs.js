/* ==========================================================================
   IChO Trap-First Trainer — Interactive Virtual Labs (Extracted & Hardened)
   Zero innerHTML; full keyboard, touch, light/dark token fidelity.
   Exports:
     - mountOrbitalBoxRack(container, { mode, config, onChange, compact })
     - mountInteractiveFigure(container, moduleCodeOrLabType)
   Covers: cft, mot, aufbau, nodes (3D orbital!), vsepr,
           u5_1, u5_2, u5_3a, u5_3b, u5_3c, u5_4, u5_6_complex, u5_6_3d, u5_7
   ========================================================================== */

import { el, svgEl, clear, announce } from './utils.js';
import { renderMathText } from './math.js';
import { mountOrbital3D } from './orbital3d.js';

function mathEl(text, tag = 'span', cls = '') {
  const n = el(tag, cls ? { class: cls } : null);
  renderMathText(String(text ?? ''), n);
  return n;
}

/**
 * Reusable interactive orbital box rack (used by Aufbau, CFT, and MOT labs).
 * Click/Enter any box to cycle empty -> ↑ -> ↑↓ -> empty.
 */
export function mountOrbitalBoxRack(container, { mode = 'aufbau', config = {}, onChange = null, compact = false } = {}) {
  clear(container);
  let levels = [];
  if (mode === 'cft') {
    const geom = config.geometry || 'octahedral';
    if (geom === 'tetrahedral') {
      levels = [
        { id: 't2', label: '$t_2$ (+0.4$\\Delta_t$)', boxes: 3 },
        { id: 'e', label: '$e$ (−0.6$\\Delta_t$)', boxes: 2 },
      ];
    } else if (geom === 'square_planar') {
      levels = [
        { id: 'dx2y2', label: '$d_{x^2-y^2}$', boxes: 1 },
        { id: 'dxy', label: '$d_{xy}$', boxes: 1 },
        { id: 'dz2', label: '$d_{z^2}$', boxes: 1 },
        { id: 'dxzyz', label: '$d_{xz}, d_{yz}$', boxes: 2 },
      ];
    } else {
      levels = [
        { id: 'eg', label: '$e_g$ (+0.6$\\Delta_o$)', boxes: 2 },
        { id: 't2g', label: '$t_{2g}$ (−0.4$\\Delta_o$)', boxes: 3 },
      ];
    }
  } else if (mode === 'mot') {
    const spMix = Boolean(config.spMixing);
    levels = spMix
      ? [
          { id: 's2p_s', label: '$\\sigma^*_{2p}$', boxes: 1 },
          { id: 'p2p_s', label: '$\\pi^*_{2p}$', boxes: 2 },
          { id: 's2p', label: '$\\sigma_{2p}$', boxes: 1 },
          { id: 'p2p', label: '$\\pi_{2p}$', boxes: 2 },
        ]
      : [
          { id: 's2p_s', label: '$\\sigma^*_{2p}$', boxes: 1 },
          { id: 'p2p_s', label: '$\\pi^*_{2p}$', boxes: 2 },
          { id: 'p2p', label: '$\\pi_{2p}$', boxes: 2 },
          { id: 's2p', label: '$\\sigma_{2p}$', boxes: 1 },
        ];
  } else {
    levels = [
      { id: '3d', label: '$3d$', boxes: 5 },
      { id: '4s', label: '$4s$', boxes: 1 },
      { id: '3p', label: '$3p$', boxes: 3 },
      { id: '3s', label: '$3s$', boxes: 1 },
    ];
  }

  // Note: CSS .orb-ladder reverses column order, so provide levels lowest-first internally
  const ordered = levels.slice().reverse();
  const state = {};
  ordered.forEach(l => {
    state[l.id] = Array.isArray(config.preset?.[l.id])
      ? config.preset[l.id].slice(0, l.boxes)
      : Array(l.boxes).fill(0);
  });

  const rack = el('div', { class: 'orb-rack-card' });
  const stats = el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', alignItems: 'center' } });
  const ladder = el('div', { class: 'orb-ladder' });

  function computeSummary() {
    let total = 0;
    let unpaired = 0;
    for (const l of ordered) {
      for (const occ of state[l.id]) {
        total += occ;
        if (occ === 1) unpaired += 1;
      }
    }
    const mu = Math.sqrt(unpaired * (unpaired + 2)).toFixed(2);
    clear(stats);
    stats.appendChild(el('span', { class: 'badge', text: `Total e⁻: ${total}` }));
    stats.appendChild(el('span', { class: `badge ${unpaired ? 'badge-accent' : 'badge-sage'}`, text: `Unpaired: ${unpaired} (${unpaired ? 'paramagnetic' : 'diamagnetic'})` }));
    stats.appendChild(el('span', { class: 'badge', text: `μ ≈ ${mu} BM` }));

    if (mode === 'cft' && (config.geometry || 'octahedral') === 'octahedral') {
      const t2g = (state.t2g || []).reduce((a, b) => a + b, 0);
      const eg = (state.eg || []).reduce((a, b) => a + b, 0);
      const cfse = (-0.4 * t2g + 0.6 * eg).toFixed(1);
      stats.appendChild(el('span', { class: 'badge badge-accent', text: `CFSE: ${cfse} Δo` }));
    }
    if (mode === 'mot') {
      const bonding = ((state.s2p || []).reduce((a, b) => a + b, 0)) + ((state.p2p || []).reduce((a, b) => a + b, 0));
      const anti = ((state.s2p_s || []).reduce((a, b) => a + b, 0)) + ((state.p2p_s || []).reduce((a, b) => a + b, 0));
      const bo = ((bonding - anti) / 2).toFixed(1);
      stats.appendChild(el('span', { class: 'badge badge-accent', text: `BO (2p): ${bo}` }));
    }
    if (onChange) onChange({ occupancy: state, total, unpaired, mu });
  }

  function renderLadder() {
    clear(ladder);
    for (const l of ordered) {
      const boxes = el('div', { class: 'orb-boxes' });
      state[l.id].forEach((occ, idx) => {
        const glyph = occ === 0 ? '' : occ === 1 ? '↑' : '↑↓';
        boxes.appendChild(el('button', {
          type: 'button',
          class: 'orb-box',
          style: compact ? { width: '44px', height: '44px', fontSize: '1.1rem' } : null,
          'aria-label': `${l.id} box ${idx + 1}: ${occ === 0 ? 'empty' : occ === 1 ? 'single electron' : 'paired electrons'}`,
          text: glyph,
          onClick: () => {
            state[l.id][idx] = (state[l.id][idx] + 1) % 3;
            renderLadder();
            computeSummary();
          },
        }));
      });
      ladder.appendChild(el('div', { class: 'orb-level' },
        mathEl(l.label, 'div', 'orb-level-label'),
        boxes,
      ));
    }
  }

  const controls = el('div', { class: 'builder-controls' },
    el('button', {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      onClick: () => {
        ordered.forEach(l => { state[l.id].fill(0); });
        renderLadder();
        computeSummary();
      },
    }, 'Clear rack'),
  );

  rack.append(stats, ladder, controls);
  container.appendChild(rack);
  renderLadder();
  computeSummary();

  return {
    getState: () => JSON.parse(JSON.stringify(state)),
    setPreset(preset) {
      ordered.forEach(l => {
        state[l.id] = Array.isArray(preset?.[l.id]) ? preset[l.id].slice(0, l.boxes) : Array(l.boxes).fill(0);
      });
      renderLadder();
      computeSummary();
    },
    clear: () => { ordered.forEach(l => state[l.id].fill(0)); renderLadder(); computeSummary(); },
  };
}

/* ---- Map subunit or explicit lab key to lab type ---- */
function resolveLabType(code) {
  const s = String(code || '').trim().toLowerCase();
  const direct = ['cft', 'mot', 'aufbau', 'nodes', 'vsepr', 'u5_1', 'u5_2', 'u5_3a', 'u5_3b', 'u5_3c', 'u5_4', 'u5_6_complex', 'u5_6_3d', 'u5_7'];
  if (direct.includes(s)) return s;
  const pref = s.split(/\s+/)[0];
  if (pref.startsWith('5.6.4')) return 'cft';
  if (pref.startsWith('5.6.5')) return 'u5_6_3d';
  if (pref.startsWith('5.6')) return 'u5_6_complex';
  if (pref.startsWith('5.7')) return 'u5_7';
  if (pref.startsWith('5.4')) return 'u5_4';
  if (pref.startsWith('5.3.2') || pref.startsWith('5.3.3')) return 'u5_3a';
  if (pref.startsWith('5.3.4') || pref.startsWith('5.3.5')) return 'u5_3b';
  if (pref.startsWith('5.3.6') || pref.startsWith('5.3.7')) return 'u5_3c';
  if (pref.startsWith('5.2')) return 'u5_2';
  if (pref.startsWith('5.1')) return 'u5_1';
  if (pref.startsWith('4.1') || pref.startsWith('4.4')) return 'aufbau';
  if (pref.startsWith('2.4')) return 'mot';
  if (pref.startsWith('2.1') || pref.startsWith('2.3')) return 'vsepr';
  if (pref.startsWith('1.2')) return 'nodes';
  return 'cft';
}

/* ---- Individual Lab Mount Functions ---- */

function mountCftLab(host) {
  let geom = 'octahedral';
  const presetHost = el('div', { class: 'builder-controls' });
  const rackHost = el('div');
  const note = el('p', { class: 'caption' });
  let rack = null;

  function renderGeom() {
    clear(rackHost);
    rack = mountOrbitalBoxRack(rackHost, { mode: 'cft', config: { geometry: geom } });
    note.textContent = geom === 'octahedral'
      ? 'Strong-field ligands (CN⁻, CO, en) maximize Δo → low-spin; weak-field (F⁻, Cl⁻, H₂O) → high-spin.'
      : geom === 'tetrahedral'
        ? 'Δt ≈ (4/9) Δo — tetrahedral complexes are almost always high-spin!'
        : 'Square planar is favored for d⁸ with strong-field ligands (e.g., [PtCl₄]²⁻, [Ni(CN)₄]²⁻).';
  }

  ['octahedral', 'tetrahedral', 'square_planar'].forEach(g => {
    presetHost.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      onClick: () => { geom = g; renderGeom(); announce(`Switched CFT geometry to ${g.replace('_', ' ')}`); },
    }, g.replace('_', ' ')));
  });
  const presets = el('div', { class: 'builder-controls' },
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { geom = 'octahedral'; renderGeom(); rack.setPreset({ t2g: [2, 2, 2], eg: [0, 0] }); } }, 'Fe²⁺ d⁶ low-spin'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { geom = 'octahedral'; renderGeom(); rack.setPreset({ t2g: [2, 1, 1], eg: [1, 1] }); } }, 'Fe²⁺ d⁶ high-spin'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { geom = 'octahedral'; renderGeom(); rack.setPreset({ t2g: [2, 2, 2], eg: [2, 1] }); } }, 'Cu²⁺ d⁹ (Jahn-Teller)'),
  );

  host.append(
    el('h3', { text: 'Crystal Field Splitting & Spin-State Lab' }),
    presetHost,
    presets,
    rackHost,
    note,
  );
  renderGeom();
}

function mountMotLab(host) {
  let spMixing = true;
  const rackHost = el('div');
  const desc = el('p', { class: 'caption' });
  let rack = null;

  function draw() {
    clear(rackHost);
    rack = mountOrbitalBoxRack(rackHost, { mode: 'mot', config: { spMixing } });
    desc.textContent = spMixing
      ? 'With s–p mixing (B₂, C₂, N₂): π₂p lies BELOW σ₂p. B₂ is paramagnetic (2 unpaired); C₂ is diamagnetic.'
      : 'Without strong s–p mixing (O₂, F₂, Ne₂): σ₂p lies BELOW π₂p. O₂ is paramagnetic (2 unpaired in π*₂p).';
  }

  const bar = el('div', { class: 'builder-controls' },
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { spMixing = true; draw(); } }, 'B₂–N₂ (s–p mixing ON)'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { spMixing = false; draw(); } }, 'O₂–F₂ (s–p mixing OFF)'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { spMixing = true; draw(); rack.setPreset({ p2p: [1, 1], s2p: [0], p2p_s: [0, 0], s2p_s: [0] }); } }, 'Preset: B₂'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { spMixing = true; draw(); rack.setPreset({ p2p: [2, 2], s2p: [2], p2p_s: [0, 0], s2p_s: [0] }); } }, 'Preset: N₂'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { spMixing = false; draw(); rack.setPreset({ s2p: [2], p2p: [2, 2], p2p_s: [1, 1], s2p_s: [0] }); } }, 'Preset: O₂'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { spMixing = false; draw(); rack.setPreset({ s2p: [2], p2p: [2, 2], p2p_s: [2, 1], s2p_s: [0] }); } }, 'Preset: O₂⁻'),
  );
  host.append(el('h3', { text: 'Period-2 Molecular Orbital Diagram Lab' }), bar, rackHost, desc);
  draw();
}

function mountAufbauLab(host) {
  const rackHost = el('div');
  const rack = mountOrbitalBoxRack(rackHost, { mode: 'aufbau' });
  const bar = el('div', { class: 'builder-controls' },
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => rack.setPreset({ '3s': [2], '3p': [2, 2, 2], '4s': [1], '3d': [1, 1, 1, 1, 1] }) }, 'Cr [Ar] 3d⁵4s¹'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => rack.setPreset({ '3s': [2], '3p': [2, 2, 2], '4s': [1], '3d': [2, 2, 2, 2, 2] }) }, 'Cu [Ar] 3d¹⁰4s¹'),
    el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => rack.setPreset({ '3s': [2], '3p': [2, 2, 2], '4s': [0], '3d': [2, 1, 1, 1, 1] }) }, 'Fe²⁺ (remove 4s first!)'),
  );
  host.append(
    el('h3', { text: 'Aufbau, Hund’s Rule & Cation Ionization Lab' }),
    bar,
    rackHost,
    el('p', { class: 'caption', text: 'Trap reminder: transition metals fill 4s before 3d, yet lose 4s electrons FIRST upon oxidation.' }),
  );
}

function mountNodesLab(host) {
  const wrap3d = el('div', { style: { width: '100%', height: '270px', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border)' } });
  const orbSelect = el('select', { class: 'select', 'aria-label': 'Select orbital' },
    ...['1s', '2s', '2pz', '3pz', '3dz2', '3dx2y2', '3dxy', '4fz3'].map(o => el('option', { value: o, text: o })),
  );
  let cut = false;
  let ctrl = null;
  const info = el('div', { class: 'badge badge-accent' });

  function getCounts(o) {
    const map = { '1s': [1, 0], '2s': [2, 0], '2pz': [2, 1], '3pz': [3, 1], '3dz2': [3, 2], '3dx2y2': [3, 2], '3dxy': [3, 2], '4fz3': [4, 3] };
    const [n, l] = map[o] || [2, 0];
    return { n, l, rad: n - l - 1, ang: l, tot: n - 1 };
  }

  function refresh() {
    const c = getCounts(orbSelect.value);
    info.textContent = `n=${c.n}, l=${c.l} · Radial nodes: ${c.rad} · Angular nodes: ${c.ang} · Total: ${c.tot}`;
    if (ctrl?.destroy) ctrl.destroy();
    ctrl = mountOrbital3D(wrap3d, { orbital: orbSelect.value, cutaway: cut });
  }

  orbSelect.value = '2s';
  orbSelect.addEventListener('change', refresh);
  const cutBtn = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm',
    onClick: () => { cut = !cut; cutBtn.textContent = cut ? 'Full orbital' : 'Cutaway (show radial nodes)'; refresh(); },
  }, 'Cutaway (show radial nodes)');

  host.append(
    el('h3', { text: '3D Wavefunction & Nodes Explorer' }),
    el('div', { class: 'builder-controls' }, orbSelect, cutBtn, info),
    wrap3d,
    el('p', { class: 'caption', text: 'Drag to rotate. Radial nodes = n − l − 1; angular (nodal planes/cones) = l; total nodes = n − 1.' }),
  );
  refresh();
  return { destroy: () => ctrl?.destroy?.() };
}

function mountVseprLab(host) {
  const configs = {
    'AX4 (0 LP)': { edg: 'Tetrahedral', shape: 'Tetrahedral', angle: '109.5°', ex: 'CH₄', pts: [[0, -68], [62, 42], [-62, 42], [28, 12]] },
    'AX3E (1 LP)': { edg: 'Tetrahedral', shape: 'Trigonal pyramidal', angle: '~107°', ex: 'NH₃', pts: [[64, 40], [-64, 40], [0, 56]], lp: [[0, -64]] },
    'AX2E2 (2 LP)': { edg: 'Tetrahedral', shape: 'Bent', angle: '~104.5°', ex: 'H₂O', pts: [[60, 44], [-60, 44]], lp: [[-34, -54], [34, -54]] },
    'AX4E (1 LP)': { edg: 'Trigonal bipyramidal', shape: 'Seesaw', angle: '<90° / <120°', ex: 'SF₄', pts: [[0, -70], [0, 70], [56, 18], [56, -18]], lp: [[-64, 0]] },
    'AX3E2 (2 LP)': { edg: 'Trigonal bipyramidal', shape: 'T-shaped', angle: '<90°', ex: 'ClF₃', pts: [[0, -70], [0, 70], [66, 0]], lp: [[-48, -36], [-48, 36]] },
    'AX2E3 (3 LP)': { edg: 'Trigonal bipyramidal', shape: 'Linear', angle: '180°', ex: 'XeF₂', pts: [[0, -72], [0, 72]], lp: [[64, 0], [-42, -38], [-42, 38]] },
    'AX4E2 (2 LP)': { edg: 'Octahedral', shape: 'Square planar', angle: '90°', ex: 'XeF₄', pts: [[56, 38], [-56, 38], [56, -38], [-56, -38]], lp: [[0, -72], [0, 72]] },
  };
  let key = 'AX3E (1 LP)';
  const out = el('div', { class: 'stack-sm' });
  const btns = el('div', { class: 'builder-controls' });

  function draw() {
    clear(out);
    const c = configs[key];
    const svg = svgEl('svg', { viewBox: '-120 -100 240 200', style: { width: '100%', maxHeight: '220px', background: 'var(--surface-2)', borderRadius: '10px' } });
    for (const [x, y] of c.pts) {
      svg.appendChild(svgEl('line', { x1: 0, y1: 0, x2: x, y2: y, stroke: 'var(--ink)', 'stroke-width': '3' }));
      svg.appendChild(svgEl('circle', { cx: x, cy: y, r: 14, fill: 'var(--accent)' }));
    }
    for (const [x, y] of (c.lp || [])) {
      svg.appendChild(svgEl('line', { x1: 0, y1: 0, x2: x, y2: y, stroke: 'var(--border-strong)', 'stroke-width': '2', 'stroke-dasharray': '4 3' }));
      svg.appendChild(svgEl('circle', { cx: x, cy: y, r: 12, fill: 'none', stroke: 'var(--sage)', 'stroke-width': '2.5', 'stroke-dasharray': '3 2' }));
    }
    svg.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 19, fill: 'var(--ink)' }));
    out.append(
      svg,
      el('div', { class: 'builder-controls' },
        el('span', { class: 'badge', text: `EDG: ${c.edg}` }),
        el('span', { class: 'badge badge-accent', text: `Shape: ${c.shape}` }),
        el('span', { class: 'badge badge-sage', text: `Angle: ${c.angle}` }),
        el('span', { class: 'badge', text: `Example: ${c.ex}` }),
      ),
    );
  }
  Object.keys(configs).forEach(k => {
    btns.appendChild(el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { key = k; draw(); } }, k));
  });
  host.append(el('h3', { text: 'VSEPR Lone-Pair & Bond-Angle Lab' }), btns, out);
  draw();
}

function mountCardTableLab(host, title, rows, caption) {
  const btns = el('div', { class: 'builder-controls' });
  const view = el('div', { class: 'card stack-sm', style: { background: 'var(--surface-2)' } });
  function show(r) {
    clear(view);
    view.appendChild(mathEl(r.name, 'strong'));
    for (const [k, v] of r.fields) {
      view.appendChild(el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        el('span', { class: 'badge', text: k }),
        mathEl(v),
      ));
    }
    if (r.trap) view.appendChild(el('div', { class: 'callout callout-trap' }, mathEl(`**Trap:** ${r.trap}`)));
  }
  rows.forEach(r => btns.appendChild(el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => show(r) }, r.btn)));
  host.append(el('h3', { text: title }), btns, view, el('p', { class: 'caption', text: caption }));
  show(rows[0]);
}

function mountUnit53DIsomerLab(host) {
  let mode = 'cis';
  const canvas = el('canvas', { width: 420, height: 280, style: { width: '100%', maxHeight: '280px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-2)', cursor: 'grab' } });
  const ctx = canvas.getContext('2d');
  const note = el('p', { class: 'caption' });
  let yaw = 0.6;
  let pitch = -0.35;
  let drag = null;

  const verts = [
    [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0],
  ];
  const palettes = {
    cis: { labels: ['Cl', 'N', 'Cl', 'N', 'N', 'N'], text: 'cis-[Co(en)₂Cl₂]⁺ — chiral pair (Δ/Λ enantiomers), NO mirror plane or inversion center.' },
    trans: { labels: ['Cl', 'Cl', 'N', 'N', 'N', 'N'], text: 'trans-[Co(en)₂Cl₂]⁺ — achiral! Inversion center & internal mirror planes make it superimposable.' },
    fac: { labels: ['Cl', 'N', 'Cl', 'N', 'Cl', 'N'], text: 'fac-[MA₃B₃] — three identical ligands occupy one triangular face (all angles 90°).' },
    mer: { labels: ['Cl', 'Cl', 'Cl', 'N', 'N', 'N'], text: 'mer-[MA₃B₃] — three identical ligands lie on a meridian (one pair is 180° trans).' },
  };

  function draw() {
    const p = palettes[mode];
    note.textContent = p.text;
    const cs = getComputedStyle(document.documentElement);
    const ink = cs.getPropertyValue('--ink').trim() || '#1A1A18';
    const border = cs.getPropertyValue('--border-strong').trim() || '#B5AFA0';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const proj = verts.map(([x, y, z], i) => {
      const x1 = x * Math.cos(yaw) - z * Math.sin(yaw);
      const z1 = x * Math.sin(yaw) + z * Math.cos(yaw);
      const y2 = y * Math.cos(pitch) - z1 * Math.sin(pitch);
      const z2 = y * Math.sin(pitch) + z1 * Math.cos(pitch);
      const d = 3.2 / (3.2 - z2);
      return { sx: 210 + x1 * 92 * d, sy: 140 - y2 * 92 * d, z: z2, d, lbl: p.labels[i] };
    });
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    for (const pt of proj) {
      ctx.beginPath(); ctx.moveTo(210, 140); ctx.lineTo(pt.sx, pt.sy); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(210, 140, 16, 0, Math.PI * 2); ctx.fillStyle = ink; ctx.fill();
    ctx.fillStyle = '#FAF9F5'; ctx.font = '700 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Co', 210, 140);
    proj.sort((a, b) => a.z - b.z).forEach(pt => {
      ctx.beginPath(); ctx.arc(pt.sx, pt.sy, 17 * pt.d, 0, Math.PI * 2);
      ctx.fillStyle = pt.lbl === 'Cl' ? '#2E6F40' : '#B14B29';
      ctx.fill();
      ctx.fillStyle = '#FAF9F5'; ctx.font = '700 12px system-ui'; ctx.fillText(pt.lbl, pt.sx, pt.sy);
    });
  }

  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    yaw += (e.clientX - drag.x) * 0.013;
    pitch = Math.max(-1.3, Math.min(1.3, pitch + (e.clientY - drag.y) * 0.013));
    drag = { x: e.clientX, y: e.clientY };
    draw();
  });
  canvas.addEventListener('pointerup', () => { drag = null; });

  const btns = el('div', { class: 'builder-controls' },
    ...Object.keys(palettes).map(k => el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { mode = k; draw(); } }, k)),
  );
  host.append(el('h3', { text: '3D Coordination Isomer Viewer (cis/trans, fac/mer)' }), btns, canvas, note);
  draw();
}

export function mountInteractiveFigure(container, moduleCodeOrLabType) {
  if (!container) return null;
  clear(container);
  const labType = resolveLabType(moduleCodeOrLabType);
  const stage = el('div', { class: 'card stack-sm' });
  container.appendChild(stage);

  switch (labType) {
    case 'cft': mountCftLab(stage); break;
    case 'mot': mountMotLab(stage); break;
    case 'aufbau': mountAufbauLab(stage); break;
    case 'nodes': return mountNodesLab(stage);
    case 'vsepr': mountVseprLab(stage); break;
    case 'u5_6_3d': mountUnit53DIsomerLab(stage); break;
    case 'u5_1':
      mountCardTableLab(stage, 'Oxidation Numbers & Mixed-Valence Oxides', [
        { btn: 'Fe₃O₄', name: 'Magnetite: $\\text{Fe}_3\\text{O}_4$', fields: [['Average ON', '+8/3'], ['Actual ions', 'Fe(+2) · Fe₂(+3) · O₄(−2)']], trap: 'Never write an integer +3 for all three iron atoms.' },
        { btn: 'Pb₃O₄', name: 'Red lead: $\\text{Pb}_3\\text{O}_4$', fields: [['Average ON', '+8/3'], ['Actual ions', '2 Pb(+2) + 1 Pb(+4)']], trap: 'Inert-pair effect strongly favors Pb(+2) over Pb(+3).' },
        { btn: 'KO₂', name: 'Potassium superoxide: $\\text{KO}_2$', fields: [['O oxidation state', '−1/2 per O'], ['Anion', '$\\text{O}_2^-$ (paramagnetic!)']], trap: 'O is NOT −2 here — Group 1 K is strictly +1.' },
      ], 'Assign Group 1 (+1), Group 2 (+2), and F (−1) before oxygen and transition metals.');
      break;
    case 'u5_2':
      mountCardTableLab(stage, 'Groups 1 & 2 Oxides & Hydrides', [
        { btn: 'Li + O₂', name: 'Lithium combustion', fields: [['Product', '$\\text{Li}_2\\text{O}$ (normal oxide, $\\text{O}^{2-}$)']], trap: 'Only Li gives mainly the normal oxide; Na → peroxide, K/Rb/Cs → superoxide.' },
        { btn: 'Na + O₂', name: 'Sodium combustion', fields: [['Product', '$\\text{Na}_2\\text{O}_2$ (peroxide, $\\text{O}_2^{2-}$)']], trap: 'Na₂O₂ + H₂O produces H₂O₂ (and O₂ if warm), not just NaOH.' },
        { btn: 'Be / Al diagonal', name: 'Amphoteric oxide', fields: [['Reaction', '$\\text{BeO} + 2\\text{OH}^- + \\text{H}_2\\text{O} \\to [\\text{Be(OH)}_4]^{2-}$']], trap: 'MgO is basic; BeO is amphoteric due to high charge density.' },
      ], 'Watch the diagonal relationship (Li~Mg, Be~Al) and increasing cation radius down Group 1.');
      break;
    case 'u5_3a':
      mountCardTableLab(stage, 'Groups 13 & 14: Amphoterism & Inert Pair', [
        { btn: 'Al(OH)₃', name: 'Amphoteric aluminum hydroxide', fields: [['In acid', '$\\text{Al}^{3+}(aq)$'], ['In excess OH⁻', '$[\\text{Al(OH)}_4]^-$']], trap: 'Al₂O₃ resists HCl when strongly ignited (passivated lattice).' },
        { btn: 'PbO₂ vs SnO₂', name: 'Inert-pair oxidizing strength', fields: [['Pb(+4) → Pb(+2)', 'Strongly oxidizing ($+\\text{HCl} \\to \\text{Cl}_2$)'], ['Sn(+4)', 'Relatively stable']], trap: 'Down Groups 13–15, the (n−2) oxidation state becomes favored (Tl⁺, Pb²⁺, Bi³⁺).' },
      ], '6s² electrons in Period 6 are poorly shielded by 4f¹⁴ and stabilized relativistically.');
      break;
    case 'u5_3b':
      mountCardTableLab(stage, 'Groups 15 & 16: Oxides & Thiosulfate', [
        { btn: 'S₂O₃²⁻ + H⁺', name: 'Acidification of thiosulfate', fields: [['Products', '$\\text{S}(s)\\downarrow + \\text{SO}_2(g) + \\text{H}_2\\text{O}$']], trap: 'Disproportionation — never just H₂S₂O₃!' },
        { btn: 'S₂O₃²⁻ + I₂', name: 'Iodometric titration', fields: [['Product', '$\\text{S}_4\\text{O}_6^{2-} + 2\\text{I}^-$']], trap: 'Stoichiometry is 2 S₂O₃²⁻ : 1 I₂ (tetrathionate forms, NOT sulfate!).' },
        { btn: 'Bi(+5)', name: 'NaBiO₃ oxidant', fields: [['Behavior', 'Oxidizes Mn²⁺ to MnO₄⁻ in acid']], trap: 'Bi(+5) is far more oxidizing than P(+5) or As(+5).' },
      ], 'Thiosulfate sulfur environments are inequivalent (+5 central, −1 terminal; average +2).');
      break;
    case 'u5_3c':
      mountCardTableLab(stage, 'Halogens, Oxoacids & Xenon Fluorides', [
        { btn: 'HClO → HClO₄', name: 'Oxoacid strength & stability', fields: [['Trend', '$\\text{HClO} < \\text{HClO}_2 < \\text{HClO}_3 < \\text{HClO}_4$']], trap: 'More terminal =O bonds stabilize the conjugate base via resonance.' },
        { btn: 'XeF₂ / XeF₄', name: 'Hypervalent geometries', fields: [['XeF₂', 'Linear (AX₂E₃)'], ['XeF₄', 'Square planar (AX₄E₂)'], ['XeF₆', 'Distorted octahedral']], trap: 'Always place lone pairs equatorially in trigonal bipyramidal XeF₂.' },
      ], 'Count total valence electrons carefully before assigning lone pairs.');
      break;
    case 'u5_4':
      mountCardTableLab(stage, 'Transition Metal Redox & Colors', [
        { btn: 'MnO₄⁻', name: 'Permanganate reduction by pH', fields: [['Acidic', '$\\text{Mn}^{2+}$ (pale pink/colorless)'], ['Neutral/weak base', '$\\text{MnO}_2(s)$ (brown)'], ['Strong base', '$\\text{MnO}_4^{2-}$ (green)']], trap: 'Do NOT assume Mn²⁺ in neutral or alkaline titrations!' },
        { btn: 'Cr₂O₇²⁻ ⇌ CrO₄²⁻', name: 'pH-dependent chromate switch', fields: [['Acid', 'Orange $\\text{Cr}_2\\text{O}_7^{2-}$'], ['Base', 'Yellow $\\text{CrO}_4^{2-}$']], trap: 'Not a redox reaction — Cr remains +6 in both ions.' },
      ], 'Mn/Cr/V colors arise largely from ligand-to-metal charge transfer (LMCT) in d⁰ species.');
      break;
    case 'u5_6_complex':
      mountCardTableLab(stage, 'Coordination Number, Denticity & Chelate Effect', [
        { btn: '[Ag(NH₃)₂]⁺', name: 'Tollens reagent complex', fields: [['CN', '2 (linear)'], ['Why AgCl dissolves', 'Shifts $K_{sp}$ equilibrium via $K_f$']], trap: 'AgBr dissolves slowly; AgI does NOT dissolve in dilute NH₃.' },
        { btn: '[Fe(en)₃]³⁺', name: 'Chelate effect', fields: [['Driving force', 'Entropy ($\\Delta S > 0$): 3 bidentate displace 6 H₂O']], trap: 'Enthalpy change is often small; particle count increase drives spontaneity.' },
      ], 'Always multiply number of ligands × denticity to compute coordination number.');
      break;
    case 'u5_7':
      mountCardTableLab(stage, 'Industrial Processes: Conditions & Traps', [
        { btn: 'Contact (H₂SO₄)', name: 'SO₃ absorption into oleum', fields: [['Catalyst', '$\\text{V}_2\\text{O}_5$, ~450 °C, 1–2 atm'], ['Step', '$\\text{SO}_3 + \\text{H}_2\\text{SO}_4 \\to \\text{H}_2\\text{S}_2\\text{O}_7$']], trap: 'Never absorb SO₃ directly in water — violent exothermic acid mist!' },
        { btn: 'Haber (NH₃)', name: 'Nitrogen fixation', fields: [['Conditions', 'Fe catalyst, 400–450 °C, 150–200 atm']], trap: 'A catalyst speeds up reaching equilibrium — it NEVER raises equilibrium yield.' },
        { btn: 'Solvay (Na₂CO₃)', name: 'Brine + NH₃ + CO₂', fields: [['Key precipitate', '$\\text{NaHCO}_3$ (low solubility in cold brine)'], ['Recycled', '$\\text{NH}_3$ via $\\text{Ca(OH)}_2$']], trap: 'Cannot make K₂CO₃ via Solvay because KHCO₃ is too soluble.' },
        { btn: 'Downs (Na)', name: 'Molten NaCl electrolysis', fields: [['Additive', '$\\text{CaCl}_2$ lowers m.p. ~801 °C → ~600 °C']], trap: 'Aqueous NaCl produces H₂, NOT metallic sodium.' },
      ], 'Balance kinetics (temperature/catalyst) against thermodynamics (ΔH, Δn_gas).');
      break;
    default:
      mountCftLab(stage);
  }
  return null;
}
