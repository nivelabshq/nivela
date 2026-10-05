import {
  CORRECT_STREAK_TO_LEVEL_UP,
  LEVEL_STAGE,
  LEVELS,
  MAX_LEVEL,
  MIN_LEVEL,
  PLACEMENT_QUESTIONS,
  PLACEMENT_START_LEVEL,
  type Band,
  type Level,
} from './constants.js';

/**
 * Adaptive placement test (HU-06), modeled as a staircase:
 * two consecutive correct answers move up one level, one wrong answer moves down one level,
 * and the assigned level is the one where the test ends.
 *
 * @packageDocumentation
 */

/** One answered placement question. */
export type PlacementAnswer = { level: Level; band: Band };

/** Placement test state, persisted between requests. */
export type PlacementState = {
  currentLevel: Level;
  streak: number;
  answers: PlacementAnswer[];
};

export function initialPlacementState(): PlacementState {
  return { currentLevel: PLACEMENT_START_LEVEL, streak: 0, answers: [] };
}

/** Whether an answer counts as correct in the placement test: only a fully met rubric does. */
export function isCorrect(band: Band): boolean {
  return band === 'correct';
}

function clampLevel(n: number): Level {
  return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, n)) as Level;
}

/**
 * Applies one answer to the staircase.
 *
 * @param exerciseLevel - Level of the exercise actually answered. It matches the current level
 * unless the bank ran out of exercises at that level.
 */
export function recordPlacementAnswer(state: PlacementState, band: Band, exerciseLevel: Level = state.currentLevel): PlacementState {
  const answers = [...state.answers, { level: exerciseLevel, band }];
  if (!isCorrect(band)) {
    return { currentLevel: clampLevel(state.currentLevel - 1), streak: 0, answers };
  }
  const streak = state.streak + 1;
  if (streak >= CORRECT_STREAK_TO_LEVEL_UP) {
    return { currentLevel: clampLevel(state.currentLevel + 1), streak: 0, answers };
  }
  return { currentLevel: state.currentLevel, streak, answers };
}

export function isPlacementFinished(state: PlacementState): boolean {
  return state.answers.length >= PLACEMENT_QUESTIONS;
}

/** Correct answers per level, used to explain the result. */
export type PlacementLevelSummary = { level: Level; correct: number; total: number };

export type PlacementResult = {
  assignedLevel: Level;
  summary: PlacementLevelSummary[];
  /** Student-facing explanation of the assigned level, in Spanish. */
  rationale: string;
};

export function placementResult(state: PlacementState): PlacementResult {
  const assignedLevel = state.currentLevel;
  const summary = LEVELS.map((level) => {
    const atLevel = state.answers.filter((a) => a.level === level);
    return { level, correct: atLevel.filter((a) => isCorrect(a.band)).length, total: atLevel.length };
  }).filter((s) => s.total > 0);

  return { assignedLevel, summary, rationale: writeRationale(assignedLevel, summary) };
}

/** Builds the Spanish explanation shown to the student at the end of the test. */
function writeRationale(level: Level, summary: PlacementLevelSummary[]): string {
  const atLevel = summary.find((s) => s.level === level);
  const above = summary.find((s) => s.level === level + 1);

  const parts: string[] = [];
  if (level === MAX_LEVEL && atLevel && atLevel.correct > 0) {
    parts.push('Llegaste al nivel más alto y sostuviste buenas respuestas ahí.');
  } else if (above && above.total > 0) {
    parts.push(
      `En las preguntas de nivel ${above.level} (${LEVEL_STAGE[above.level]}) respondiste bien ${above.correct} de ${above.total}: ahí el texto empieza a exigirte más de lo que hoy dominas.`,
    );
  }
  if (atLevel) {
    const subject = parts.length > 0 ? 'En las de' : 'En las preguntas de';
    parts.push(`${subject} nivel ${level} (${LEVEL_STAGE[level]}) respondiste bien ${atLevel.correct} de ${atLevel.total}.`);
  }
  if (level === MIN_LEVEL && (!atLevel || atLevel.correct < atLevel.total)) {
    parts.push('Empezar por la base te va a dar el piso firme para subir rápido.');
  } else if (parts.length > 0) {
    parts.push(`Por eso empiezas en el nivel ${level}: es donde practicar te va a rendir más.`);
  } else {
    parts.push(`Tus respuestas muestran que el nivel ${level} es donde practicar te va a rendir más.`);
  }
  return parts.join(' ');
}
