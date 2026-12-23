/* ==========================================================================
   IChO Trap-First Trainer — Phase 2 Interactive Builder Orchestrator
   Exports:
     - mountInteraction(container, card, opts) -> { destroy } | null
     - hasValidInteraction(card) -> boolean
     - re-exports validateInteraction, selfCheckInteraction, checkPart, BUILDER_TYPES
   ========================================================================== */

import { el, clear, icon, announce } from '../utils.js';
import { getDraft, saveDraft, clearDraft } from '../storage.js';
import { playCorrect, playWrong, playTick } from '../sound.js';
import { triggerAnim, createCheckDrawSvg } from '../motion.js';
import { mathNode, createHistory, snapshotState } from './shared.js';
import {
  BUILDER_TYPES,
  checkPart,
  validateInteraction,
  selfCheckInteraction,
  answerToStudentState,
} from './checker.js';

import * as orbital from './orbital.js';
import * as structure from './structure.js';
import * as isomer from './isomer.js';
import * as balance from './balance.js';
import * as calculation from './calculation.js';
import * as ranking from './ranking.js';
import * as reason_chain from './reason_chain.js';
import * as compare_table from './compare_table.js';
import * as placement from './placement.js';
import * as process_flow from './process_flow.js';

export { BUILDER_TYPES, checkPart, validateInteraction, selfCheckInteraction, answerToStudentState };

const REGISTRY = {
  orbital,
  structure,
  isomer,
  balance,
  calculation,
  ranking,
  reason_chain,
  compare_table,
  placement,
  process_flow,
};

/** Return true if card carries a schema-valid interaction object. */
export function hasValidInteraction(card) {
  if (!card || !card.interaction) return false;
  return validateInteraction(card.interaction).ok;
}

/**
 * Mount the full multi-part interactive builder for a card.
 * opts:
 *   - previewMode (boolean): disables draft saving & scoring (used by admin.html)
 *   - onComplete ({ outcome: 'first_try'|'with_help'|'revealed', attempts }): fired once card resolves
 *   - onFallback (reason): fired if card has no valid interaction
 */
export function mountInteraction(container, card, opts = {}) {
  clear(container);
  const { previewMode = false, onComplete = null, onFallback = null } = opts;
  const inter = card?.interaction;

  if (!inter || !Array.isArray(inter.parts) || !inter.parts.length) {
    if (onFallback) onFallback('missing');
    return null;
  }

  const checkValid = validateInteraction(inter);
  if (!checkValid.ok) {
    if (onFallback) onFallback(checkValid.errors[0]?.reason || 'invalid');
    return null;
  }

  const parts = inter.parts;
  const saved = (!previewMode && card.id) ? getDraft(card.id) : null;
  const attemptSeed = saved?.attemptSeed || `${card.id}:${Date.now().toString(36)}`;

  let currentIdx = Math.min(parts.length - 1, Math.max(0, Number(saved?.currentIdx || 0)));
  const histories = parts.map(() => createHistory(40));
  const partStates = parts.map((p, idx) => {
    if (saved?.partStates?.[idx]) return saved.partStates[idx];
    return REGISTRY[p.type].createInitialState(p, `${attemptSeed}:p${idx}`);
  });
  const partMeta = parts.map((_, idx) => saved?.partMeta?.[idx] || {
    solved: false,
    revealed: false,
    attempts: 0,
    hintsShown: 0,
    checkedOnce: false,
    checkResult: null,
  });
  let completedEmitted = Boolean(saved?.completedEmitted);
  let destroyed = false;

  const shell = el('div', { class: 'builder-shell' });
  const stepperEl = el('div', { class: 'part-stepper', role: 'tablist', 'aria-label': 'Question parts' });
  const askEl = el('div', { class: 'builder-ask' });
  const stageEl = el('div', { class: 'builder-stage' });
  const feedbackEl = el('div', { 'aria-live': 'polite' });
  const hintBoxEl = el('div', { class: 'stack-sm' });
  const actionsEl = el('div', { class: 'builder-controls' });
  const solutionEl = el('div', { class: 'stack-sm' });

  if (parts.length > 1) shell.appendChild(stepperEl);
  shell.append(askEl, stageEl, actionsEl, feedbackEl, hintBoxEl, solutionEl);
  container.appendChild(shell);

  function persistDraft() {
    if (previewMode || !card.id) return;
    saveDraft(card.id, { attemptSeed, currentIdx, partStates, partMeta, completedEmitted });
  }

  function renderStepper() {
    if (parts.length <= 1) return;
    clear(stepperEl);
    parts.forEach((p, idx) => {
      const m = partMeta[idx];
      const cls = ['part-pill'];
      if (idx === currentIdx) cls.push('is-current');
      if (m.solved || m.revealed) cls.push('is-solved');
      stepperEl.appendChild(el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': idx === currentIdx ? 'true' : 'false',
        class: cls.join(' '),
        onClick: () => {
          currentIdx = idx;
          renderAll();
          persistDraft();
        },
      }, m.solved ? '✓ ' : m.revealed ? '○ ' : '', `Part ${idx + 1}: ${p.type.replace('_', ' ')}`));
    });
  }

  function computeOverallOutcome() {
    const anyRevealed = partMeta.some(m => m.revealed);
    if (anyRevealed) return 'revealed';
    const anyHelp = partMeta.some(m => m.hintsShown > 0 || m.attempts > 1);
    return anyHelp ? 'with_help' : 'first_try';
  }

  function maybeEmitComplete() {
    if (completedEmitted) return;
    const allDone = partMeta.every(m => m.solved || m.revealed);
    if (!allDone) return;
    completedEmitted = true;
    if (!previewMode && card.id) clearDraft(card.id);
    if (onComplete) {
      onComplete({
        outcome: computeOverallOutcome(),
        attempts: partMeta.reduce((acc, m) => acc + (m.attempts || 0), 0),
        hintsUsed: partMeta.reduce((acc, m) => acc + (m.hintsShown || 0), 0),
      });
    }
  }

  function renderSolutionIfReady() {
    clear(solutionEl);
    const curDone = partMeta[currentIdx].solved || partMeta[currentIdx].revealed;
    const allDone = partMeta.every(m => m.solved || m.revealed);
    if (!curDone) return;

    if (parts.length > 1 && !allDone) {
      const nextUnsolved = partMeta.findIndex((m, i) => i > currentIdx && !m.solved && !m.revealed);
      const fallbackIdx = nextUnsolved !== -1 ? nextUnsolved : partMeta.findIndex(m => !m.solved && !m.revealed);
      if (fallbackIdx !== -1) {
        solutionEl.appendChild(el('button', {
          type: 'button',
          class: 'btn btn-primary',
          onClick: () => { currentIdx = fallbackIdx; renderAll(); persistDraft(); },
        }, `Continue to Part ${fallbackIdx + 1} →`));
      }
      return;
    }

    // All parts complete — reveal full workedSolution + markScheme + trapWhy
    const box = el('div', { class: 'card stack-sm', style: { borderColor: 'var(--sage-border)', background: 'var(--surface-2)' } });
    box.appendChild(el('div', { class: 'row', style: { alignItems: 'center', gap: '8px' } },
      createCheckDrawSvg(),
      el('strong', { text: partMeta.some(m => m.revealed) ? 'Solution Revealed' : 'Worked Solution & Mark Scheme' }),
    ));
    if (card.workedSolution) {
      box.appendChild(el('div', { class: 'stack-sm' },
        el('span', { class: 'caption', text: 'Worked solution' }),
        mathNode(card.workedSolution, 'div'),
      ));
    }
    if (Array.isArray(card.markScheme) && card.markScheme.length) {
      const ul = el('ul', { class: 'stack-sm', style: { paddingLeft: '1.2rem', margin: '0' } });
      for (const pt of card.markScheme) ul.appendChild(mathNode(pt, 'li'));
      box.appendChild(el('div', { class: 'stack-sm' },
        el('span', { class: 'caption', text: 'Mark scheme points' }),
        ul,
      ));
    }
    if (card.trapWhy) {
      box.appendChild(el('div', { class: 'callout callout-trap stack-sm' },
        el('strong', { text: 'Why the trap fails' }),
        mathNode(card.trapWhy, 'div'),
      ));
    }
    solutionEl.appendChild(box);
  }

  function renderFeedbackAndHints() {
    clear(feedbackEl);
    clear(hintBoxEl);
    const part = parts[currentIdx];
    const meta = partMeta[currentIdx];

    if (meta.checkResult) {
      const res = meta.checkResult;
      const calloutCls = res.ok ? 'callout callout-sage' : 'callout callout-trap';
      const titleText = res.ok ? '✓ Correct' : (res.trapMessage ? '⚠ Trap triggered!' : '✕ Not quite yet');
      const box = el('div', { class: `${calloutCls} stack-sm` },
        el('strong', { text: titleText }),
        mathNode(res.feedback, 'div'),
      );
      if (!res.ok && res.details && res.details.length > 1) {
        const ul = el('ul', { style: { margin: '0', paddingLeft: '1.2rem' } });
        res.details.slice(0, 3).forEach(d => ul.appendChild(mathNode(d, 'li')));
        box.appendChild(ul);
      }
      feedbackEl.appendChild(box);
    }

    for (let h = 0; h < meta.hintsShown; h += 1) {
      const txt = part.hints?.[h];
      if (!txt) continue;
      hintBoxEl.appendChild(el('div', { class: 'callout callout-accent stack-sm' },
        el('strong', { text: `Hint ${h + 1} of ${part.hints.length}` }),
        mathNode(txt, 'div'),
      ));
    }
  }

  function renderActions() {
    clear(actionsEl);
    const part = parts[currentIdx];
    const meta = partMeta[currentIdx];
    const mod = REGISTRY[part.type];
    const canCheck = mod.hasInput(partStates[currentIdx], part) && !meta.solved && !meta.revealed;
    const totalHints = (part.hints || []).length;

    const checkBtn = el('button', {
      type: 'button',
      class: 'btn btn-primary',
      disabled: !canCheck,
      'data-builder-action': 'check',
      onClick: () => runCheck(checkBtn),
    }, icon('check', 16), ' Check');

    const undoBtn = el('button', {
      type: 'button',
      class: 'btn btn-ghost',
      disabled: !histories[currentIdx].canUndo() || meta.solved || meta.revealed,
      'data-builder-action': 'undo',
      onClick: () => {
        const prev = histories[currentIdx].pop();
        if (prev) {
          partStates[currentIdx] = prev;
          meta.checkResult = null;
          renderAll();
          persistDraft();
        }
      },
    }, 'Undo');

    const resetBtn = el('button', {
      type: 'button',
      class: 'btn btn-ghost',
      'data-builder-action': 'reset',
      onClick: () => {
        histories[currentIdx].clear();
        partStates[currentIdx] = mod.createInitialState(part, `${attemptSeed}:p${currentIdx}:r${Date.now()}`);
        meta.solved = false;
        meta.revealed = false;
        meta.checkResult = null;
        meta.checkedOnce = false;
        completedEmitted = false;
        renderAll();
        persistDraft();
      },
    }, 'Reset');

    const hintBtn = el('button', {
      type: 'button',
      class: 'btn btn-ghost',
      disabled: meta.hintsShown >= totalHints || meta.solved || meta.revealed,
      'data-builder-action': 'hint',
      onClick: () => {
        meta.hintsShown = Math.min(totalHints, meta.hintsShown + 1);
        playTick();
        renderFeedbackAndHints();
        renderActions();
        persistDraft();
      },
    }, meta.hintsShown >= totalHints ? 'All hints shown' : `Hint (${meta.hintsShown}/${totalHints})`);

    const revealBtn = el('button', {
      type: 'button',
      class: 'btn btn-ghost',
      disabled: meta.solved || meta.revealed,
      'data-builder-action': 'reveal',
      onClick: () => {
        partStates[currentIdx] = answerToStudentState(part);
        meta.revealed = true;
        meta.checkedOnce = true;
        meta.checkResult = { ok: true, rightKeys: [], wrongKeys: [], feedback: 'Showing the target answer.', trapMessage: null, details: [] };
        announce('Answer revealed.');
        renderAll();
        maybeEmitComplete();
        persistDraft();
      },
    }, 'Reveal');

    actionsEl.append(checkBtn, undoBtn, resetBtn, hintBtn, revealBtn);
  }

  function runCheck(checkBtn) {
    const part = parts[currentIdx];
    const meta = partMeta[currentIdx];
    const st = partStates[currentIdx];
    checkBtn.disabled = true;
    checkBtn.textContent = 'Checking…';

    setTimeout(() => {
      if (destroyed) return;
      const res = checkPart(part, st);
      meta.attempts += 1;
      meta.checkedOnce = true;
      meta.checkResult = res;

      if (res.ok) {
        meta.solved = true;
        playCorrect();
        announce(`Part ${currentIdx + 1} correct.`);
        renderAll();
        triggerAnim(stageEl, 'anim-pop');
        maybeEmitComplete();
      } else {
        playWrong();
        announce(`Not correct. ${res.feedback}`);
        renderAll();
        triggerAnim(feedbackEl, 'anim-shake');
      }
      persistDraft();
    }, 110);
  }

  function renderStage() {
    const part = parts[currentIdx];
    const meta = partMeta[currentIdx];
    const mod = REGISTRY[part.type];

    clear(askEl);
    askEl.appendChild(mathNode(part.ask));

    mod.render(stageEl, part, partStates[currentIdx], {
      checkResult: meta.checkResult,
      checkedOnce: meta.checkedOnce,
      attemptSeed: `${attemptSeed}:p${currentIdx}`,
      onMutate: (mutator, mOpts = {}) => {
        const { silent = false, recordUndo = true } = mOpts;
        if (meta.solved || meta.revealed) return;
        if (recordUndo) histories[currentIdx].push(partStates[currentIdx]);
        mutator(partStates[currentIdx]);
        // Clear stale red/green check marks once the student edits their answer
        if (meta.checkResult) meta.checkResult = null;
        if (!silent) {
          playTick();
          renderStage();
          renderFeedbackAndHints();
        }
        renderActions();
        persistDraft();
      },
    });
  }

  function renderAll() {
    renderStepper();
    renderStage();
    renderActions();
    renderFeedbackAndHints();
    renderSolutionIfReady();
  }

  renderAll();

  return {
    destroy() {
      destroyed = true;
      clear(container);
    },
  };
}
