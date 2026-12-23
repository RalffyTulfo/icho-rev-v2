/* ==========================================================================
   IChO Trap-First Trainer — Interactive Lab Sandbox View
   All deduplicated Units 01–05 labs, plus standalone 3D Hydrogenic Orbital
   Explorer and Orbital Box Rack sandbox.
   ========================================================================== */

import { el, clear, icon } from '../utils.js';
import { getLabs } from '../data.js';
import { mountInteractiveFigure, mountOrbitalBoxRack } from '../labs.js';
import { mountOrbital3D, ORBITAL_PRESETS } from '../orbital3d.js';
import { navigate } from '../router.js';
import { playTick } from '../sound.js';

export function renderLabs(root, initialLabType = null) {
  clear(root);

  const labs = getLabs();
  let activeKey = initialLabType || 'orbital3d';
  let activeCtrl = null;

  const page = el('div', { class: 'container stack', style: { gap: '20px', paddingBottom: '44px' } });

  page.appendChild(el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '12px' } },
    el('div', {},
      el('h1', { style: { fontSize: 'var(--fs-xl)', fontWeight: '800', margin: '0', letterSpacing: '-0.02em' } }, 'Lab Sandbox'),
      el('p', { class: 'muted', style: { margin: '4px 0 0', fontSize: 'var(--fs-sm)' } }, 'Explore 3D orbitals, crystal field splitting, MO diagrams, VSEPR geometries, and Units 01–05 models.')
    )
  ));

  const pillRow = el('div', { class: 'lab-pill-row', role: 'tablist', 'aria-label': 'Virtual lab selector' });
  const stageHost = el('div', { class: 'stack', style: { gap: '16px' } });

  const catalog = [
    { labType: 'orbital3d', label: '3D Orbitals (Interactive)', subunitCodes: ['1.1.1'] },
    { labType: 'boxrack', label: 'Orbital Box Rack', subunitCodes: ['4.1.2'] },
    ...labs,
  ];

  function mountSelected() {
    if (activeCtrl && typeof activeCtrl.destroy === 'function') {
      activeCtrl.destroy();
      activeCtrl = null;
    }
    clear(stageHost);

    // Update pill active states
    for (const b of pillRow.querySelectorAll('button')) {
      const on = b.dataset.lab === activeKey;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    }

    const meta = catalog.find(x => x.labType === activeKey);
    if (!meta) {
      stageHost.appendChild(el('div', { class: 'card stack-sm', style: { padding: '24px' } },
        el('h2', { style: { fontSize: 'var(--fs-lg)', fontWeight: '700', margin: '0' } }, 'Lab not found'),
        el('p', { class: 'muted', style: { margin: '0', fontSize: 'var(--fs-sm)' } }, `No interactive lab matches "${activeKey}". Choose one of the tabs above to explore.`)
      ));
      return;
    }

    if (activeKey === 'orbital3d') {
      const wrap = el('div', { class: 'card stack-sm', style: { padding: '20px' } });
      const stage = el('div', { class: 'hero-orbital-stage', style: { height: '380px' } });
      const caption = el('p', { class: 'muted', style: { margin: '6px 0 0', fontSize: 'var(--fs-sm)' } }, 'Drag to rotate; toggle cutaway to inspect radial nodes.');
      const orbBar = el('div', { class: 'orbital-picker-row' });
      const btns = [];
      let ctrl = null;
      for (const p of ORBITAL_PRESETS) {
        const b = el('button', {
          type: 'button',
          class: `lab-pill${p.key === '3dz2' ? ' is-active' : ''}`,
          onClick: () => {
            playTick();
            for (const x of btns) x.classList.remove('is-active');
            b.classList.add('is-active');
            ctrl?.setOrbital?.(p.key);
            caption.textContent = `${p.label} — n=${p.n}, l=${p.l}, m=${p.m} · Radial nodes: ${p.radialNodes}, Angular nodes: ${p.angularNodes}. ${p.note || ''}`;
          },
        }, p.label);
        btns.push(b);
        orbBar.appendChild(b);
      }
      const cutBtn = el('button', {
        type: 'button',
        class: 'btn btn-ghost btn-sm',
        'aria-pressed': 'false',
        onClick: () => {
          const next = Boolean(ctrl?.toggleCutaway?.());
          cutBtn.setAttribute('aria-pressed', String(next));
          cutBtn.textContent = next ? 'Show full cloud' : 'Toggle cutaway';
        },
      }, 'Toggle cutaway');

      wrap.appendChild(el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
        el('h2', { style: { fontSize: 'var(--fs-lg)', fontWeight: '700', margin: '0' } }, '3D Hydrogenic Orbital Visualizer'),
        cutBtn
      ));
      wrap.appendChild(stage);
      wrap.appendChild(orbBar);
      wrap.appendChild(caption);
      stageHost.appendChild(wrap);
      ctrl = mountOrbital3D(stage, { initialOrbital: '3dz2', pointCount: 1650 });
      activeCtrl = ctrl;
      return;
    }

    if (activeKey === 'boxrack') {
      const wrap = el('div', { class: 'card stack-sm', style: { padding: '20px' } });
      const rackHost = el('div', {});
      let mode = 'aufbau';
      const switchMode = (m) => {
        mode = m;
        mountOrbitalBoxRack(rackHost, { mode, config: { geometry: 'octahedral', fieldStrength: 'strong' } });
        for (const b of mRow.querySelectorAll('button')) b.classList.toggle('is-active', b.dataset.m === mode);
      };
      const mRow = el('div', { class: 'lab-pill-row' },
        el('button', { type: 'button', class: 'lab-pill is-active', 'data-m': 'aufbau', onClick: () => switchMode('aufbau') }, 'Aufbau'),
        el('button', { type: 'button', class: 'lab-pill', 'data-m': 'cft', onClick: () => switchMode('cft') }, 'Crystal Field (Octahedral)'),
        el('button', { type: 'button', class: 'lab-pill', 'data-m': 'mot', onClick: () => switchMode('mot') }, 'MO Levels')
      );
      wrap.appendChild(el('h2', { style: { fontSize: 'var(--fs-lg)', fontWeight: '700', margin: '0' } }, 'Interactive Orbital Box Rack'));
      wrap.appendChild(mRow);
      wrap.appendChild(rackHost);
      stageHost.appendChild(wrap);
      switchMode('aufbau');
      return;
    }

    // Legacy mounted virtual lab for Units 01–05
    const labWrap = el('div', { class: 'stack-sm' });
    const linkRow = el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
      el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        el('span', { class: 'badge badge-accent' }, meta.label),
        ...(meta.subunitCodes || []).map(sc => el('span', { class: 'badge badge-code' }, sc))
      ),
      meta.subunitCodes?.[0] ? el('button', {
        type: 'button',
        class: 'btn btn-ghost btn-sm',
        onClick: () => navigate('lessons', meta.subunitCodes[0]),
      }, icon('book', { size: 15 }), el('span', {}, `Go to Lesson ${meta.subunitCodes[0]}`)) : null
    );
    const mountTarget = el('div', {});
    labWrap.appendChild(linkRow);
    labWrap.appendChild(mountTarget);
    stageHost.appendChild(labWrap);
    activeCtrl = mountInteractiveFigure(mountTarget, activeKey);
  }

  for (const item of catalog) {
    pillRow.appendChild(el('button', {
      type: 'button',
      role: 'tab',
      class: `lab-pill${item.labType === activeKey ? ' is-active' : ''}`,
      'data-lab': item.labType,
      'aria-selected': String(item.labType === activeKey),
      onClick: () => {
        playTick();
        activeKey = item.labType;
        navigate('labs', activeKey, null, { replace: true });
        mountSelected();
      },
    }, item.label));
  }

  page.appendChild(pillRow);
  page.appendChild(stageHost);
  root.appendChild(page);

  mountSelected();

  return () => {
    if (activeCtrl && typeof activeCtrl.destroy === 'function') activeCtrl.destroy();
  };
}
