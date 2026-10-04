/**
 * Short, soft sound effects synthesized with the Web Audio API: no audio files to download.
 * Muting is a per-device preference kept in local storage.
 *
 * @packageDocumentation
 */

import { useSyncExternalStore } from 'react';

const MUTED_KEY = 'nivela.muted';
const CHANGE_EVENT = 'nivela:sound';

let context: AudioContext | null = null;
let muted = readMuted();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    return context;
  } catch {
    return null;
  }
}

/** Plays one soft note with a quick attack and exponential release. */
function note(frequency: number, start: number, duration: number, type: OscillatorType = 'sine', volume = 0.12) {
  const ctx = audio();
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, t);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

/** Sound effects of the app. */
export const sound = {
  tap: () => note(660, 0, 0.08, 'sine', 0.06),
  correct: () => {
    note(523.25, 0, 0.18, 'triangle');
    note(659.25, 0.09, 0.18, 'triangle');
    note(783.99, 0.18, 0.3, 'triangle');
  },
  partial: () => {
    note(587.33, 0, 0.18, 'triangle');
    note(659.25, 0.12, 0.28, 'triangle');
  },
  incorrect: () => {
    note(392, 0, 0.22, 'sine', 0.09);
    note(329.63, 0.14, 0.32, 'sine', 0.09);
  },
  levelUp: () => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, i * 0.1, 0.35, 'triangle'));
    note(1568, 0.45, 0.5, 'sine', 0.05);
  },
};

export function setMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem(MUTED_KEY, String(value));
  } catch {
    // Storage unavailable: the preference lasts for this tab only.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Current mute preference, re-rendering when it changes. */
export function useMuted(): boolean {
  return useSyncExternalStore(
    (callback) => {
      window.addEventListener(CHANGE_EVENT, callback);
      return () => window.removeEventListener(CHANGE_EVENT, callback);
    },
    () => muted,
  );
}
