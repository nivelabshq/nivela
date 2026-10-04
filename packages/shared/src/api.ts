import { z } from 'zod';
import {
  AVATARS,
  MAX_ANSWER_LENGTH,
  MAX_NICKNAME_LENGTH,
  MIN_ANSWER_LENGTH,
  MIN_NICKNAME_LENGTH,
  type Avatar,
  type Band,
  type Level,
  type World,
} from './constants.js';
import type { Exercise, PublicExercise } from './exercise.js';
import type { GraderOutput, GradingResult } from './grading.js';
import type { LevelOnMap } from './progress.js';
import type { PlacementResult } from './placement.js';

/**
 * HTTP contract between `apps/web` and `apps/api`.
 * Validation messages are in Spanish because the web app shows them to students.
 *
 * @packageDocumentation
 */

/** Header that carries the device token (login-free identity, HU-10). */
export const TOKEN_HEADER = 'x-nivela-token';

/** Header for the team-only endpoints. */
export const ADMIN_HEADER = 'x-nivela-admin';

export const createStudentSchema = z.object({
  nickname: z
    .string()
    .trim()
    .min(MIN_NICKNAME_LENGTH, 'Escribe un apodo')
    .max(MAX_NICKNAME_LENGTH, `Máximo ${MAX_NICKNAME_LENGTH} caracteres`),
  avatar: z.enum(AVATARS, 'Elige un personaje'),
});
export type CreateStudent = z.infer<typeof createStudentSchema>;

export type StudentCreated = { token: string; nickname: string; avatar: Avatar };

export const updateAvatarSchema = z.object({ avatar: z.enum(AVATARS, 'Elige un personaje') });
export type UpdateAvatar = z.infer<typeof updateAvatarSchema>;

export const submitAnswerSchema = z.object({
  exerciseId: z.string(),
  answer: z
    .string()
    .trim()
    .min(MIN_ANSWER_LENGTH, 'Escribe tu respuesta antes de enviar')
    .max(MAX_ANSWER_LENGTH),
  /** Time the student spent on the exercise before submitting, measured on the client. */
  writingTimeMs: z.number().int().nonnegative().max(24 * 60 * 60 * 1000),
});
export type SubmitAnswer = z.infer<typeof submitAnswerSchema>;

export type WorldInProfile = {
  world: World;
  name: string;
  /** `null` until the placement test is finished. */
  placementLevel: Level | null;
  placementInProgress: boolean;
  levels: LevelOnMap[];
};

export type Profile = { nickname: string; avatar: Avatar; worlds: WorldInProfile[] };

export type PublicPlacementState =
  | { finished: false; question: number; total: number; level: Level; exercise: PublicExercise }
  | { finished: true; total: number; result: PlacementResult };

export type PlacementAnswerSubmitted = { grading: GradingResult; state: PublicPlacementState };

export type SessionResultItem = { exerciseId: string; title: string; score: number; band: Band };

export type PublicSession = {
  id: string;
  world: World;
  level: Level;
  total: number;
  results: SessionResultItem[];
} & (
  | { finished: false; exercise: PublicExercise }
  | {
      finished: true;
      average: number;
      passed: boolean;
      bestScore: number;
      /** Level this session unlocked, if any. */
      unlockedLevel: Level | null;
      /** Next level if it is already open, by this session or before. */
      nextLevel: Level | null;
    }
);

export type SessionAnswerSubmitted = { grading: GradingResult; session: PublicSession };

/** Error code when grading fails (HU-02, scenario 3): the client keeps the text and offers to retry. */
export const GRADING_FAILED = 'GRADING_FAILED';

/** Error body returned by the API. `message` is in Spanish, ready to show to the student. */
export type ApiError = { message: string; code?: string; errors?: { field: string; message: string }[] };

/** Team-only: grade any answer without recording it (bank review and rubric calibration). */
export const tryAnswerSchema = z.object({
  exerciseId: z.string(),
  answer: z.string().trim().min(1).max(MAX_ANSWER_LENGTH),
});
export type TryAnswer = z.infer<typeof tryAnswerSchema>;

/** Full grading detail, for the team lab. */
export type DetailedGrading = {
  score: number;
  band: Band;
  output: GraderOutput;
  provider: string;
  model: string;
  latencyMs: number;
};

/** Complete exercise with its content version, for the team lab. */
export type AdminExercise = Exercise & { version: string };
