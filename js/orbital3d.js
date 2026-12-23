/* ==========================================================================
   IChO Trap-First Trainer — Interactive 3D Hydrogenic Orbital Renderer
   - Zero dependencies; pure HTML5 Canvas + authentic R_nl(r) * Y_lm(theta, phi)
   - Pointer drag rotation, inertia, optional cross-section cutaway (shows radial nodes!)
   - Pauses automatically when offscreen, tab hidden, or motion is calm/off
   - Theme- & accent-aware phase colors via CSS custom properties
   ========================================================================== */

export const ORBITAL_PRESETS = [
  { key: '1s', label: '1s', n: 1, l: 0, m: 0, radialNodes: 0, angularNodes: 0, rMax: 6.5, note: 'Spherical cloud, no nodes.' },
  { key: '2s', label: '2s', n: 2, l: 0, m: 0, radialNodes: 1, angularNodes: 0, rMax: 12.5, note: '1 spherical radial node at r = 2 a₀.' },
  { key: '2pz', label: '2p_z', n: 2, l: 1, m: 0, radialNodes: 0, angularNodes: 1, rMax: 11.5, note: '1 nodal plane (xy-plane), opposite phases.' },
  { key: '3pz', label: '3p_z', n: 3, l: 1, m: 0, radialNodes: 1, angularNodes: 1, rMax: 21.0, note: '1 radial node + 1 angular nodal plane.' },
  { key: '3dz2', label: '3d_z²', n: 3, l: 2, m: 0, radialNodes: 0, angularNodes: 2, rMax: 19.5, note: '2 nodal cones at θ = 54.7° and 125.3°.' },
  { key: '3dx2y2', label: '3d_x²−y²', n: 3, l: 2, m: 2, radialNodes: 0, angularNodes: 2, rMax: 19.5, note: 'Cloverleaf along x and y axes.' },
  { key: '3dxy', label: '3d_xy', n: 3, l: 2, m: -2, radialNodes: 0, angularNodes: 2, rMax: 19.5, note: 'Cloverleaf between x and y axes.' },
  { key: '4fz3', label: '4f_z³', n: 4, l: 3, m: 0, radialNodes: 0, angularNodes: 3, rMax: 29.0, note: '3 angular nodes: xy-plane + 2 cones.' },
];

const presetMap = new Map(ORBITAL_PRESETS.map(p => [p.key, p]));

/* Authentic unnormalized hydrogenic radial functions R_nl(r) (in a0 units). */
function radialWavefunction(n, l, r) {
  if (n === 1 && l === 0) return Math.exp(-r);
  if (n === 2 && l === 0) return (2 - r) * Math.exp(-r / 2);
  if (n === 2 && l === 1) return r * Math.exp(-r / 2);
  if (n === 3 && l === 0) return (27 - 18 * r + 2 * r * r) * Math.exp(-r / 3);
  if (n === 3 && l === 1) return (6 - r) * r * Math.exp(-r / 3);
  if (n === 3 && l === 2) return r * r * Math.exp(-r / 3);
  if (n === 4 && l === 3) return r * r * r * Math.exp(-r / 4);
  return Math.exp(-r / n);
}

/* Authentic real angular wavefunctions Y_lm(theta, phi). */
function angularWavefunction(key, ct, st, phi) {
  switch (key) {
    case '1s':
    case '2s':
      return 1;
    case '2pz':
    case '3pz':
      return ct;
    case '3dz2':
      return 0.5 * (3 * ct * ct - 1);
    case '3dx2y2':
      return st * st * Math.cos(2 * phi);
    case '3dxy':
      return st * st * Math.sin(2 * phi);
    case '4fz3':
      return 0.5 * (5 * ct * ct * ct - 3 * ct);
    default:
      return 1;
  }
}

/* Deterministic LCG so clouds look crisp & consistent across switches. */
function makeRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const cloudCache = new Map();

function sampleOrbitalCloud(key, targetCount = 1500) {
  if (cloudCache.has(key)) return cloudCache.get(key);
  const meta = presetMap.get(key) || ORBITAL_PRESETS[4];
  const rand = makeRng(meta.n * 1000 + meta.l * 100 + Math.abs(meta.m) * 17 + key.length);

  // Estimate peak probability density r^2 |psi|^2 via quick sweep
  let maxP = 1e-9;
  for (let i = 0; i < 4000; i += 1) {
    const r = rand() * meta.rMax;
    const ct = rand() * 2 - 1;
    const st = Math.sqrt(Math.max(0, 1 - ct * ct));
    const phi = rand() * Math.PI * 2;
    const psi = radialWavefunction(meta.n, meta.l, r) * angularWavefunction(key, ct, st, phi);
    const prob = r * r * psi * psi;
    if (prob > maxP) maxP = prob;
  }

  const pts = [];
  let guard = 0;
  const maxTries = targetCount * 90;
  while (pts.length < targetCount && guard < maxTries) {
    guard += 1;
    const r = rand() * meta.rMax;
    const ct = rand() * 2 - 1;
    const st = Math.sqrt(Math.max(0, 1 - ct * ct));
    const phi = rand() * Math.PI * 2;
    const psi = radialWavefunction(meta.n, meta.l, r) * angularWavefunction(key, ct, st, phi);
    const prob = r * r * psi * psi;
    // Slight gamma lift (pow 0.78) improves visibility of outer radial shells (2s, 3pz)
    if (rand() < Math.pow(prob / maxP, 0.78)) {
      const invR = 1 / meta.rMax;
      pts.push({
        x: r * st * Math.cos(phi) * invR,
        y: r * ct * invR,          // align z-axis vertically for classic textbook orientation
        z: r * st * Math.sin(phi) * invR,
        sign: psi >= 0 ? 1 : -1,
        amp: Math.min(1, Math.sqrt(prob / maxP) + 0.15),
      });
    }
  }

  cloudCache.set(key, pts);
  return pts;
}

function readThemeColors() {
  const cs = getComputedStyle(document.documentElement);
  return {
    pos: cs.getPropertyValue('--accent').trim() || '#B14B29',
    neg: cs.getPropertyValue('--info').trim() || '#2E6799',
    axis: cs.getPropertyValue('--border-strong').trim() || '#B5AFA0',
    label: cs.getPropertyValue('--ink-soft').trim() || '#65625A',
    nucleus: cs.getPropertyValue('--ink').trim() || '#1A1A18',
  };
}

/**
 * Mount an interactive 3D orbital canvas inside `containerEl`.
 * Returns control handle { setOrbital, resetView, setCrossSection, toggleCutaway, destroy, getMetadata }.
 */
export function mountOrbital3D(containerEl, {
  initialOrbital = null,
  orbital = null,
  initialCrossSection = false,
  cutaway = false,
  pointCount = 1450,
  onChange = null,
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  containerEl.textContent = '';
  containerEl.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  const startOrbital = initialOrbital ?? orbital ?? '3dz2';
  let orbitalKey = presetMap.has(startOrbital) ? startOrbital : '3dz2';
  let crossSection = Boolean(initialCrossSection || cutaway);
  let points = sampleOrbitalCloud(orbitalKey, pointCount);
  let colors = readThemeColors();

  let yaw = 0.55;
  let pitch = -0.35;
  let velYaw = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let width = 320;
  let height = 320;
  let visible = true;
  let destroyed = false;
  let rafId = null;

  function updateAria() {
    const m = presetMap.get(orbitalKey);
    canvas.setAttribute('aria-label', `Interactive 3D ${m.label} hydrogenic orbital cloud. Drag to rotate. ${m.note}`);
  }
  updateAria();

  function motionMode() {
    return document.documentElement?.dataset?.motion || 'full';
  }

  function resize() {
    const rect = containerEl.getBoundingClientRect();
    const w = Math.max(180, Math.round(rect.width || 320));
    const h = Math.max(180, Math.round(rect.height || 320));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = w;
    height = h;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  }

  function project(x, y, z, cy, sy, cp, sp, scale, cx, cyCenter) {
    // Rotate around Y (yaw)
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    // Rotate around X (pitch)
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    const depth = 2.6 / (2.6 - z2);
    return { sx: cx + x1 * scale * depth, sy: cyCenter - y2 * scale * depth, z: z2, depth };
  }

  function render() {
    if (destroyed) return;
    ctx.clearRect(0, 0, width, height);
    const cx = width * 0.5;
    const cyCenter = height * 0.52;
    const scale = Math.min(width, height) * 0.44;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);

    // Subtle 3D coordinate axes
    const axes = [
      { to: [0.95, 0, 0], label: 'x' },
      { to: [0, 0.95, 0], label: 'z' },
      { to: [0, 0, 0.95], label: 'y' },
    ];
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors.axis;
    ctx.fillStyle = colors.label;
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ax of axes) {
      const p0 = project(-ax.to[0] * 0.85, -ax.to[1] * 0.85, -ax.to[2] * 0.85, cy, sy, cp, sp, scale, cx, cyCenter);
      const p1 = project(ax.to[0], ax.to[1], ax.to[2], cy, sy, cp, sp, scale, cx, cyCenter);
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
      ctx.globalAlpha = 0.8;
      ctx.fillText(ax.label, p1.sx + (p1.sx - cx) * 0.08, p1.sy + (p1.sy - cyCenter) * 0.08);
    }

    // Project & depth-sort orbital dots
    const projected = [];
    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i];
      if (crossSection && pt.z > 0.02) continue;
      const pr = project(pt.x, pt.y, pt.z, cy, sy, cp, sp, scale, cx, cyCenter);
      projected.push({ ...pr, sign: pt.sign, amp: pt.amp });
    }
    projected.sort((a, b) => a.z - b.z);

    for (let i = 0; i < projected.length; i += 1) {
      const p = projected[i];
      const radius = Math.max(1.15, (1.6 + p.amp * 1.4) * p.depth * (width / 340));
      const depthAlpha = Math.max(0.18, Math.min(0.88, (p.z + 1.15) * 0.42 * p.amp + 0.16));
      ctx.globalAlpha = depthAlpha;
      ctx.fillStyle = p.sign > 0 ? colors.pos : colors.neg;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nucleus marker
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = colors.nucleus;
    ctx.beginPath();
    ctx.arc(cx, cyCenter, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function tick() {
    if (destroyed) return;
    rafId = null;
    const mode = motionMode();
    if (!visible || document.hidden || mode !== 'full') return;

    if (!dragging) {
      if (Math.abs(velYaw) > 0.0005) {
        yaw += velYaw;
        velYaw *= 0.93;
      } else {
        yaw += 0.0045;
      }
      render();
    }
    rafId = requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (destroyed || rafId !== null) return;
    if (visible && !document.hidden && motionMode() === 'full') {
      rafId = requestAnimationFrame(tick);
    }
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // Pointer drag interactions (mouse + touch)
  const onDown = (e) => {
    dragging = true;
    velYaw = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw += dx * 0.011;
    pitch = Math.max(-1.35, Math.min(1.35, pitch + dy * 0.011));
    velYaw = dx * 0.003;
    render();
  };
  const onUp = () => {
    dragging = false;
    ensureLoop();
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  // Observers: resize, intersection, theme/motion attribute mutation, tab visibility
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(resize);
    ro.observe(containerEl);
  } else {
    window.addEventListener('resize', resize);
  }

  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((entries) => {
      visible = Boolean(entries[0]?.isIntersecting);
      if (visible) { render(); ensureLoop(); }
      else stopLoop();
    }, { threshold: 0.05 });
    io.observe(containerEl);
  }

  const mo = new MutationObserver(() => {
    colors = readThemeColors();
    render();
    if (motionMode() === 'full') ensureLoop();
    else stopLoop();
  });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'data-motion'] });

  const onVis = () => {
    if (document.hidden) stopLoop();
    else { render(); ensureLoop(); }
  };
  document.addEventListener('visibilitychange', onVis);

  resize();
  ensureLoop();

  return {
    setOrbital(key) {
      if (!presetMap.has(key)) return;
      orbitalKey = key;
      points = sampleOrbitalCloud(orbitalKey, pointCount);
      updateAria();
      render();
      if (onChange) onChange(presetMap.get(orbitalKey));
    },
    setCrossSection(enabled) {
      crossSection = Boolean(enabled);
      render();
      return crossSection;
    },
    toggleCutaway() {
      crossSection = !crossSection;
      render();
      return crossSection;
    },
    resetView() {
      yaw = 0.55;
      pitch = -0.35;
      velYaw = 0;
      render();
    },
    getMetadata() {
      return presetMap.get(orbitalKey);
    },
    destroy() {
      destroyed = true;
      stopLoop();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      ro?.disconnect();
      if (!ro) window.removeEventListener('resize', resize);
      io?.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}
