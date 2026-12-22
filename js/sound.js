/* ==========================================================================
   IChO Trap-First Trainer — Optional Synthesized Web Audio Feedback
   Zero external audio files; off by default; unlocks lazily on user gesture.
   ========================================================================== */

import { getPrefs, updatePrefs } from './storage.js';

let audioCtx = null;

function ensureCtx() {
  if (!getPrefs().sound) return null;
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) {
    try { audioCtx = new AC(); } catch (_) { return null; }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, { dur = 0.08, type = 'sine', gain = 0.055, delay = 0, slideTo = null } = {}) {
  const ctx = ensureCtx();
  if (!ctx) return;
  const vol = Number(getPrefs().soundVolume ?? 0.7);
  const scaledGain = Math.max(0.0001, gain * Math.min(1, Math.max(0, vol)));
  if (vol <= 0.001) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);

  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(scaledGain, now + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

export function playTick() {
  tone(640, { dur: 0.04, type: 'triangle', gain: 0.035, slideTo: 520 });
}

export function playCorrect() {
  tone(523.25, { dur: 0.11, type: 'sine', gain: 0.06, delay: 0 });
  tone(659.25, { dur: 0.16, type: 'sine', gain: 0.06, delay: 0.075 });
}

export function playWrong() {
  tone(220, { dur: 0.1, type: 'triangle', gain: 0.055, delay: 0, slideTo: 185 });
  tone(175, { dur: 0.14, type: 'triangle', gain: 0.05, delay: 0.095, slideTo: 155 });
}

export function playBookmark() {
  tone(587.33, { dur: 0.06, type: 'sine', gain: 0.045, delay: 0 });
  tone(880, { dur: 0.09, type: 'sine', gain: 0.04, delay: 0.055 });
}

export function playMilestone() {
  tone(523.25, { dur: 0.12, type: 'sine', gain: 0.06, delay: 0 });
  tone(659.25, { dur: 0.12, type: 'sine', gain: 0.06, delay: 0.08 });
  tone(783.99, { dur: 0.14, type: 'sine', gain: 0.06, delay: 0.16 });
  tone(1046.5, { dur: 0.24, type: 'sine', gain: 0.055, delay: 0.24 });
}

export function setSoundEnabled(enabled) {
  updatePrefs({ sound: Boolean(enabled) });
  if (enabled) playTick();
}
