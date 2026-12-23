/* ==========================================================================
   IChO Trap-First Trainer — Phase 5 Motion Choreography & Feedback Engine
   Strictly honors document.documentElement.dataset.motion:
     - full: 150-300ms transforms/opacity, tilt, drift, counters, confetti
     - calm: short fades only, zero tilt/drift/shake/confetti
     - off:  instant state changes, zero JS animation loops
   ========================================================================== */

import { el, svgEl, isFinePointer, prefersReducedMotion } from './utils.js';
import { getPrefs } from './storage.js';

export function getMotionMode() {
  return document.documentElement?.dataset?.motion || (prefersReducedMotion() ? 'off' : 'full');
}

export function isFullMotion() { return getMotionMode() === 'full'; }
export function isCalmMotion() { return getMotionMode() === 'calm'; }
export function isOffMotion() { return getMotionMode() === 'off'; }

/** Trigger a one-shot CSS animation class in full motion mode. */
export function triggerAnim(node, className, fallbackMs = 420) {
  if (!node || !isFullMotion()) return;
  node.classList.remove(className);
  // Force reflow so rapid replays work reliably
  void node.offsetWidth;
  node.classList.add(className);
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    node.classList.remove(className);
  };
  node.addEventListener('animationend', cleanup, { once: true });
  setTimeout(cleanup, fallbackMs);
}

/** Sun/Moon toggle rotation. */
export function triggerThemeIconSpin(wrapEl) {
  if (!wrapEl || !isFullMotion()) return;
  wrapEl.classList.add('is-rotating');
  setTimeout(() => wrapEl.classList.remove('is-rotating'), 240);
}

/** Scroll-reveal observer for landing/section blocks. */
let revealObserver = null;
export function initScrollReveals(root = document) {
  const nodes = Array.from(root.querySelectorAll('.scroll-reveal'));
  if (!nodes.length) return;

  if (!isFullMotion() || typeof IntersectionObserver === 'undefined') {
    for (const n of nodes) n.classList.add('is-visible');
    return;
  }

  if (revealObserver) revealObserver.disconnect();
  revealObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      }
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -24px 0px' });

  for (const n of nodes) {
    if (n.getBoundingClientRect().top < window.innerHeight * 0.96) {
      n.classList.add('is-visible');
    } else {
      revealObserver.observe(n);
    }
  }
}

/** Subtle 3D tilt strictly on fine-pointer laptops in full motion mode. */
export function initTiltCards(root = document) {
  if (!isFullMotion() || !isFinePointer()) return () => {};
  const cards = Array.from(root.querySelectorAll('.tilt-card'));
  const cleanups = [];

  for (const card of cards) {
    const onMove = (e) => {
      if (!isFullMotion()) return;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      card.style.setProperty('--tilt-y', `${(px * 7).toFixed(2)}deg`);
      card.style.setProperty('--tilt-x', `${(-py * 7).toFixed(2)}deg`);
    };
    const onLeave = () => {
      card.style.setProperty('--tilt-x', '0deg');
      card.style.setProperty('--tilt-y', '0deg');
    };
    card.addEventListener('pointermove', onMove);
    card.addEventListener('pointerleave', onLeave);
    cleanups.push(() => {
      card.removeEventListener('pointermove', onMove);
      card.removeEventListener('pointerleave', onLeave);
      onLeave();
    });
  }
  return () => cleanups.forEach(fn => fn());
}

/** Smooth count-up for numeric stats in full mode; instant otherwise. */
export function animateCountUp(node, target, { duration = 480, prefix = '', suffix = '' } = {}) {
  if (!node) return;
  const end = Number(target) || 0;
  if (!isFullMotion() || duration <= 0 || end === 0) {
    node.textContent = `${prefix}${end}${suffix}`;
    return;
  }
  const startTime = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = `${prefix}${Math.round(end * eased)}${suffix}`;
    if (t < 1 && isFullMotion()) requestAnimationFrame(frame);
    else node.textContent = `${prefix}${end}${suffix}`;
  }
  requestAnimationFrame(frame);
}

/** Animated background orbital shells, electron nodes & subtle cursor parallax (decorative, aria-hidden). */
export function mountBackgroundOrbitals() {
  if (document.getElementById('bg-orbitals')) return;
  const wrap = el('div', { id: 'bg-orbitals', class: 'bg-orbitals', 'aria-hidden': 'true' },
    el('div', { class: 'bg-orbital-glow g1' }),
    el('div', { class: 'bg-orbital-glow g2' }),
    el('div', { class: 'bg-orbital-shape s1', style: { width: '480px', height: '480px', top: '-120px', right: '-80px' } },
      el('div', { class: 'bg-orbital-ring-tilt' }),
      el('span', { class: 'bg-electron' }),
    ),
    el('div', { class: 'bg-orbital-shape s2', style: { width: '400px', height: '400px', bottom: '-120px', left: '-100px' } },
      el('span', { class: 'bg-electron sage' }),
    ),
    el('div', { class: 'bg-orbital-shape s3', style: { width: '240px', height: '240px', top: '38%', right: '6%' } },
      el('span', { class: 'bg-electron' }),
    ),
    el('div', { class: 'bg-orbital-shape s4', style: { width: '170px', height: '170px', top: '22%', left: '5%' } },
      el('span', { class: 'bg-electron sage' }),
    ),
  );
  document.body.prepend(wrap);

  if (isFinePointer()) {
    window.addEventListener('pointermove', (e) => {
      if (!isFullMotion()) return;
      const dx = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * -18;
      const dy = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * -14;
      wrap.style.setProperty('--bg-px', `${dx.toFixed(1)}px`);
      wrap.style.setProperty('--bg-py', `${dy.toFixed(1)}px`);
    }, { passive: true });
  }
}

/** Gentle search-clear dissolve in full mode, instant otherwise. */
export function dissolveClear(node, onDone) {
  if (!node || !isFullMotion()) {
    if (onDone) onDone();
    return;
  }
  node.classList.add('search-dissolve');
  setTimeout(() => {
    node.classList.remove('search-dissolve');
    if (onDone) onDone();
  }, 150);
}

/** Animated checkmark SVG stroke draw. */
export function createCheckDrawSvg(size = 20) {
  return svgEl('svg', {
    class: 'check-draw',
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    'aria-hidden': 'true',
  }, svgEl('path', {
    d: 'M4.5 12.5L9.5 17.5L19.5 6.5',
    stroke: 'currentColor',
    'stroke-width': '2.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  }));
}

/** Loading skeleton placeholders (uses CSS shimmer in full mode). */
export function createSkeleton(variant = 'card', count = 1) {
  const wrap = el('div', { class: 'stack', 'aria-busy': 'true', 'aria-label': 'Loading content' });
  for (let i = 0; i < count; i += 1) {
    if (variant === 'lesson') {
      wrap.appendChild(el('div', { class: 'card stack' },
        el('div', { class: 'skeleton skeleton-title' }),
        el('div', { class: 'skeleton skeleton-line' }),
        el('div', { class: 'skeleton skeleton-line', style: { width: '84%' } }),
        el('div', { class: 'skeleton skeleton-block' }),
      ));
    } else {
      wrap.appendChild(el('div', { class: 'card stack-sm' },
        el('div', { class: 'skeleton skeleton-title', style: { width: '48%' } }),
        el('div', { class: 'skeleton skeleton-line' }),
        el('div', { class: 'skeleton skeleton-line', style: { width: '76%' } }),
      ));
    }
  }
  return wrap;
}

/** Lightweight confetti burst on daily goal / milestone (skipped in calm/off). */
export function burstConfetti({ originX = window.innerWidth * 0.5, originY = window.innerHeight * 0.35, count = 42 } = {}) {
  if (!isFullMotion() || !getPrefs().confetti || typeof document === 'undefined') return;
  const canvas = el('canvas', { class: 'confetti-layer', 'aria-hidden': 'true' });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const palette = ['#C96442', '#2E6F40', '#D49A3A', '#2456A6', '#FAF9F5', '#E07D5A'];
  const particles = Array.from({ length: count }, (_, idx) => {
    const angle = (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.5;
    const speed = 3 + Math.random() * 5.2;
    return {
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 3.2,
      size: 4 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.22,
      color: palette[idx % palette.length],
      life: 1,
    };
  });

  const start = performance.now();
  const maxMs = 1250;

  function step(now) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, w, h);
    let alive = false;
    for (const p of particles) {
      p.vy += 0.16;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      p.life = Math.max(0, 1 - elapsed / maxMs);
      if (p.life > 0.02) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      }
    }
    if (alive && isFullMotion()) {
      requestAnimationFrame(step);
    } else {
      canvas.remove();
    }
  }
  requestAnimationFrame(step);
}
