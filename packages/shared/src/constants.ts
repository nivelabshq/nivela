/**
 * Product parameters. Changing a value here changes it in both the API and the web app.
 *
 * @packageDocumentation
 */

/** Worlds available in the product. One world per competency of the admission exam. */
export const WORLDS = ['verbal_reasoning', 'science', 'math'] as const;
export type World = (typeof WORLDS)[number];

/** Levels inside a world, from easiest to hardest. */
export const LEVELS = [1, 2, 3, 4] as const;
export type Level = (typeof LEVELS)[number];
export const MIN_LEVEL: Level = 1;
export const MAX_LEVEL: Level = 4;

/**
 * Educational stage each level stands for, the same in every world. It gives the student a
 * reference for how hard a question is. It describes the question, never the student:
 * "una pregunta de nivel preuniversitario", not "eres preuniversitario".
 */
export const LEVEL_STAGE: Record<Level, string> = {
  1: '5to de secundaria',
  2: 'Preuniversitario',
  3: 'Admisión exigente',
  4: 'Universidad, primeros ciclos',
};

/** World name as shown to students. */
export const WORLD_NAME: Record<World, string> = {
  verbal_reasoning: 'Razonamiento verbal',
  science: 'Ciencias',
  math: 'Razonamiento matemático',
};

/** Prefix of the exercise ids of each world, e.g. `vr-l1-03`. */
export const WORLD_ID_PREFIX: Record<World, string> = {
  verbal_reasoning: 'vr',
  science: 'sc',
  math: 'ma',
};

/** Characters a student can pick as avatar. */
export const AVATARS = ['cat', 'dog', 'rabbit'] as const;
export type Avatar = (typeof AVATARS)[number];

/** Avatar name as shown to students. */
export const AVATAR_NAME: Record<Avatar, string> = {
  cat: 'Gato',
  dog: 'Perro',
  rabbit: 'Conejo',
};

/** Minimum session average to complete a level (HU-08). */
export const PASSING_SCORE = 60;

/** Exercises that make up one session of a level. Items are short (30–60 s each), so a session takes a few minutes. */
export const EXERCISES_PER_SESSION = 10;

/** Number of exercises in the placement test (HU-06). */
export const PLACEMENT_QUESTIONS = 8;

/** Level at which the placement test starts. */
export const PLACEMENT_START_LEVEL: Level = 2;

/** Consecutive correct answers needed to move up one level during placement (HU-06). */
export const CORRECT_STREAK_TO_LEVEL_UP = 2;

/** Minimum answer length (HU-01). */
export const MIN_ANSWER_LENGTH = 20;
export const MAX_ANSWER_LENGTH = 1500;

/** Nickname length limits (HU-10). */
export const MIN_NICKNAME_LENGTH = 2;
export const MAX_NICKNAME_LENGTH = 24;

/** After this many seconds the UI tells the student that grading is still in progress (RNF-02). */
export const EXPECTED_GRADING_SECONDS = 10;

/**
 * Bands of a graded answer, from best to worst. The band comes from the verdict on each
 * criterion, not from a score threshold, so a half-justified answer is never "correct":
 *
 * - `correct`: every criterion is met.
 * - `almost`: nothing is missing and at least one criterion is met; the rest is partial.
 * - `partial`: something is achieved, but a criterion is missing or every one is only partial.
 * - `incorrect`: no criterion is met and at least one is missing.
 *
 * With the usual 40/60 weights the bands keep the order of the score: incorrect 0–30,
 * partial 40–60, almost 70–80, correct 100.
 */
export const BANDS = ['correct', 'almost', 'partial', 'incorrect'] as const;
export type Band = (typeof BANDS)[number];
