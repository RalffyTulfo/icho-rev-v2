/* ==========================================================================
   IChO Trap-First Trainer — Trainer View (Phase 1–5 Core Study Loop)
   Supports:
   - Phase 2 interactive answer builders (10 types) when card has valid key
   - Phase 1 clean self-marking fallback (Think -> Reveal -> Got it / Missed it)
   - Timer (hidden / count up / countdown), bookmark bounce, share link, report
   - Atom tally helper toggle, collapsible virtual lab, related cards
   - Swipe navigation (never while dragging inside a builder/canvas/input)
   - Keyboard shortcuts: arrows, Enter check, H hint, Z undo, B bookmark
   ========================================================================== */

import { el, clear, icon, copyText, showToast, announce, subunitPrefix, shuffle } from '../utils.js';
import { renderMathText, renderMathParagraphs, renderEquation } from '../math.js';
import { getCards, getCardById, getConnections, getSubunitByCode, getLabTypeForSubunit, getNextRecommendedCard } from '../data.js';
import {
  getPrefs, getProgressMap, getCardProgress, recordCardResult,
  getBookmarkSet, isBookmarked, toggleBookmark, getNote, setNote,
  getReviewRecord, getDueCardIds, getStreak, getTodayCount
} from '../storage.js';
import { navigate } from '../router.js';
import { hasValidInteraction, mountInteraction } from '../builders/index.js';
import { mountInteractiveFigure } from '../labs.js';
import { burstConfetti, triggerAnim, createCheckDrawSvg } from '../motion.js';
import { playCorrect, playWrong, playBookmark, playMilestone } from '../sound.js';

function getOrderedDeck(query = {}) {
  const all = getCards();
  const prefs = getPrefs();
  const progressMap = getProgressMap();
  const dueSet = new Set(getDueCardIds());

  if (query.mode === 'mistakes') {
    const list = all.filter(c => {
      const st = progressMap[c.id]?.status;
      return st === 'trapped' || st === 'review';
    });
    return list.length ? list : all;
  }
  if (query.mode === 'due') {
    const list = all.filter(c => dueSet.has(c.id));
    return list.length ? list : all;
  }
  if (query.unit && query.unit !== 'all') {
    const list = all.filter(c => c.unit === query.unit);
    if (list.length) return sortDeck(list, prefs.order, progressMap);
  }
  if (query.subunit && query.subunit !== 'all') {
    const list = all.filter(c => c.subunitCode === query.subunit);
    if (list.length) return sortDeck(list, prefs.order, progressMap);
  }
  return sortDeck(all, prefs.order, progressMap);
}

function sortDeck(list, order, progressMap) {
  const copy = list.slice();
  if (order === 'shuffled') {
    return shuffle(copy, 'icho-deck-order');
  }
  if (order === 'weakest') {
    const rank = (c) => {
      const st = progressMap[c.id]?.status || 'new';
      if (st === 'trapped') return 0;
      if (st === 'review') return 1;
      if (st === 'new') return 2;
      return 3;
    };
    return copy.sort((a, b) => rank(a) - rank(b));
  }
  return copy;
}

function formatSec(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function renderTrainer(root, cardId = null, query = {}, hooks = {}) {
  clear(root);

  const prefs = getPrefs();
  const deck = getOrderedDeck(query);
  const progressMap = getProgressMap();
  const dueSet = new Set(getDueCardIds());

  let card = (cardId && getCardById(cardId)) || getNextRecommendedCard(progressMap, dueSet) || deck[0];
  if (!card) {
    root.appendChild(el('div', { class: 'container' }, el('div', { class: 'card', style: { padding: '24px' } },
      el('h2', {}, 'No cards available'),
      el('p', { class: 'muted' }, 'Check that data/icho-cards.json loaded cleanly.')
    )));
    return () => {};
  }

  let deckIdx = deck.findIndex(c => c.id === card.id);
  if (deckIdx < 0) deckIdx = 0;

  let builderCtrl = null;
  let labCtrl = null;
  let revealed = false;
  let selfMarked = false;
  let labOpen = false;
  let tallyOpen = false;
  let startedAt = Date.now();
  let timerHandle = null;
  let countdownSec = 180;

  const shell = el('div', { class: 'container trainer-shell', style: { paddingBottom: '44px' } });

  // Mode banner (mistakes / due)
  if (query.mode === 'mistakes' || query.mode === 'due') {
    shell.appendChild(el('div', { class: 'callout callout-accent', style: { marginBottom: '12px', padding: '10px 14px' } },
      el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } },
        el('span', { style: { fontSize: 'var(--fs-sm)', fontWeight: '600' } },
          query.mode === 'mistakes' ? `Retry mistakes queue · ${deck.length} cards` : `Spaced review queue (due today) · ${deck.length} cards`
        ),
        el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          onClick: () => navigate('trainer', card.id),
        }, 'Exit queue')
      )
    ));
  }

  // Top bar
  const topbar = el('div', { class: 'trainer-topbar' });
  topbar.appendChild(el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm',
    onClick: () => navigate('deck'),
  }, icon('arrowLeft', { size: 16 }), el('span', {}, 'Deck')));

  const jumpForm = el('form', {
    class: 'row',
    style: { gap: '6px' },
    onSubmit: (e) => {
      e.preventDefault();
      const n = parseInt(jumpInput.value, 10);
      if (Number.isFinite(n) && n >= 1 && n <= deck.length) {
        goCard(deck[n - 1]);
      } else {
        showToast(`Enter a number between 1 and ${deck.length}.`, 'warn');
      }
    },
  });
  const jumpInput = el('input', {
    type: 'number',
    class: 'input',
    min: '1',
    max: String(deck.length),
    value: String(deckIdx + 1),
    'aria-label': `Card number (1 to ${deck.length})`,
    style: { width: '68px', minHeight: '36px', textAlign: 'center', padding: '4px 6px' },
  });
  jumpForm.appendChild(jumpInput);
  jumpForm.appendChild(el('span', { class: 'muted', style: { fontSize: 'var(--fs-xs)', fontWeight: '600' } }, `/ ${deck.length}`));
  topbar.appendChild(jumpForm);

  // Optional timer
  const timerBadge = el('span', {
    class: `badge badge-code${prefs.timerMode === 'hidden' ? ' hidden' : ''}`,
    'aria-label': 'Card timer',
  }, prefs.timerMode === 'down' ? formatSec(countdownSec) : '00:00');
  topbar.appendChild(timerBadge);

  const rightTools = el('div', { class: 'row', style: { gap: '6px' } });
  const bmBtn = el('button', {
    type: 'button',
    class: 'btn btn-icon',
    'aria-label': isBookmarked(card.id) ? 'Remove bookmark' : 'Bookmark card',
    'aria-pressed': String(isBookmarked(card.id)),
    title: 'Bookmark (B)',
    onClick: () => doToggleBookmark(),
  }, icon(isBookmarked(card.id) ? 'bookmarkFill' : 'bookmark', { size: 18 }));

  const shareBtn = el('button', {
    type: 'button',
    class: 'btn btn-icon',
    'aria-label': 'Copy link to this card',
    title: 'Share card link',
    onClick: async () => {
      const url = `${window.location.origin}${window.location.pathname}#/trainer/${encodeURIComponent(card.id)}`;
      const ok = await copyText(url);
      showToast(ok ? 'Card link copied.' : 'Could not copy link automatically.', ok ? 'sage' : 'warn');
    },
  }, icon('share', { size: 18 }));

  const reportBtn = el('button', {
    type: 'button',
    class: 'btn btn-icon',
    'aria-label': 'Report a problem with this card',
    title: 'Report a problem',
    onClick: () => { if (hooks.onReport) hooks.onReport(card); },
  }, icon('flag', { size: 18 }));

  rightTools.appendChild(bmBtn);
  rightTools.appendChild(shareBtn);
  rightTools.appendChild(reportBtn);
  topbar.appendChild(rightTools);
  shell.appendChild(topbar);

  // Main study card
  const mainCard = el('article', { class: 'card stack', style: { padding: '24px', gap: '18px' } });

  const metaRow = el('div', { class: 'trainer-meta-row' });
  metaRow.appendChild(el('span', { class: 'badge badge-code' }, card.moduleCode));
  metaRow.appendChild(el('span', { class: 'badge badge-info' }, card.unit));
  const rev = getReviewRecord(card.id);
  const boxNum = Math.min(5, Math.max(1, Number(rev.box || 1)));
  metaRow.appendChild(el('span', { class: 'badge', title: 'Leitner spaced-review box (0, 1, 3, 7, 21 days)' }, `Box ${boxNum}/5`));
  if (card.isBeyondSyllabus) metaRow.appendChild(el('span', { class: 'badge badge-warn' }, 'Beyond Syllabus'));
  if (card.interactionSource === 'sample') {
    metaRow.appendChild(el('span', { class: 'badge badge-accent', title: 'Sample test interaction data; review before student use' }, 'Sample test interaction'));
  }
  const prog = getCardProgress(card.id);
  if (prog.status === 'mastered') metaRow.appendChild(el('span', { class: 'badge badge-sage' }, icon('check', { size: 12 }), 'Mastered'));
  else if (prog.status === 'trapped') metaRow.appendChild(el('span', { class: 'badge badge-trap' }, icon('alert', { size: 12 }), 'Trapped before'));
  else if (prog.status === 'review') metaRow.appendChild(el('span', { class: 'badge badge-warn' }, 'Needs review'));

  mainCard.appendChild(metaRow);
  mainCard.appendChild(el('h1', { style: { fontSize: 'var(--fs-lg)', fontWeight: '800', margin: '0', lineHeight: '1.25' } }, renderMathText(card.cleanTitle || card.title)));

  // Prompt
  const promptEl = el('div', { class: 'trainer-prompt' }, renderMathParagraphs(card.prompt || card.question));
  mainCard.appendChild(promptEl);

  // Prerequisites hint (collapsible)
  if (card.prerequisitesHint) {
    const det = el('details', { class: 'callout callout-info', style: { padding: '10px 14px' } },
      el('summary', { style: { cursor: 'pointer', fontWeight: '600', fontSize: 'var(--fs-sm)' } }, 'Prerequisites hint'),
      el('div', { style: { marginTop: '6px', fontSize: 'var(--fs-sm)' } }, renderMathText(card.prerequisitesHint))
    );
    mainCard.appendChild(det);
  }

  // Interactive area OR Phase 1 fallback area
  const interactionHost = el('div', { class: 'stack-sm' });
  const fallbackHost = el('div', { class: 'stack-sm' });
  const feedbackHost = el('div', { 'aria-live': 'polite' });
  mainCard.appendChild(interactionHost);
  mainCard.appendChild(fallbackHost);
  mainCard.appendChild(feedbackHost);

  const checkMilestone = () => {
    const latestPrefs = getPrefs();
    const today = getTodayCount();
    const sub = getSubunitByCode(card.subunitCode);
    const pMap = getProgressMap();
    const subDone = sub && sub.cards.every(c => pMap[c.id]?.status === 'mastered');
    const unitCards = getCards().filter(c => c.unit === card.unit);
    const unitDone = unitCards.length && unitCards.every(c => pMap[c.id]?.status === 'mastered');
    if (today === latestPrefs.dailyGoal || subDone || unitDone) {
      burstConfetti();
      playMilestone();
      const msg = unitDone ? `${card.unit} mastered!` : subDone ? `Subunit ${card.subunitCode} complete!` : `Daily goal reached (${today}/${latestPrefs.dailyGoal})!`;
      showToast(msg, 'sage', 4200);
    }
  };

  const renderFallback = (reason = null) => {
    clear(interactionHost);
    clear(fallbackHost);

    if (reason && reason !== 'missing') {
      fallbackHost.appendChild(el('div', { class: 'callout callout-warn', style: { fontSize: 'var(--fs-xs)' } },
        `Interactive builder skipped (${reason}); using self-mark mode.`
      ));
    }

    const thinkBox = el('textarea', {
      class: 'input trainer-think-box',
      rows: '3',
      placeholder: 'Think it through here (draft notes stay only on this device)...',
      'aria-label': 'Scratchpad to write your answer before revealing the solution',
    });
    thinkBox.value = getNote(card.id) || '';
    thinkBox.addEventListener('input', () => setNote(card.id, thinkBox.value));
    fallbackHost.appendChild(thinkBox);

    const revealArea = el('div', { class: 'stack-sm' });
    const actionsRow = el('div', { class: 'trainer-action-bar' });

    const revealBtn = el('button', {
      type: 'button',
      class: 'btn btn-primary',
      onClick: () => {
        if (revealed) return;
        revealed = true;
        revealBtn.classList.add('hidden');
        renderRevealedSolution(revealArea, actionsRow);
        announce('Solution revealed. Mark whether you got it or missed it.');
      },
    }, icon('eye', { size: 17 }), el('span', {}, 'Reveal solution'));
    actionsRow.appendChild(revealBtn);

    fallbackHost.appendChild(actionsRow);
    fallbackHost.appendChild(revealArea);
  };

  const renderRevealedSolution = (host, actionBar) => {
    clear(host);

    if (card.trapMisconception || card.trapWhy) {
      host.appendChild(el('div', { class: 'callout callout-trap' },
        el('div', { class: 'callout-title' }, icon('alert', { size: 16 }), el('span', {}, 'The Trap')),
        card.trapMisconception ? el('p', { style: { margin: '6px 0 0', fontWeight: '600' } }, renderMathText(card.trapMisconception)) : null,
        card.trapWhy ? el('p', { style: { margin: '6px 0 0' } }, renderMathText(card.trapWhy)) : null
      ));
    }

    if (card.workedSolution) {
      host.appendChild(el('div', { class: 'callout callout-sage' },
        el('div', { class: 'callout-title' }, createCheckDrawSvg(18), el('span', {}, 'Worked solution')),
        el('div', { style: { marginTop: '6px' } }, renderMathParagraphs(card.workedSolution))
      ));
    }

    if (card.markScheme?.length) {
      const ul = el('ul', { style: { margin: '6px 0 0', paddingLeft: '20px' } });
      for (const pt of card.markScheme) ul.appendChild(el('li', { style: { marginBottom: '4px' } }, renderMathText(pt)));
      host.appendChild(el('div', { class: 'callout callout-info' },
        el('div', { class: 'callout-title' }, icon('list', { size: 15 }), el('span', {}, 'Mark scheme')),
        ul
      ));
    }

    if (card.keyEquations?.length) {
      const eqGrid = el('div', { class: 'eq-grid' });
      for (const eq of card.keyEquations) eqGrid.appendChild(el('div', { class: 'eq-chip' }, renderEquation(eq)));
      host.appendChild(eqGrid);
    }

    if (selfMarked) return;

    const markRow = el('div', { class: 'row', style: { gap: '10px', flexWrap: 'wrap', paddingTop: '6px' } });
    const confSelect = el('select', { class: 'input', 'aria-label': 'Confidence level', style: { width: 'auto', minHeight: '44px' } },
      el('option', { value: 'sure' }, 'Confidence: Sure'),
      el('option', { value: 'guessed' }, 'Confidence: Guessed')
    );

    const recordSelf = (gotIt) => {
      selfMarked = true;
      const elapsed = Date.now() - startedAt;
      recordCardResult(card.id, {
        correct: gotIt,
        trapHit: !gotIt,
        confidence: gotIt ? confSelect.value : 'sure',
        timeMs: elapsed,
      });
      clear(markRow);
      if (gotIt) {
        playCorrect();
        markRow.appendChild(el('span', { class: 'badge badge-sage' }, createCheckDrawSvg(16), 'Recorded: Got it'));
      } else {
        playWrong();
        markRow.appendChild(el('span', { class: 'badge badge-trap' }, icon('alert', { size: 14 }), 'Recorded: Missed (Box 1)'));
      }
      if (hooks.onStatsChange) hooks.onStatsChange();
      checkMilestone();
      if (getPrefs().autoAdvance && gotIt) {
        setTimeout(() => goNext(), 950);
      }
    };

    markRow.appendChild(confSelect);
    markRow.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-sage',
      onClick: () => recordSelf(true),
    }, icon('check', { size: 16 }), el('span', {}, 'I got it')));
    markRow.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-trap',
      onClick: () => recordSelf(false),
    }, icon('x', { size: 16 }), el('span', {}, 'I missed it')));

    host.appendChild(markRow);
  };

  if (hasValidInteraction(card)) {
    builderCtrl = mountInteraction(interactionHost, card, {
      onFallback: (reason) => renderFallback(reason),
      onComplete: ({ outcome, attempts, hintsUsed }) => {
        const correct = outcome !== 'revealed';
        const firstTry = outcome === 'first_try';
        recordCardResult(card.id, {
          correct,
          trapHit: !correct || attempts > 1,
          confidence: firstTry ? 'sure' : 'guessed',
          timeMs: Date.now() - startedAt,
        });
        clear(feedbackHost);
        const msg = outcome === 'first_try'
          ? 'Solved on the first try — moved up one Leitner box.'
          : outcome === 'with_help'
            ? `Solved with help (${attempts} checks, ${hintsUsed} hints) — staying in current box.`
            : 'Solution revealed — returned to Box 1 for quick retry.';
        feedbackHost.appendChild(el('div', { class: `callout ${correct ? 'callout-sage' : 'callout-warn'}` },
          el('strong', {}, msg)
        ));
        if (hooks.onStatsChange) hooks.onStatsChange();
        checkMilestone();
      },
    });
  } else {
    renderFallback('missing');
  }

  // Optional Atom Tally helper widget (Phase 3 setting)
  if (prefs.atomTally) {
    const tallyWrap = el('details', { class: 'card', style: { padding: '12px 16px', boxShadow: 'none', background: 'var(--surface-2)' } });
    tallyWrap.appendChild(el('summary', { style: { cursor: 'pointer', fontSize: 'var(--fs-sm)', fontWeight: '600' } }, 'Atom & charge tally helper'));
    const lhs = el('input', { type: 'text', class: 'input', placeholder: 'Left side e.g. C3H8 + 5 O2', 'aria-label': 'Left side species' });
    const rhs = el('input', { type: 'text', class: 'input', placeholder: 'Right side e.g. 3 CO2 + 4 H2O', 'aria-label': 'Right side species' });
    const out = el('div', { style: { marginTop: '8px', fontSize: 'var(--fs-xs)' } });

    const countSide = (expr) => {
      const counts = {};
      const parts = String(expr || '').split('+').map(s => s.trim()).filter(Boolean);
      for (const part of parts) {
        const cm = part.match(/^(\d+)\s*(.*)$/);
        const mult = cm ? parseInt(cm[1], 10) : 1;
        const form = cm ? cm[2] : part;
        const rx = /([A-Z][a-z]?)(\d*)/g;
        let m;
        while ((m = rx.exec(form)) !== null) {
          const elem = m[1];
          const n = m[2] ? parseInt(m[2], 10) : 1;
          counts[elem] = (counts[elem] || 0) + mult * n;
        }
      }
      return counts;
    };

    const updateTally = () => {
      clear(out);
      const l = countSide(lhs.value);
      const r = countSide(rhs.value);
      const keys = Array.from(new Set([...Object.keys(l), ...Object.keys(r)])).sort();
      if (!keys.length) {
        out.appendChild(el('span', { class: 'muted' }, 'Type simple formulas above to check atom counts live.'));
        return;
      }
      const tbl = el('table', { class: 'tally-table' });
      tbl.appendChild(el('thead', {}, el('tr', {}, el('th', {}, 'Atom'), el('th', {}, 'Left'), el('th', {}, 'Right'), el('th', {}, 'Match'))));
      const tb = el('tbody');
      for (const k of keys) {
        const lv = l[k] || 0;
        const rv = r[k] || 0;
        tb.appendChild(el('tr', {},
          el('td', {}, el('strong', {}, k)),
          el('td', {}, String(lv)),
          el('td', {}, String(rv)),
          el('td', { style: { color: lv === rv ? 'var(--sage-text)' : 'var(--trap-text)', fontWeight: '700' } }, lv === rv ? '✓' : `${lv - rv > 0 ? '+' : ''}${lv - rv}`)
        ));
      }
      tbl.appendChild(tb);
      out.appendChild(tbl);
    };
    lhs.addEventListener('input', updateTally);
    rhs.addEventListener('input', updateTally);
    tallyWrap.appendChild(el('div', { class: 'row', style: { gap: '8px', marginTop: '10px', flexWrap: 'wrap' } }, lhs, rhs));
    tallyWrap.appendChild(out);
    updateTally();
    mainCard.appendChild(tallyWrap);
  }

  // Collapsible inline Virtual Lab
  const labType = getLabTypeForSubunit(card.subunitCode);
  const labHost = el('div', { class: 'hidden', style: { marginTop: '10px' } });
  const labToggle = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm',
    'aria-expanded': 'false',
    onClick: () => {
      labOpen = !labOpen;
      labToggle.setAttribute('aria-expanded', String(labOpen));
      labHost.classList.toggle('hidden', !labOpen);
      if (labOpen && !labCtrl) {
        labCtrl = mountInteractiveFigure(labHost, card.subunitCode);
      }
    },
  }, icon('flask', { size: 16 }), el('span', {}, labType ? `Toggle ${card.subunitCode} interactive model` : 'Toggle reference model'));

  const extraRow = el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
    labToggle,
    el('button', {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      onClick: () => navigate('lessons', subunitPrefix(card.moduleCode)),
    }, icon('book', { size: 16 }), el('span', {}, `Lesson ${card.subunitCode}`))
  );
  mainCard.appendChild(extraRow);
  mainCard.appendChild(labHost);

  // Personal note (when interactive builder is active, still offer notes below)
  if (hasValidInteraction(card)) {
    const noteDet = el('details', { style: { marginTop: '4px' } },
      el('summary', { style: { cursor: 'pointer', fontSize: 'var(--fs-sm)', color: 'var(--ink-muted)', fontWeight: '600' } }, 'Personal note (saved locally)')
    );
    const noteBox = el('textarea', {
      class: 'input',
      rows: '2',
      placeholder: 'Write a mnemonic or reminder for next review...',
      style: { marginTop: '8px' },
    });
    noteBox.value = getNote(card.id) || '';
    noteBox.addEventListener('input', () => setNote(card.id, noteBox.value));
    noteDet.appendChild(noteBox);
    mainCard.appendChild(noteDet);
  }

  shell.appendChild(mainCard);

  // Related cards from connections field
  const conns = getConnections(card.id);
  if (conns.length) {
    const relCard = el('section', { class: 'card stack-sm', style: { padding: '16px 20px', marginTop: '16px' } });
    relCard.appendChild(el('h2', { style: { fontSize: 'var(--fs-sm)', fontWeight: '700', margin: '0', color: 'var(--ink-muted)' } }, 'Related cards'));
    const relRow = el('div', { class: 'related-row' });
    for (const c of conns) {
      relRow.appendChild(el('button', {
        type: 'button',
        class: 'chip',
        onClick: () => navigate('trainer', c.card.id, query),
      }, el('span', { class: 'badge badge-code', style: { fontSize: '10px' } }, c.card.moduleCode), el('span', {}, c.label || c.card.cleanTitle.slice(0, 26))));
    }
    relCard.appendChild(relRow);
    shell.appendChild(relCard);
  }

  // Previous / Next bottom nav bar
  const navBar = el('div', { class: 'trainer-nav-bar' });
  const prevBtn = el('button', {
    type: 'button',
    class: 'btn btn-ghost',
    disabled: deckIdx <= 0,
    onClick: () => goPrev(),
  }, icon('arrowLeft', { size: 17 }), el('span', {}, 'Previous'));
  const nextBtn = el('button', {
    type: 'button',
    class: 'btn btn-primary',
    disabled: deckIdx >= deck.length - 1,
    onClick: () => goNext(),
  }, el('span', {}, 'Next'), icon('arrowRight', { size: 17 }));

  navBar.appendChild(prevBtn);
  navBar.appendChild(el('span', { class: 'muted', style: { fontSize: 'var(--fs-xs)' } }, 'Shortcuts: ←/→ · Enter · H hint · Z undo · B bookmark'));
  navBar.appendChild(nextBtn);
  shell.appendChild(navBar);

  root.appendChild(shell);

  // Helpers
  function goCard(target) {
    if (!target) return;
    navigate('trainer', target.id, query);
  }
  function goPrev() {
    if (deckIdx > 0) goCard(deck[deckIdx - 1]);
  }
  function goNext() {
    if (deckIdx < deck.length - 1) goCard(deck[deckIdx + 1]);
  }
  function doToggleBookmark() {
    const active = toggleBookmark(card.id);
    bmBtn.setAttribute('aria-pressed', String(active));
    bmBtn.setAttribute('aria-label', active ? 'Remove bookmark' : 'Bookmark card');
    clear(bmBtn);
    bmBtn.appendChild(icon(active ? 'bookmarkFill' : 'bookmark', { size: 18 }));
    triggerAnim(bmBtn, 'anim-bookmark');
    playBookmark();
    showToast(active ? 'Bookmarked.' : 'Bookmark removed.', 'info', 1800);
    if (hooks.onStatsChange) hooks.onStatsChange();
  }

  // Timer tick
  if (prefs.timerMode !== 'hidden') {
    timerHandle = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      if (prefs.timerMode === 'up') {
        timerBadge.textContent = formatSec(elapsed);
      } else {
        const rem = Math.max(0, countdownSec - elapsed);
        timerBadge.textContent = formatSec(rem);
        if (rem === 0) {
          timerBadge.classList.add('badge-trap');
          clearInterval(timerHandle);
          timerHandle = null;
        }
      }
    }, 1000);
  }

  // Keyboard shortcuts
  const onKeyDown = (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.modal-backdrop.is-open, .drawer-backdrop.is-open')) return;

    if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
    else if (e.key === 'b' || e.key === 'B') { e.preventDefault(); doToggleBookmark(); }
    else if (e.key === 'h' || e.key === 'H') { if (builderCtrl?.nextHint) { e.preventDefault(); builderCtrl.nextHint(); } }
    else if (e.key === 'z' || e.key === 'Z') { if (builderCtrl?.undo) { e.preventDefault(); builderCtrl.undo(); } }
    else if (e.key === 'Enter' && builderCtrl?.check && tag !== 'button') { e.preventDefault(); builderCtrl.check(); }
  };
  document.addEventListener('keydown', onKeyDown);

  // Touch swipe navigation (NEVER trigger when starting inside a builder stage, canvas, input, or draggable)
  let touchStartX = null;
  let touchStartY = null;
  const onTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    if (e.target.closest('.builder-stage, canvas, input, textarea, select, [draggable="true"], .orbital-picker-row')) {
      touchStartX = null;
      return;
    }
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  };
  const onTouchEnd = (e) => {
    if (touchStartX === null || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    touchStartX = null;
    if (Math.abs(dx) > 76 && Math.abs(dy) < 42) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };
  shell.addEventListener('touchstart', onTouchStart, { passive: true });
  shell.addEventListener('touchend', onTouchEnd, { passive: true });

  return () => {
    if (timerHandle) clearInterval(timerHandle);
    document.removeEventListener('keydown', onKeyDown);
    shell.removeEventListener('touchstart', onTouchStart);
    shell.removeEventListener('touchend', onTouchEnd);
    if (builderCtrl && typeof builderCtrl.destroy === 'function') builderCtrl.destroy();
    if (labCtrl && typeof labCtrl.destroy === 'function') labCtrl.destroy();
  };
}
