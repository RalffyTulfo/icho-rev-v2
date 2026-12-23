/* ==========================================================================
   IChO Trap-First Trainer — Lessons View (Units 01–05)
   Subunit selector, KaTeX lesson core & equations, embedded virtual lab,
   common traps summary, and clean print-ready unit summary.
   ========================================================================== */

import { el, clear, icon } from '../utils.js';
import { renderMathText, renderMathParagraphs, renderEquation } from '../math.js';
import { getUnits, getSubunits, getSubunitByCode, getLabMeta } from '../data.js';
import { getProgressMap } from '../storage.js';
import { navigate } from '../router.js';
import { mountInteractiveFigure, resolveLabType } from '../labs.js';

export function renderLessons(root, paramCode = null) {
  clear(root);

  const units = getUnits();
  const allSubunits = getSubunits();
  const progressMap = getProgressMap();

  if (!allSubunits.length) {
    root.appendChild(el('div', { class: 'container' }, el('p', { class: 'muted' }, 'No lessons loaded.')));
    return () => {};
  }

  let selectedSub = (paramCode && getSubunitByCode(paramCode)) || allSubunits[0];
  let selectedUnit = selectedSub.unit;
  let activeLabCtrl = null;
  let sidebarOpen = false;

  const page = el('div', { class: 'container stack', style: { gap: '20px', paddingBottom: '40px' } });

  // Header & print button
  const header = el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '12px' } });
  header.appendChild(el('div', {},
    el('h1', { style: { fontSize: 'var(--fs-xl)', fontWeight: '800', margin: '0', letterSpacing: '-0.02em' } }, 'Lessons & Traps'),
    el('p', { class: 'muted', style: { margin: '4px 0 0', fontSize: 'var(--fs-sm)' } }, 'Read the core principle, test the figure, then jump straight into the 5 trap-first cards.')
  ));

  const headerBtns = el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } });
  const mobileToggle = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm lessons-mobile-toggle',
    'aria-expanded': 'false',
    onClick: () => {
      sidebarOpen = !sidebarOpen;
      mobileToggle.setAttribute('aria-expanded', String(sidebarOpen));
      sidebarEl.classList.toggle('is-open', sidebarOpen);
    },
  }, icon('list', { size: 16 }), el('span', {}, 'Subunits'));

  headerBtns.appendChild(mobileToggle);
  headerBtns.appendChild(el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm no-print',
    onClick: () => window.print(),
  }, icon('print', { size: 16 }), el('span', {}, 'Print unit summary')));
  header.appendChild(headerBtns);
  page.appendChild(header);

  // Unit filter chips
  const unitBar = el('div', { class: 'filter-row no-print', role: 'tablist', 'aria-label': 'Filter lessons by unit' });
  const renderUnitChips = () => {
    clear(unitBar);
    for (const u of units) {
      const active = u.id === selectedUnit;
      unitBar.appendChild(el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': String(active),
        class: `chip${active ? ' is-active' : ''}`,
        onClick: () => {
          selectedUnit = u.id;
          const first = u.subunits[0];
          if (first) {
            selectedSub = first;
            navigate('lessons', first.code, null, { replace: true });
          }
          renderAll();
        },
      }, `${u.id} (${u.subunits.length})`));
    }
  };
  page.appendChild(unitBar);

  // Layout: sidebar + main lesson article
  const layout = el('div', { class: 'lessons-layout' });
  const sidebarEl = el('aside', { class: 'lessons-sidebar card no-print', 'aria-label': 'Subunit list' });
  const mainEl = el('section', { class: 'stack', style: { gap: '20px', minWidth: '0' } });
  const printHost = el('section', { class: 'print-only stack', 'aria-hidden': 'true' });

  layout.appendChild(sidebarEl);
  layout.appendChild(mainEl);
  page.appendChild(layout);
  page.appendChild(printHost);
  root.appendChild(page);

  function subunitMastered(sub) {
    return sub.cards.filter(c => progressMap[c.id]?.status === 'mastered').length;
  }

  function renderSidebar() {
    clear(sidebarEl);
    const list = getSubunits(selectedUnit);
    sidebarEl.appendChild(el('div', { class: 'caption', style: { marginBottom: '8px', fontWeight: '700' } }, `${selectedUnit} · ${list.length} subunits`));
    const stack = el('div', { class: 'stack-sm', style: { gap: '6px' } });
    for (const s of list) {
      const done = subunitMastered(s);
      const total = s.cards.length || 1;
      const pct = Math.round((done / total) * 100);
      const isCur = s.code === selectedSub.code;
      stack.appendChild(el('button', {
        type: 'button',
        class: `btn btn-ghost btn-sm lessons-sub-btn${isCur ? ' is-active' : ''}`,
        style: {
          width: '100%',
          justifyContent: 'space-between',
          textAlign: 'left',
          minHeight: '44px',
          background: isCur ? 'var(--accent-soft)' : 'transparent',
          borderColor: isCur ? 'var(--accent-border)' : 'transparent',
        },
        onClick: () => {
          selectedSub = s;
          sidebarOpen = false;
          sidebarEl.classList.remove('is-open');
          mobileToggle.setAttribute('aria-expanded', 'false');
          navigate('lessons', s.code, null, { replace: true });
          renderMain();
          renderSidebar();
        },
      },
        el('div', { style: { minWidth: '0', flex: '1' } },
          el('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            el('span', { class: 'badge badge-code', style: { fontSize: '11px' } }, s.code),
            s.hasBeyondSyllabus ? el('span', { class: 'badge badge-warn', style: { fontSize: '10px' } }, '+') : null
          ),
          el('div', { style: { fontSize: 'var(--fs-xs)', fontWeight: '600', color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: '2px' } }, s.title)
        ),
        el('span', { class: 'muted', style: { fontSize: '11px', flexShrink: '0' } }, `${done}/${total}`)
      ));
    }
    sidebarEl.appendChild(stack);
  }

  function renderMain() {
    if (activeLabCtrl && typeof activeLabCtrl.destroy === 'function') {
      activeLabCtrl.destroy();
      activeLabCtrl = null;
    }
    clear(mainEl);

    const sub = selectedSub;
    const done = subunitMastered(sub);
    const pct = sub.cards.length ? Math.round((done / sub.cards.length) * 100) : 0;
    const labType = resolveLabType(sub.code);

    const card = el('article', { class: 'card stack', style: { padding: '24px', gap: '18px' } });

    const topMeta = el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } });
    topMeta.appendChild(el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
      el('span', { class: 'badge badge-code' }, sub.code),
      el('span', { class: 'badge badge-info' }, sub.unit),
      sub.hasBeyondSyllabus ? el('span', { class: 'badge badge-warn' }, 'Includes Beyond Syllabus') : null
    ));
    topMeta.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-primary btn-sm no-print',
      onClick: () => {
        if (sub.cards[0]) navigate('trainer', sub.cards[0].id);
      },
    }, el('span', {}, `Practice ${sub.cards.length} cards`), icon('arrowRight', { size: 15 })));
    card.appendChild(topMeta);

    card.appendChild(el('h2', { style: { fontSize: 'var(--fs-lg)', fontWeight: '800', margin: '0', letterSpacing: '-0.015em' } }, renderMathText(sub.title)));

    // TL;DR
    if (sub.tldr) {
      card.appendChild(el('div', { class: 'callout callout-sage' },
        el('div', { class: 'callout-title' }, icon('sparkle', { size: 15 }), el('span', {}, 'TL;DR')),
        el('div', { style: { marginTop: '4px' } }, renderMathText(sub.tldr))
      ));
    }

    // Lesson Core
    if (sub.lessonCore) {
      card.appendChild(el('div', { class: 'stack-sm' },
        el('h3', { style: { fontSize: 'var(--fs-md)', fontWeight: '700', margin: '0' } }, 'Core concept'),
        renderMathParagraphs(sub.lessonCore)
      ));
    }

    // Key Equations (uses smart LaTeX vs plain ASCII equation renderer)
    if (sub.keyEquations && sub.keyEquations.length) {
      const eqGrid = el('div', { class: 'eq-grid' });
      for (const eq of sub.keyEquations) {
        eqGrid.appendChild(el('div', { class: 'eq-chip' }, renderEquation(eq)));
      }
      card.appendChild(el('div', { class: 'stack-sm' },
        el('h3', { style: { fontSize: 'var(--fs-md)', fontWeight: '700', margin: '0' } }, 'Key equations'),
        eqGrid
      ));
    }

    // Progress bar for this subunit
    card.appendChild(el('div', { class: 'stack-sm', style: { gap: '6px' } },
      el('div', { class: 'row-between', style: { fontSize: 'var(--fs-xs)' } },
        el('span', { class: 'muted' }, 'Subunit mastery'),
        el('strong', {}, `${done} / ${sub.cards.length} mastered (${pct}%)`)
      ),
      el('div', { class: 'progress-bar' }, el('div', { class: 'progress-bar-fill', style: { width: `${pct}%` } }))
    ));

    mainEl.appendChild(card);

    // Embedded virtual lab (only when this subunit maps to a matching model)
    if (labType) {
      const labLabel = getLabMeta(labType)?.label || 'Interactive model';
      const labHost = el('div', { class: 'no-print' });
      mainEl.appendChild(el('div', { class: 'stack-sm no-print' },
        el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
          el('h3', { style: { fontSize: 'var(--fs-md)', fontWeight: '700', margin: '0' } }, labLabel),
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            onClick: () => navigate('labs', labType),
          }, icon('flask', { size: 15 }), el('span', {}, `Open ${labLabel} in Lab Sandbox`))
        ),
        labHost
      ));
      activeLabCtrl = mountInteractiveFigure(labHost, labType);
    }

    // Traps & cards list
    const trapsCard = el('section', { class: 'card stack-sm', style: { padding: '22px' } });
    trapsCard.appendChild(el('h3', { style: { fontSize: 'var(--fs-md)', fontWeight: '700', margin: '0' } }, `Traps covered in ${sub.code}`));
    const seen = new Set();
    for (const c of sub.cards) {
      const st = progressMap[c.id]?.status || 'new';
      const item = el('div', {
        class: 'card',
        style: { padding: '14px', background: 'var(--surface-2)', boxShadow: 'none', borderColor: 'var(--border)' },
      });
      item.appendChild(el('div', { class: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } },
        el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          el('span', { class: 'badge badge-code' }, c.moduleCode),
          el('strong', { style: { fontSize: 'var(--fs-sm)' } }, renderMathText(c.cleanTitle)),
          st === 'mastered' ? el('span', { class: 'badge badge-sage' }, icon('check', { size: 12 }), 'Mastered')
            : st === 'trapped' ? el('span', { class: 'badge badge-trap' }, icon('alert', { size: 12 }), 'Trapped')
            : st === 'review' ? el('span', { class: 'badge badge-warn' }, 'Review') : null
        ),
        el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm no-print',
          onClick: () => navigate('trainer', c.id),
        }, 'Open card')
      ));
      if (c.trapMisconception && !seen.has(c.trapMisconception)) {
        seen.add(c.trapMisconception);
        item.appendChild(el('p', { class: 'muted', style: { margin: '8px 0 0', fontSize: 'var(--fs-sm)' } },
          el('strong', { style: { color: 'var(--trap-text)' } }, 'Trap: '),
          renderMathText(c.trapMisconception)
        ));
      }
      trapsCard.appendChild(item);
    }
    mainEl.appendChild(trapsCard);

    // Previous / Next subunit navigation
    const allIdx = allSubunits.findIndex(x => x.code === sub.code);
    const prev = allIdx > 0 ? allSubunits[allIdx - 1] : null;
    const next = allIdx < allSubunits.length - 1 ? allSubunits[allIdx + 1] : null;
    mainEl.appendChild(el('div', { class: 'row-between no-print', style: { gap: '12px', flexWrap: 'wrap' } },
      prev ? el('button', {
        type: 'button',
        class: 'btn btn-ghost btn-sm',
        onClick: () => {
          selectedSub = prev;
          selectedUnit = prev.unit;
          navigate('lessons', prev.code, null, { replace: true });
          renderAll();
        },
      }, icon('arrowLeft', { size: 15 }), el('span', {}, `${prev.code}`)) : el('span', {}),
      next ? el('button', {
        type: 'button',
        class: 'btn btn-ghost btn-sm',
        onClick: () => {
          selectedSub = next;
          selectedUnit = next.unit;
          navigate('lessons', next.code, null, { replace: true });
          renderAll();
        },
      }, el('span', {}, `${next.code}`), icon('arrowRight', { size: 15 })) : el('span', {})
    ));
  }

  function renderPrintSummary() {
    clear(printHost);
    printHost.appendChild(el('h1', { style: { fontSize: '18pt', margin: '0 0 8pt' } }, `IChO Trap-First Trainer — ${selectedUnit} Summary`));
    const subs = getSubunits(selectedUnit);
    for (const s of subs) {
      const box = el('div', { class: 'lesson-print-item' });
      box.appendChild(el('h2', { style: { fontSize: '13pt', margin: '0 0 4pt' } }, `${s.code} · ${s.title}`));
      if (s.tldr) box.appendChild(el('p', { style: { margin: '0 0 4pt', fontWeight: '600' } }, renderMathText(s.tldr)));
      if (s.lessonCore) box.appendChild(renderMathParagraphs(s.lessonCore));
      if (s.keyEquations?.length) {
        const eqs = el('p', { style: { fontFamily: 'monospace', fontSize: '9.5pt' } }, 'Equations: ' + s.keyEquations.join('  |  '));
        box.appendChild(eqs);
      }
      const uniqueTraps = Array.from(new Set(s.cards.map(c => c.trapMisconception).filter(Boolean)));
      if (uniqueTraps.length) {
        const ul = el('ul', { style: { margin: '4pt 0 0 14pt', fontSize: '9.5pt' } });
        for (const t of uniqueTraps) ul.appendChild(el('li', {}, renderMathText(t)));
        box.appendChild(ul);
      }
      printHost.appendChild(box);
    }
  }

  function renderAll() {
    renderUnitChips();
    renderSidebar();
    renderMain();
    renderPrintSummary();
  }

  renderAll();

  return () => {
    if (activeLabCtrl && typeof activeLabCtrl.destroy === 'function') activeLabCtrl.destroy();
  };
}
