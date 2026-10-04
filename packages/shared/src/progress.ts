import { LEVELS, PASSING_SCORE, type Level } from './constants.js';

/** The three states of a level on the map (HU-08). */
export type LevelStatus = 'locked' | 'available' | 'completed';

/** Best result of a student on one level (HU-09). */
export type LevelProgress = {
  level: Level;
  completed: boolean;
  bestScore: number | null;
  sessionCount: number;
};

export type LevelOnMap = LevelProgress & { status: LevelStatus };

/**
 * Builds the level map. A level unlocks when the previous one is completed (HU-08);
 * the placement test (HU-06) directly unlocks everything up to the assigned level.
 */
export function buildLevelMap(placementLevel: Level | null, progress: LevelProgress[]): LevelOnMap[] {
  const byLevel = new Map(progress.map((p) => [p.level, p]));
  const highestCompleted = Math.max(0, ...progress.filter((p) => p.completed).map((p) => p.level));
  const highestUnlocked = Math.max(placementLevel ?? 1, highestCompleted + 1);

  return LEVELS.map((level) => {
    const p = byLevel.get(level) ?? { level, completed: false, bestScore: null, sessionCount: 0 };
    const status: LevelStatus = p.completed ? 'completed' : level <= highestUnlocked ? 'available' : 'locked';
    return { ...p, status };
  });
}

/** The level that must be completed to unlock `level` (HU-08, scenario 3). */
export function requiredLevelFor(level: Level): Level | null {
  return level > 1 ? ((level - 1) as Level) : null;
}

export function isSessionPassed(average: number): boolean {
  return average >= PASSING_SCORE;
}

/** Applies a finished session to the level progress, keeping the best score (HU-09). */
export function applySession(previous: LevelProgress, sessionAverage: number): LevelProgress {
  return {
    level: previous.level,
    sessionCount: previous.sessionCount + 1,
    bestScore: previous.bestScore === null ? sessionAverage : Math.max(previous.bestScore, sessionAverage),
    completed: previous.completed || isSessionPassed(sessionAverage),
  };
}

/**
 * Picks the exercises of a session, preferring those the student has not seen (HU-09, scenario 3).
 * When there are not enough unseen exercises, the ones seen longest ago are reused first.
 *
 * @param seen - Exercise ids already answered, ordered from oldest to newest. May contain repeats.
 * @param random - Random source in [0, 1); injectable for tests.
 */
export function pickExercises(available: string[], seen: string[], count: number, random: () => number = Math.random): string[] {
  const seenSet = new Set(seen);
  const unseen = shuffle(available.filter((id) => !seenSet.has(id)), random);
  const availableSet = new Set(available);
  // Deduplicate keeping each id's last appearance, so the order reflects when it was last seen.
  const byLastSeen = [...new Set([...seen].reverse())].reverse();
  const reusable = byLastSeen.filter((id) => availableSet.has(id));
  return [...unseen, ...reusable].slice(0, count);
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export function average(scores: number[]): number {
  if (scores.length === 0) return 0;
  return Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length);
}
