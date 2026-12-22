/* ==========================================================================
   IChO Trap-First Trainer — Card Deck View (Phase 1, 4, 5)
   Debounced 150 ms search that NEVER loses focus (redraws results only!),
   combinable filters with one-tap clear, retry mistakes, 5-box Leitner due
   today queue, Exam Mode launcher, and subunit fanned stacks.
   ========================================================================== */

import { el, clear, icon, debounce, highlightMatches, shuffle } from '../utils.js';
import { renderMathText } from '../math.js';
import { getUnits, getSubunits, filterCards, getStats } from '../data.js';
import { getProgressMap, getBookmarkSet, getDueCardIds, getReviewRecord, getPrefs, updatePrefs } from '../storage.js';
import { navigate } from '../router.js';
import { dissolveClear, initTiltCards } from '../motion.js';

export function renderDeck(root, initialQuery = {}, hooks = {}) {
  clear(root);

  const prefs = getPrefs();
  const state = {
    query: initialQuery.q || '',
    unit: initialQuery.unit || 'all',
    subunit: initialQuery.subunit || 'all',
    status: initialQuery.status || 'all',
    onlyBookmarked: initialQuery.bookmarked === '1',
    onlyDue: initialQuery.due === '1',
    onlyInteractive: initialQuery.interactive === '1',
    showBeyondSyllabus: prefs.showBeyondSyllabus,
    viewMode: 'stacks', // 'stacks' | 'grid'
  };

  const page = el('div', { class: 'container stack', style: { gap: '20px', paddingBottom: '44px' } });

  // Header
  const head = el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '12px' } });
  head.appendChild(el('div', {},
    el('h1', { style: { fontSize: 'var(--fs-xl)', fontWeight: '800', margin: '0', letterSpacing: '-0.02em' } }, 'Card Deck'),
    el('p', { class: 'muted', style: { margin: '4px 0 0', fontSize: 'var(--fs-sm)' } }, 'Filter, search, review due cards, or launch a timed exam.')
  ));
  const modeBtns = el('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } });
  const statsNow = getStats(getProgressMap(), getBookmarkSet(), new Set(getDueCardIds()));

  modeBtns.appendChild(el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm',
    disabled: statsNow.overall.due === 0,
    onClick: () => {
      const due = getDueCardIds();
      if (due.length) navigate('trainer', due[0], { mode: 'due' });
    },
  }, icon('clock', { size: 15 }), el('span', {}, `Due today (${statsNow.overall.due})`)));

  const missedCount = statsNow.overall.trapped + statsNow.overall.review;
  modeBtns.appendChild(el('button', {
    type: 'button',
    class: 'btn btn-trap btn-sm',
    disabled: missedCount === 0,
    onClick: () => {
      const pMap = getProgressMap();
      const first = Object.keys(pMap).find(id => pMap[id]?.status === 'trapped' || pMap[id]?.status === 'review');
      if (first) navigate('trainer', first, { mode: 'mistakes' });
    },
  }, icon('alert', { size: 15 }), el('span', {}, `Retry mistakes (${missedCount})`)));

  modeBtns.appendChild(el('button', {
    type: 'button',
    class: 'btn btn-primary btn-sm',
    onClick: () => { if (hooks.onOpenExam) hooks.onOpenExam(); },
  }, icon('timer', { size: 15 }), el('span', {}, 'Exam mode')));

  head.appendChild(modeBtns);
  page.appendChild(head);

  // Persistent controls (NEVER redrawn when typing — fixes focus loss!)
  const controls = el('div', { class: 'card deck-controls stack-sm', style: { padding: '16px' } });

  const searchRow = el('div', { class: 'row', style: { gap: '10px', flexWrap: 'wrap' } });
  const searchWrap = el('div', { class: 'search-wrap', style: { flex: '1', minWidth: '220px' } });
  const searchIcon = el('span', { class: 'search-icon', 'aria-hidden': 'true' }, icon('search', { size: 16 }));
  const searchInput = el('input', {
    type: 'search',
    class: 'input',
    value: state.query,
    placeholder: 'Search cards, traps, formulas, codes (e.g. 2.4.2, HCN, inert pair)...',
    'aria-label': 'Search cards',
  });
  const clearBtn = el('button', {
    type: 'button',
    class: `search-clear-btn${state.query ? '' : ' hidden'}`,
    'aria-label': 'Clear search',
    onClick: () => {
      dissolveClear(searchInput, () => {
        searchInput.value = '';
        state.query = '';
        clearBtn.classList.add('hidden');
        renderResults();
        searchInput.focus();
      });
    },
  }, icon('x', { size: 15 }));
  searchWrap.appendChild(searchIcon);
  searchWrap.appendChild(searchInput);
  searchWrap.appendChild(clearBtn);
  searchRow.appendChild(searchWrap);

  const unitSel = el('select', { class: 'input', 'aria-label': 'Filter by unit', style: { width: 'auto', minHeight: '44px' } },
    el('option', { value: 'all' }, 'All Units')
  );
  for (const u of getUnits()) unitSel.appendChild(el('option', { value: u.id }, u.id));
  unitSel.value = state.unit;

  const subSel = el('select', { class: 'input', 'aria-label': 'Filter by subunit', style: { width: 'auto', minHeight: '44px', maxWidth: '200px' } });
  const populateSubunits = () => {
    clear(subSel);
    subSel.appendChild(el('option', { value: 'all' }, 'All Subunits'));
    for (const s of getSubunits(state.unit)) {
      subSel.appendChild(el('option', { value: s.code }, `${s.code} · ${s.title.slice(0, 26)}`));
    }
    subSel.value = state.subunit;
  };
  populateSubunits();

  const statusSel = el('select', { class: 'input', 'aria-label': 'Filter by status', style: { width: 'auto', minHeight: '44px' } },
    el('option', { value: 'all' }, 'Any status'),
    el('option', { value: 'new' }, 'New'),
    el('option', { value: 'trapped' }, 'Missed / trapped'),
    el('option', { value: 'review' }, 'Needs review'),
    el('option', { value: 'mastered' }, 'Solved / mastered')
  );
  statusSel.value = state.status;

  const orderSel = el('select', { class: 'input', 'aria-label': 'Card order', style: { width: 'auto', minHeight: '44px' } },
    el('option', { value: 'syllabus' }, 'Order: Syllabus'),
    el('option', { value: 'weakest' }, 'Order: Weakest first'),
    el('option', { value: 'shuffled' }, 'Order: Shuffled')
  );
  orderSel.value = prefs.order;

  searchRow.appendChild(unitSel);
  searchRow.appendChild(subSel);
  searchRow.appendChild(statusSel);
  searchRow.appendChild(orderSel);
  controls.appendChild(searchRow);

  // Chip toggles + clear filters
  const chipRow = el('div', { class: 'filter-row' });
  const bmChip = el('button', { type: 'button', class: `chip${state.onlyBookmarked ? ' is-active' : ''}`, 'aria-pressed': String(state.onlyBookmarked) }, icon('bookmark', { size: 14 }), 'Bookmarked');
  const dueChip = el('button', { type: 'button', class: `chip${state.onlyDue ? ' is-active' : ''}`, 'aria-pressed': String(state.onlyDue) }, icon('clock', { size: 14 }), 'Due today');
  const intChip = el('button', { type: 'button', class: `chip${state.onlyInteractive ? ' is-active' : ''}`, 'aria-pressed': String(state.onlyInteractive) }, icon('sparkle', { size: 14 }), 'Interactive');
  const beyondChip = el('button', { type: 'button', class: `chip${state.showBeyondSyllabus ? ' is-active' : ''}`, 'aria-pressed': String(state.showBeyondSyllabus) }, 'Include beyond syllabus');
  const viewChip = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, icon('grid', { size: 14 }), 'Flat grid');
  const countBadge = el('span', { class: 'badge badge-code', 'aria-live': 'polite' }, '');
  const clearFiltersBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm hidden' }, icon('x', { size: 14 }), 'Clear filters');

  chipRow.appendChild(bmChip);
  chipRow.appendChild(dueChip);
  chipRow.appendChild(intChip);
  chipRow.appendChild(beyondChip);
  chipRow.appendChild(viewChip);
  chipRow.appendChild(countBadge);
  chipRow.appendChild(clearFiltersBtn);
  controls.appendChild(chipRow);
  page.appendChild(controls);

  // Results container (ONLY THIS is redrawn on filter/search!)
  const resultsEl = el('div', { class: 'stack', style: { gap: '16px' }, 'aria-live': 'polite' });
  page.appendChild(resultsEl);
  root.appendChild(page);

  let cleanupTilt = () => {};

  function activeFilterCount() {
    let n = 0;
    if (state.query.trim()) n += 1;
    if (state.unit !== 'all') n += 1;
    if (state.subunit !== 'all') n += 1;
    if (state.status !== 'all') n += 1;
    if (state.onlyBookmarked) n += 1;
    if (state.onlyDue) n += 1;
    if (state.onlyInteractive) n += 1;
    if (!state.showBeyondSyllabus) n += 1;
    return n;
  }

  function renderResults() {
    cleanupTilt();
    clear(resultsEl);

    const progressMap = getProgressMap();
    const bookmarkSet = getBookmarkSet();
    const dueSet = new Set(getDueCardIds());

    let cards = filterCards({
      unit: state.unit,
      subunit: state.subunit,
      status: state.status,
      showBeyondSyllabus: state.showBeyondSyllabus,
      onlyBookmarked: state.onlyBookmarked,
      onlyDue: state.onlyDue,
      onlyInteractive: state.onlyInteractive,
      query: state.query,
    }, progressMap, bookmarkSet, dueSet);

    const curOrder = orderSel.value;
    if (curOrder === 'shuffled') cards = shuffle(cards, 'deck-view');
    else if (curOrder === 'weakest') {
      const rank = (c) => ({ trapped: 0, review: 1, new: 2, mastered: 3 }[progressMap[c.id]?.status || 'new'] ?? 2);
      cards.sort((a, b) => rank(a) - rank(b));
    }

    const af = activeFilterCount();
    countBadge.textContent = `${cards.length} card${cards.length === 1 ? '' : 's'}${af ? ` · ${af} filter${af === 1 ? '' : 's'}` : ''}`;
    clearFiltersBtn.classList.toggle('hidden', af === 0);

    if (!cards.length) {
      resultsEl.appendChild(el('div', { class: 'card', style: { padding: '28px', textAlign: 'center' } },
        el('h3', { style: { margin: '0 0 6px' } }, 'No cards match those filters'),
        el('p', { class: 'muted', style: { margin: '0 0 14px', fontSize: 'var(--fs-sm)' } }, 'Clear filters or try a broader search word.'),
        el('button', { type: 'button', class: 'btn btn-primary btn-sm', onClick: () => clearFiltersBtn.click() }, 'Clear all filters')
      ));
      return;
    }

    // Group into fanned subunit stacks when in stack mode and no text query
    if (state.viewMode === 'stacks' && !state.query.trim()) {
      const bySub = new Map();
      for (const c of cards) {
        if (!bySub.has(c.subunitCode)) bySub.set(c.subunitCode, []);
        bySub.get(c.subunitCode).push(c);
      }
      const grid = el('div', { class: 'deck-grid' });
      for (const [subCode, items] of bySub.entries()) {
        const mastered = items.filter(c => progressMap[c.id]?.status === 'mastered').length;
        const trapped = items.filter(c => progressMap[c.id]?.status === 'trapped').length;
        const first = items[0];
        const stackCard = el('button', {
          type: 'button',
          class: 'deck-card subunit-stack tilt-card',
          style: { textAlign: 'left', width: '100%' },
          onClick: () => navigate('trainer', first.id, { subunit: subCode }),
        },
          el('div', { class: 'row-between', style: { width: '100%', gap: '8px' } },
            el('span', { class: 'badge badge-code' }, subCode),
            el('span', { class: 'muted', style: { fontSize: 'var(--fs-xs)', fontWeight: '600' } }, `${items.length} cards`)
          ),
          el('div', { style: { fontSize: 'var(--fs-sm)', fontWeight: '700', color: 'var(--ink)', margin: '8px 0 4px' } },
            renderMathText(first.cleanTitle.split(':')[0])
          ),
          el('div', { class: 'progress-bar', style: { margin: '8px 0' } },
            el('div', { class: 'progress-bar-fill', style: { width: `${Math.round((mastered / items.length) * 100)}%` } })
          ),
          el('div', { class: 'deck-card-footer' },
            el('span', { class: 'muted', style: { fontSize: 'var(--fs-xs)' } }, `${mastered}/${items.length} mastered`),
            trapped ? el('span', { class: 'badge badge-trap', style: { fontSize: '10px' } }, `${trapped} trapped`)
              : items.some(x => x.interaction) ? el('span', { class: 'badge badge-accent', style: { fontSize: '10px' } }, 'Interactive') : null
          )
        );
        grid.appendChild(stackCard);
      }
      resultsEl.appendChild(grid);
    } else {
      const grid = el('div', { class: 'deck-grid' });
      for (const c of cards.slice(0, 120)) {
        const st = progressMap[c.id]?.status || 'new';
        const rev = getReviewRecord(c.id);
        const cardBtn = el('button', {
          type: 'button',
          class: 'deck-card tilt-card',
          style: { textAlign: 'left', width: '100%' },
          onClick: () => navigate('trainer', c.id),
        },
          el('div', { class: 'row-between', style: { width: '100%', gap: '6px' } },
            el('span', { class: 'badge badge-code' }, highlightMatches(c.moduleCode, state.query)),
            st === 'mastered' ? el('span', { class: 'badge badge-sage' }, icon('check', { size: 11 }), 'Solved')
              : st === 'trapped' ? el('span', { class: 'badge badge-trap' }, icon('alert', { size: 11 }), 'Trapped')
              : st === 'review' ? el('span', { class: 'badge badge-warn' }, 'Review')
              : el('span', { class: 'badge' }, 'New')
          ),
          el('div', { style: { fontSize: 'var(--fs-sm)', fontWeight: '700', color: 'var(--ink)', marginTop: '6px' } },
            state.query.trim() ? highlightMatches(c.cleanTitle, state.query) : renderMathText(c.cleanTitle)
          ),
          el('div', { class: 'muted', style: { fontSize: 'var(--fs-xs)', marginTop: '6px', display: '-webkit-box', WebkitLineClamp: '2', WebkitBoxOrient: 'vertical', overflow: 'hidden' } },
            state.query.trim() ? highlightMatches(c.prompt.slice(0, 120), state.query) : renderMathText(c.prompt.slice(0, 110))
          ),
          el('div', { class: 'deck-card-footer' },
            el('span', { class: 'muted', style: { fontSize: '11px' } }, `Box ${rev.box || 1}${rev.dueDate ? ` · due ${rev.dueDate}` : ''}`),
            bookmarkSet.has(c.id) ? icon('bookmarkFill', { size: 14 }) : (c.interactionSource === 'sample' ? el('span', { class: 'badge badge-accent', style: { fontSize: '10px' } }, 'Sample') : null)
          )
        );
        grid.appendChild(cardBtn);
      }
      resultsEl.appendChild(grid);
      if (cards.length > 120) {
        resultsEl.appendChild(el('p', { class: 'caption', style: { textAlign: 'center' } }, `Showing first 120 of ${cards.length} matching cards. Narrow filters to view the rest.`));
      }
    }

    cleanupTilt = initTiltCards(resultsEl);
  }

  // Wire inputs (debounced 150 ms search)
  const debouncedSearch = debounce(() => renderResults(), 150);
  searchInput.addEventListener('input', () => {
    state.query = searchInput.value;
    clearBtn.classList.toggle('hidden', !state.query);
    debouncedSearch();
  });
  unitSel.addEventListener('change', () => {
    state.unit = unitSel.value;
    state.subunit = 'all';
    populateSubunits();
    renderResults();
  });
  subSel.addEventListener('change', () => {
    state.subunit = subSel.value;
    renderResults();
  });
  statusSel.addEventListener('change', () => {
    state.status = statusSel.value;
    renderResults();
  });
  orderSel.addEventListener('change', () => {
    updatePrefs({ order: orderSel.value });
    renderResults();
  });

  const bindToggle = (btn, key, onToggle) => {
    btn.addEventListener('click', () => {
      state[key] = !state[key];
      btn.classList.toggle('is-active', state[key]);
      btn.setAttribute('aria-pressed', String(state[key]));
      if (onToggle) onToggle(state[key]);
      renderResults();
    });
  };
  bindToggle(bmChip, 'onlyBookmarked');
  bindToggle(dueChip, 'onlyDue');
  bindToggle(intChip, 'onlyInteractive');
  bindToggle(beyondChip, 'showBeyondSyllabus', (v) => updatePrefs({ showBeyondSyllabus: v }));

  viewChip.addEventListener('click', () => {
    state.viewMode = state.viewMode === 'stacks' ? 'grid' : 'stacks';
    const isGrid = state.viewMode === 'grid';
    viewChip.classList.toggle('is-active', isGrid);
    viewChip.setAttribute('aria-pressed', String(isGrid));
    clear(viewChip);
    viewChip.appendChild(icon(isGrid ? 'layers' : 'grid', { size: 14 }));
    viewChip.appendChild(el('span', {}, isGrid ? 'Stacks view' : 'Flat grid'));
    renderResults();
  });

  clearFiltersBtn.addEventListener('click', () => {
    state.query = '';
    state.unit = 'all';
    state.subunit = 'all';
    state.status = 'all';
    state.onlyBookmarked = false;
    state.onlyDue = false;
    state.onlyInteractive = false;
    state.showBeyondSyllabus = true;
    searchInput.value = '';
    clearBtn.classList.add('hidden');
    unitSel.value = 'all';
    populateSubunits();
    statusSel.value = 'all';
    for (const [b, on] of [[bmChip, false], [dueChip, false], [intChip, false], [beyondChip, true]]) {
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    renderResults();
  });

  renderResults();

  return () => cleanupTilt();
}
