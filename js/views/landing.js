/* ==========================================================================
   IChO Trap-First Trainer — Landing View (Phase 3 & 5)
   Short headline, live draggable 3D orbital, quick warm-up trap loop demo,
   returning-student per-unit progress, and "Skip this next time".
   ========================================================================== */

import { el, clear, icon, createCheckbox } from '../utils.js';
import { renderMathText } from '../math.js';
import { getUnits, getStats, getNextRecommendedCard, getSubunits } from '../data.js';
import { getProgressMap, getBookmarkSet, getDueCardIds, getPrefs, updatePrefs, getStreak } from '../storage.js';
import { navigate } from '../router.js';
import { mountOrbital3D, ORBITAL_PRESETS } from '../orbital3d.js';
import { initScrollReveals, initTiltCards, animateCountUp, isFullMotion, triggerAnim } from '../motion.js';
import { playCorrect, playWrong, playTick } from '../sound.js';

const WARMUP_KEY = 'icho_v2_landing_headline_seen';

const MINI_LOOPS = [
  {
    id: 'loop-attempt',
    step: '01 · Attempt',
    title: 'Spot the hidden trap',
    body: 'Every question puts the most tempting exam misconception in front of you first.',
    prompt: 'Ground-state nitrogen ($2p^3$): how many unpaired electrons?',
    choices: [
      { id: '1', label: '1 unpaired (paired first)', ok: false, note: 'Trap! Pairing two $2p$ electrons early adds pairing repulsion ($P$). Hund’s rule keeps all three parallel first.' },
      { id: '3', label: '3 unpaired (all parallel)', ok: true, note: 'Caught the trap! One electron per $2p$ box with parallel spins maximizes exchange energy.' },
    ],
  },
  {
    id: 'loop-check',
    step: '02 · Check',
    title: 'Feedback targets the mistake',
    body: 'Piece-level checking highlights exactly what broke without spoiling the whole key.',
    prompt: 'Removing an electron from $\\text{O}_2$ to form $\\text{O}_2^+$ makes the $\\text{O–O}$ bond:',
    choices: [
      { id: 'weaker', label: 'Weaker and longer', ok: false, note: 'Trap! That assumes every electron is bonding. The removed electron comes from an antibonding $\\pi^*_{2p}$ MO.' },
      { id: 'stronger', label: 'Stronger and shorter', ok: true, note: 'Right! Bond order climbs from $2.0$ to $2.5$ ($121\\text{ pm} \\to 112\\text{ pm}$).' },
    ],
  },
  {
    id: 'loop-retry',
    step: '03 · Understand & retry',
    title: 'Lock it in with spaced review',
    body: 'Missed cards return to Box 1 immediately; first-try solves step through 1, 3, 7, and 21 days.',
    prompt: 'In the Contact process, $\\text{SO}_3$ is absorbed into:',
    choices: [
      { id: 'h2o', label: 'Liquid water directly', ok: false, note: 'Trap! Direct $\\text{SO}_3 + \\text{H}_2\\text{O}$ releases intense heat and creates a fine corrosive mist that will not settle.' },
      { id: 'h2so4', label: 'Conc. $\\text{H}_2\\text{SO}_4$ (oleum)', ok: true, note: 'Exact! Oleum ($\\text{H}_2\\text{S}_2\\text{O}_7$) is diluted safely with water afterward.' },
    ],
  },
];

export function renderLanding(root) {
  clear(root);

  const progressMap = getProgressMap();
  const bookmarkSet = getBookmarkSet();
  const dueIds = getDueCardIds();
  const dueSet = new Set(dueIds);
  const stats = getStats(progressMap, bookmarkSet, dueSet);
  const units = getUnits();
  const streak = getStreak();
  const prefs = getPrefs();
  const isReturning = stats.overall.totalAttempts > 0 || stats.overall.mastered > 0 || stats.overall.review > 0 || stats.overall.trapped > 0;
  const nextCard = getNextRecommendedCard(progressMap, dueSet);

  let headlineSeen = false;
  try {
    headlineSeen = sessionStorage.getItem(WARMUP_KEY) === '1';
    sessionStorage.setItem(WARMUP_KEY, '1');
  } catch (_) {}

  const lineClass = (!headlineSeen && isFullMotion()) ? 'reveal-line' : '';

  const page = el('div', { class: 'container stack', style: { gap: '48px', paddingBottom: '40px' } });

  // --- HERO ---
  const hero = el('section', { class: 'landing-hero', 'aria-labelledby': 'hero-heading' });

  const left = el('div', { class: 'stack-sm' });
  left.appendChild(el('span', { class: 'hero-eyebrow' },
    icon('shield', { size: 15 }),
    el('span', {}, `IChO Units 01–05 · ${stats.overall.total} Trap-First Cards`)
  ));

  const h1 = el('h1', { id: 'hero-heading', style: { fontSize: 'var(--fs-2xl)', lineHeight: '1.08', letterSpacing: '-0.025em', fontWeight: '800', margin: '8px 0 0' } },
    el('span', { class: lineClass, style: { display: 'block' } }, 'Catch the trap'),
    el('span', { class: lineClass, style: { display: 'block', animationDelay: '90ms', color: 'var(--accent-text)' } }, 'before the exam does.')
  );
  left.appendChild(h1);

  left.appendChild(el('p', { class: 'hero-lead' },
    'Quiet, hands-on olympiad chemistry practice built around the mistakes that actually cost marks. Attempt each problem, hit or dodge the misconception, inspect the real reason, and review it on schedule.'
  ));

  const ctaRow = el('div', { class: 'hero-actions' });
  const primaryLabel = (isReturning && nextCard)
    ? `Continue: ${nextCard.moduleCode} · ${nextCard.cleanTitle.slice(0, 34)}${nextCard.cleanTitle.length > 34 ? '…' : ''}`
    : 'Start Unit 01';
  const primaryBtn = el('button', {
    type: 'button',
    class: 'btn btn-primary btn-pill',
    onClick: () => {
      if (isReturning && nextCard) navigate('trainer', nextCard.id);
      else {
        const firstSub = getSubunits('Unit 01')[0];
        if (firstSub && firstSub.cards[0]) navigate('trainer', firstSub.cards[0].id);
        else navigate('deck');
      }
    },
  },
    el('span', {}, primaryLabel),
    icon('arrowRight', { size: 18 })
  );
  ctaRow.appendChild(primaryBtn);

  ctaRow.appendChild(el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-pill',
    onClick: () => navigate('lessons'),
  }, icon('book', { size: 17 }), el('span', {}, 'Browse lessons')));

  ctaRow.appendChild(el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-pill',
    onClick: () => navigate('labs'),
  }, icon('flask', { size: 17 }), el('span', {}, 'Open labs')));

  left.appendChild(ctaRow);

  // Returning quick stats strip
  if (isReturning) {
    const statRow = el('div', { class: 'row', style: { gap: '20px', flexWrap: 'wrap', paddingTop: '8px' } });
    const masteredVal = el('strong', { style: { fontSize: 'var(--fs-lg)' } }, '0');
    const dueVal = el('strong', { style: { fontSize: 'var(--fs-lg)' } }, '0');
    const streakVal = el('strong', { style: { fontSize: 'var(--fs-lg)' } }, '0');

    statRow.appendChild(el('div', { class: 'row', style: { gap: '6px' } }, masteredVal, el('span', { class: 'muted', style: { fontSize: 'var(--fs-sm)' } }, `/ ${stats.overall.total} mastered`)));
    statRow.appendChild(el('div', { class: 'row', style: { gap: '6px' } }, dueVal, el('span', { class: 'muted', style: { fontSize: 'var(--fs-sm)' } }, 'due today')));
    statRow.appendChild(el('div', { class: 'row', style: { gap: '6px' } }, streakVal, el('span', { class: 'muted', style: { fontSize: 'var(--fs-sm)' } }, 'day streak')));
    left.appendChild(statRow);

    animateCountUp(masteredVal, stats.overall.mastered);
    animateCountUp(dueVal, stats.overall.due);
    animateCountUp(streakVal, streak.current || 0);
  }

  // Skip landing checkbox
  const skipWrap = el('div', { style: { paddingTop: '6px' } });
  skipWrap.appendChild(createCheckbox({
    id: 'skip-landing-toggle',
    label: 'Skip this next time (go straight to Trainer)',
    checked: Boolean(prefs.skipLanding),
    onChange: (checked) => updatePrefs({ skipLanding: checked }),
  }));
  left.appendChild(skipWrap);

  // Right: live 3D draggable orbital
  const orbitalCard = el('div', { class: 'hero-orbital-card' });
  const stage = el('div', { class: 'hero-orbital-stage' });
  const noteEl = el('p', { class: 'caption', style: { margin: '8px 0 0' } }, 'Drag to rotate · scroll-safe touch · pauses off-screen.');

  let orbCtrl = null;
  const pickerRow = el('div', { class: 'orbital-picker-row', role: 'group', 'aria-label': 'Select orbital shape' });
  const pickButtons = [];
  const featured = ORBITAL_PRESETS.filter(p => ['2s', '2pz', '3dz2', '3dxy', '4fz3'].includes(p.key));
  const usePresets = featured.length ? featured : ORBITAL_PRESETS.slice(0, 5);

  const selectOrb = (preset) => {
    for (const b of pickButtons) {
      const on = b.dataset.orb === preset.key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    if (orbCtrl && typeof orbCtrl.setOrbital === 'function') orbCtrl.setOrbital(preset.key);
    noteEl.textContent = `${preset.label} · ${preset.note || 'Drag to rotate.'}`;
  };

  for (const p of usePresets) {
    const b = el('button', {
      type: 'button',
      class: `lab-pill${p.key === '3dz2' ? ' is-active' : ''}`,
      'data-orb': p.key,
      'aria-pressed': String(p.key === '3dz2'),
      onClick: () => { playTick(); selectOrb(p); },
    }, p.label);
    pickButtons.push(b);
    pickerRow.appendChild(b);
  }

  const cutBtn = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm',
    'aria-pressed': 'false',
    onClick: () => {
      if (!orbCtrl || typeof orbCtrl.toggleCutaway !== 'function') return;
      const next = orbCtrl.toggleCutaway();
      cutBtn.setAttribute('aria-pressed', String(Boolean(next)));
      cutBtn.textContent = next ? 'Full cloud' : 'Cutaway';
    },
  }, 'Cutaway');

  orbitalCard.appendChild(el('div', { class: 'row-between', style: { marginBottom: '8px' } },
    el('span', { class: 'badge badge-accent' }, 'Live 3D Orbital'),
    cutBtn
  ));
  orbitalCard.appendChild(stage);
  orbitalCard.appendChild(pickerRow);
  orbitalCard.appendChild(noteEl);

  hero.appendChild(left);
  hero.appendChild(orbitalCard);
  page.appendChild(hero);

  orbCtrl = mountOrbital3D(stage, {
    initialOrbital: '3dz2',
    pointCount: 1450,
    onChange: (p) => {
      if (p) noteEl.textContent = `${p.label} · ${p.note || 'Drag to rotate.'}`;
    },
  });

  // --- THREE-STEP INTERACTIVE LOOP ---
  const loopSection = el('section', { class: 'landing-section scroll-reveal', 'aria-labelledby': 'loop-heading' });
  loopSection.appendChild(el('div', { class: 'row-between', style: { marginBottom: '16px', flexWrap: 'wrap', gap: '8px' } },
    el('div', {},
      el('h2', { id: 'loop-heading', style: { fontSize: 'var(--fs-lg)', fontWeight: '700', margin: '0' } }, 'Try the trap-first loop'),
      el('p', { class: 'muted', style: { margin: '4px 0 0', fontSize: 'var(--fs-sm)' } }, 'Quick warm-up examples (does not change your study progress).')
    ),
    el('button', {
      type: 'button',
      class: 'btn btn-ghost btn-sm learn-arrow',
      onClick: () => navigate('deck'),
    }, el('span', {}, 'Explore all cards'), icon('arrowRight', { size: 15 }))
  ));

  const loopGrid = el('div', { class: 'loop-grid' });
  for (const item of MINI_LOOPS) {
    const card = el('article', { class: 'card tilt-card stack-sm', style: { padding: '20px' } });
    card.appendChild(el('span', { class: 'badge badge-code' }, item.step));
    card.appendChild(el('h3', { style: { fontSize: 'var(--fs-md)', fontWeight: '700', margin: '0' } }, item.title));
    card.appendChild(el('p', { class: 'muted', style: { fontSize: 'var(--fs-sm)', margin: '0' } }, item.body));

    const promptBox = el('div', {
      style: {
        padding: '12px',
        borderRadius: 'var(--radius-sm)',
        background: 'var(--surface-2)',
        fontSize: 'var(--fs-sm)',
        fontWeight: '600',
      },
    }, renderMathText(item.prompt));
    card.appendChild(promptBox);

    const feedback = el('div', { 'aria-live': 'polite' });
    const btns = [];
    const btnStack = el('div', { class: 'stack-sm', style: { gap: '8px' } });
    for (const ch of item.choices) {
      const b = el('button', {
        type: 'button',
        class: 'btn btn-ghost btn-sm',
        style: { justifyContent: 'flex-start', textAlign: 'left', width: '100%', minHeight: '44px' },
        onClick: () => {
          for (const other of btns) {
            other.classList.remove('btn-sage', 'btn-trap');
          }
          clear(feedback);
          if (ch.ok) {
            b.classList.add('btn-sage');
            playCorrect();
            feedback.appendChild(el('div', { class: 'callout callout-sage', style: { padding: '10px 12px', fontSize: 'var(--fs-sm)' } },
              el('span', { class: 'callout-title' }, icon('check', { size: 15 }), el('span', {}, 'Trap avoided')),
              el('p', { style: { margin: '4px 0 0' } }, renderMathText(ch.note))
            ));
          } else {
            b.classList.add('btn-trap');
            playWrong();
            triggerAnim(card, 'anim-shake');
            feedback.appendChild(el('div', { class: 'callout callout-trap', style: { padding: '10px 12px', fontSize: 'var(--fs-sm)' } },
              el('span', { class: 'callout-title' }, icon('alert', { size: 15 }), el('span', {}, 'Trap sprung')),
              el('p', { style: { margin: '4px 0 0' } }, renderMathText(ch.note))
            ));
          }
        },
      }, renderMathText(ch.label));
      btns.push(b);
      btnStack.appendChild(b);
    }
    card.appendChild(btnStack);
    card.appendChild(feedback);
    loopGrid.appendChild(card);
  }
  loopSection.appendChild(loopGrid);
  page.appendChild(loopSection);

  // --- UNIT PROGRESS (shown prominently for returning students, compact overview for new) ---
  const unitsSection = el('section', { class: 'landing-section scroll-reveal', 'aria-labelledby': 'units-heading' });
  unitsSection.appendChild(el('div', { class: 'row-between', style: { marginBottom: '16px', flexWrap: 'wrap', gap: '8px' } },
    el('h2', { id: 'units-heading', style: { fontSize: 'var(--fs-lg)', fontWeight: '700', margin: '0' } },
      isReturning ? 'Your progress by unit' : 'Syllabus coverage (Units 01–05)'
    ),
    el('span', { class: 'muted', style: { fontSize: 'var(--fs-sm)' } },
      stats.overall.interactive > 0
        ? `${stats.overall.interactive} interactive builder${stats.overall.interactive === 1 ? '' : 's'} ready`
        : `${units.reduce((s, u) => s + (u.cardCount || 0), 0)} trap-first cards · 10 interactive builder types`
    )
  ));

  const uGrid = el('div', { class: 'unit-progress-grid' });
  for (const u of units) {
    const bucket = stats.perUnit.find(x => x.unit === u.id) || { total: u.cardCount, mastered: 0, review: 0, trapped: 0 };
    const pct = bucket.total ? Math.round((bucket.mastered / bucket.total) * 100) : 0;
    const card = el('button', {
      type: 'button',
      class: 'card card-interactive tilt-card stack-sm',
      style: { textAlign: 'left', width: '100%', padding: '18px' },
      onClick: () => navigate('deck', null, { unit: u.id }),
    },
      el('div', { class: 'row-between', style: { width: '100%' } },
        el('span', { class: 'badge badge-code' }, u.id),
        el('span', { class: 'muted', style: { fontSize: 'var(--fs-xs)', fontWeight: '600' } }, `${bucket.mastered}/${bucket.total}`)
      ),
      el('div', { style: { fontSize: 'var(--fs-sm)', fontWeight: '600', color: 'var(--ink)' } }, u.summary || `${u.subunits.length} subunits`),
      el('div', { class: 'progress-bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': `${u.id} mastery ${pct}%` },
        el('div', { class: 'progress-bar-fill', style: { width: `${pct}%` } })
      ),
      el('div', { class: 'row-between', style: { width: '100%', fontSize: 'var(--fs-xs)', color: 'var(--ink-muted)' } },
        el('span', {}, `${u.subunits.length} subunits`),
        el('span', {}, `${pct}% mastered${bucket.trapped ? ` · ${bucket.trapped} trapped` : ''}`)
      )
    );
    uGrid.appendChild(card);
  }
  unitsSection.appendChild(uGrid);
  page.appendChild(unitsSection);

  root.appendChild(page);
  initScrollReveals(page);
  const cleanupTilt = initTiltCards(page);

  return () => {
    if (orbCtrl && typeof orbCtrl.destroy === 'function') orbCtrl.destroy();
    if (typeof cleanupTilt === 'function') cleanupTilt();
  };
}
