/* ==========================================================================
   IChO Trap-First Trainer — Hash-Based SPA Router
   Routes: #/, #/lessons/:code, #/trainer/:cardId, #/deck, #/labs/:labType
   Works cleanly offline, on GitHub Pages subpaths, and over file://
   ========================================================================== */

import { patchSession } from './storage.js';
import { prefersReducedMotion } from './utils.js';
import { prefersReducedMotion } from './utils.js';

export const VALID_ROUTES = new Set(['landing', 'lessons', 'trainer', 'deck', 'labs']);

let current = { route: 'landing', param: null, query: {}, raw: '#/' };
let onRouteChange = null;
let started = false;

export function parseHash(hashStr = window.location.hash) {
  const raw = String(hashStr || '#/');
  const clean = raw.replace(/^#\/?/, '');
  const [pathPart, qsPart = ''] = clean.split('?');
  const segs = pathPart.split('/').filter(Boolean).map(s => {
    try { return decodeURIComponent(s); } catch (_) { return s; }
  });

  let route = segs[0] ? segs[0].toLowerCase() : 'landing';
  if (!VALID_ROUTES.has(route)) route = 'landing';
  const param = segs[1] || null;

  const query = {};
  if (qsPart) {
    const sp = new URLSearchParams(qsPart);
    for (const [k, v] of sp.entries()) query[k] = v;
  }
  return { route, param, query, raw: `#/${pathPart}${qsPart ? `?${qsPart}` : ''}` };
}

export function buildHash(route, param = null, query = null) {
  const r = VALID_ROUTES.has(route) ? route : 'landing';
  let path = r === 'landing' ? '#/' : `#/${r}`;
  if (r !== 'landing' && param) path += `/${encodeURIComponent(String(param))}`;
  if (query && typeof query === 'object') {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== null && v !== undefined && v !== '' && v !== 'all') sp.set(k, String(v));
    }
    const qs = sp.toString();
    if (qs) path += `?${qs}`;
  }
  return path;
}

export function navigate(route, param = null, query = null, { replace = false } = {}) {
  const target = buildHash(route, param, query);
  if (replace) {
    window.history.replaceState(null, '', target);
    handleChange(false);
  } else if (window.location.hash !== target) {
    window.location.hash = target;
  } else {
    handleChange(true);
  }
}

export function getCurrentRoute() {
  return { ...current, query: { ...current.query } };
}

export function syncNavAria(route) {
  const activeKey = route === 'landing' ? 'landing' : route;
  const links = document.querySelectorAll('[data-nav-route]');
  for (const link of links) {
    const key = link.dataset.navRoute;
    if (key === activeKey) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function handleChange(scrollTop = true) {
  const prev = current;
  current = parseHash(window.location.hash);
  syncNavAria(current.route);

  patchSession({ lastRoute: current.route, lastParam: current.param });

  if (scrollTop && (prev.route !== current.route || prev.param !== current.param)) {
    const motion = document.documentElement.dataset.motion || (prefersReducedMotion() ? 'off' : 'full');
    window.scrollTo({ top: 0, behavior: motion === 'off' ? 'auto' : 'smooth' });
  }

  if (typeof onRouteChange === 'function') {
    onRouteChange(getCurrentRoute(), prev);
  }
}

export function startRouter(callback) {
  onRouteChange = callback;
  if (!started) {
    started = true;
    window.addEventListener('hashchange', () => handleChange(true));
  }
  if (!window.location.hash) {
    window.history.replaceState(null, '', '#/');
  }
  handleChange(false);
}
