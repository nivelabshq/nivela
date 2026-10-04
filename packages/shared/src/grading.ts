import { z } from 'zod';
import { BANDS, type Band } from './constants.js';
import type { Criterion } from './exercise.js';

/** Judgment of the grader on one criterion. */
export const VERDICTS = ['meets', 'partial', 'missing'] as const;
export type Verdict = (typeof VERDICTS)[number];

const VERDICT_VALUE: Record<Verdict, number> = {
  meets: 1,
  partial: 0.5,
  missing: 0,
};

/**
 * Grader output after normalization. The language model does not assign a number:
 * it only judges each criterion, and the system computes the score (RNF-03).
 */
export const graderOutputSchema = z.object({
  criteria: z.array(
    z.object({
      id: z.string(),
      verdict: z.enum(VERDICTS),
      /** Fragment of the student's answer that supports the verdict, or an empty string. */
      evidence: z.string(),
    }),
  ),
  /** One or two sentences for the student: what they got and what they missed, without giving the answer. */
  feedback: z.string().min(10).max(600),
});
export type GraderOutput = z.infer<typeof graderOutputSchema>;
export type CriterionVerdict = GraderOutput['criteria'][number];

/** The grader returned something that cannot be scored. */
export class InvalidGraderOutputError extends Error {}

/**
 * Computes the 0–100 score from the verdict on each criterion and its weight.
 * Verdicts for criteria that do not exist in the exercise are ignored.
 *
 * @throws {@link InvalidGraderOutputError} if a criterion of the exercise was not judged.
 */
export function computeScore(criteria: Criterion[], verdicts: CriterionVerdict[]): number {
  const byId = new Map(verdicts.map((v) => [v.id, v.verdict]));
  const missing = criteria.filter((c) => !byId.has(c.id)).map((c) => c.id);
  if (missing.length > 0) {
    throw new InvalidGraderOutputError(`The grader did not judge criteria: ${missing.join(', ')}`);
  }
  return Math.round(criteria.reduce((sum, c) => sum + c.weight * VERDICT_VALUE[byId.get(c.id)!], 0));
}

/** Band of a score, see {@link BANDS}. */
export function bandOf(score: number): Band {
  return BANDS.find((b) => score >= b.from)!.band;
}

/** Band label as shown to students. */
export const BAND_LABEL: Record<Band, string> = {
  correct: 'Bien razonado',
  partial: 'Vas por buen camino',
  incorrect: 'Aún no',
};

/** What the student receives after submitting an answer (HU-02). */
export type GradingResult = {
  attemptId: string;
  score: number;
  band: Band;
  feedback: string;
};
