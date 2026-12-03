/**
 * Sound of the app, synthesized with the Web Audio API: no audio files to download.
 *
 * - **Effects**: short, soft notes for taps, results and the room's moments.
 * - **Music**: a calm generative loop (pentatonic, slow, quiet) that plays in menus and on the
 *   room's projected screen, dips while someone writes and stays off on participants' phones.
 *
 * Both are per-device preferences kept in local storage, switched separately.
 *
 * @packageDocumentation
 */

import { useEffect, useSyncExternalStore } from 'react';

const EFFECTS_OFF_KEY = 'nivela.muted';
const MUSIC_OFF_KEY = 'nivela.music.off';
const CHANGE_EVENT = 'nivela:sound';

let context: AudioContext | null = null;
let effectsOff = readFlag(EFFECTS_OFF_KEY);
let musicOff = readFlag(MUSIC_OFF_KEY);

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Storage unavailable: the preference lasts for this tab only.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function audioContext(): AudioContext | null {
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    return context;
  } catch {
    return null;
  }
}

/** Plays one soft note with a quick attack and exponential release. */
function note(
  frequency: number,
  start: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.12,
  destination?: AudioNode,
) {
  const ctx = destination ? context : effectsOff ? null : audioContext();
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, t);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.015, duration / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(destination ?? ctx.destination);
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
  /** Someone joined the room. */
  join: () => {
    note(880, 0, 0.09, 'sine', 0.05);
    note(1174.66, 0.06, 0.12, 'sine', 0.04);
  },
  /** The group's answers appear. */
  reveal: () => [392, 493.88, 587.33, 783.99].forEach((f, i) => note(f, i * 0.07, 0.5, 'sine', 0.07)),
  /** The round's results appear. */
  results: () => {
    note(659.25, 0, 0.3, 'triangle', 0.08);
    note(987.77, 0.12, 0.45, 'triangle', 0.06);
  },
  /** One of the last seconds of a timed turn. */
  tick: () => note(1320, 0, 0.05, 'square', 0.025),
  /** A timed turn ran out. */
  timeUp: () => {
    note(523.25, 0, 0.25, 'triangle', 0.08);
    note(392, 0.15, 0.4, 'triangle', 0.08);
  },
};

// ------------------------------------------------------------------ music

/** C major pentatonic across two octaves: any sequence of these notes sounds calm. */
const SCALE = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99, 880];
/** Soft chords (indexes into SCALE) that change every few bars. */
const CHORDS = [
  [0, 2, 4],
  [3, 5, 7],
  [4, 6, 8],
  [1, 3, 5],
];
const BEAT_SECONDS = 0.75;
const MUSIC_VOLUME = 0.055;

export type MusicScene = 'play' | 'duck' | 'off';

let scene: MusicScene = 'off';
let musicGain: GainNode | null = null;
let scheduler: ReturnType<typeof setInterval> | null = null;
let nextBeat = 0;
let beat = 0;
let melody = 4;
let unlocked = false;

function musicTarget(): number {
  if (musicOff || scene === 'off' || !unlocked) return 0;
  return scene === 'duck' ? MUSIC_VOLUME * 0.35 : MUSIC_VOLUME;
}

/** Fades the music towards the volume the current scene and preference ask for. */
function updateMusic() {
  const target = musicTarget();
  if (target === 0 && !musicGain) return;
  const ctx = audioContext();
  if (!ctx) return;
  if (!musicGain) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    musicGain = ctx.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(filter).connect(ctx.destination);
  }
  musicGain.gain.cancelScheduledValues(ctx.currentTime);
  musicGain.gain.setTargetAtTime(target, ctx.currentTime, 0.8);

  if (target > 0 && !scheduler) {
    nextBeat = ctx.currentTime + 0.1;
    scheduler = setInterval(scheduleAhead, 200);
  } else if (target === 0 && scheduler) {
    // Let the fade finish before stopping the notes.
    setTimeout(() => {
      if (musicTarget() === 0 && scheduler) {
        clearInterval(scheduler);
        scheduler = null;
      }
    }, 3000);
  }
}

/** Schedules the beats of the next second: a soft pad on each bar and a wandering melody. */
function scheduleAhead() {
  const ctx = context;
  if (!ctx || !musicGain) return;
  while (nextBeat < ctx.currentTime + 1) {
    const start = nextBeat - ctx.currentTime;
    if (beat % 8 === 0) {
      const chord = CHORDS[Math.floor(beat / 8) % CHORDS.length]!;
      chord.forEach((i) => note(SCALE[i]! / 2, start, BEAT_SECONDS * 8, 'sine', 0.35, musicGain!));
    }
    // A note on most beats, moving a step or two along the scale so the melody never jumps.
    if (Math.random() < 0.7) {
      melody = Math.min(SCALE.length - 1, Math.max(0, melody + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]!));
      note(SCALE[melody]!, start, BEAT_SECONDS * 2.5, 'triangle', 0.22, musicGain);
    }
    nextBeat += BEAT_SECONDS;
    beat++;
  }
}

// Browsers only allow audio after a user gesture: the music starts on the first tap or key.
if (typeof window !== 'undefined') {
  const unlock = () => {
    unlocked = true;
    updateMusic();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  // Silence when the tab is hidden; resume when it comes back.
  document.addEventListener('visibilitychange', () => {
    if (!context) return;
    if (document.hidden) void context.suspend();
    else if (unlocked) void context.resume();
  });
}

/**
 * Sets what the music does on the current screen: `play` in menus, `duck` (quieter) while the
 * projected room waits for answers, `off` where people concentrate or on participants' phones.
 */
export function useMusicScene(next: MusicScene) {
  useEffect(() => {
    scene = next;
    updateMusic();
    return () => {
      scene = 'off';
      // The next screen sets its own scene right after; fading out only if it does not.
      setTimeout(updateMusic, 50);
    };
  }, [next]);
}

// ------------------------------------------------------------------ preferences

export function setEffectsOff(value: boolean) {
  effectsOff = value;
  writeFlag(EFFECTS_OFF_KEY, value);
}

export function setMusicOff(value: boolean) {
  musicOff = value;
  writeFlag(MUSIC_OFF_KEY, value);
  if (!value) unlocked = true;
  updateMusic();
}

function subscribe(callback: () => void) {
  window.addEventListener(CHANGE_EVENT, callback);
  return () => window.removeEventListener(CHANGE_EVENT, callback);
}

/** Current sound preferences, re-rendering when they change. */
export function useSoundPrefs(): { effectsOff: boolean; musicOff: boolean } {
  const effects = useSyncExternalStore(subscribe, () => effectsOff);
  const music = useSyncExternalStore(subscribe, () => musicOff);
  return { effectsOff: effects, musicOff: music };
}
