import { z } from 'zod';
import { LEVELS, WORLD_ID_PREFIX, WORLDS, type World } from './constants.js';

/**
 * Exercise types. Every type is a short item (30–60 s) answered in one line:
 * the answer plus why. None can be solved by picking an option.
 */
export const EXERCISE_TYPES = [
  'analogy',
  'odd_one_out',
  'connector',
  'sentence_elimination',
  'short_inference',
  'contextual_meaning',
  'context_shift',
  'explain_phenomenon',
  'predict_change',
  'spot_misconception',
  'justify_step',
  'spot_error',
  'pattern_rule',
] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

/** The exercise types each world uses. */
export const WORLD_EXERCISE_TYPES: Record<World, readonly ExerciseType[]> = {
  verbal_reasoning: ['analogy', 'odd_one_out', 'connector', 'sentence_elimination', 'short_inference', 'contextual_meaning', 'context_shift'],
  science: ['explain_phenomenon', 'predict_change', 'spot_misconception'],
  math: ['justify_step', 'spot_error', 'pattern_rule'],
};

/** Exercise type name as shown to students. */
export const EXERCISE_TYPE_NAME: Record<ExerciseType, string> = {
  analogy: 'Analogía',
  odd_one_out: 'Término excluido',
  connector: 'Conectores',
  sentence_elimination: 'Oración eliminada',
  short_inference: 'Inferencia',
  contextual_meaning: 'Sentido contextual',
  context_shift: 'Cambio de contexto',
  explain_phenomenon: 'Explica el fenómeno',
  predict_change: '¿Qué pasaría si…?',
  spot_misconception: 'Detecta la idea errónea',
  justify_step: 'Justifica el paso',
  spot_error: 'Encuentra el error',
  pattern_rule: 'Descubre la regla',
};

/** One rubric criterion: an idea the answer must contain. */
export const criterionSchema = z.object({
  /** Identifier inside the exercise: `c1`, `c2`, ... */
  id: z.string().regex(/^c\d+$/, 'Criteria are identified as c1, c2, ...'),
  /** What the answer must contain. Read by the grader, never shown to the student. */
  description: z.string().min(10),
  /** Weight in points. The weights of an exercise add up to 100. */
  weight: z.number().int().positive(),
});
export type Criterion = z.infer<typeof criterionSchema>;

/** Human review state of an exercise (HT-01). */
export const reviewSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']),
  reviewer: z.string().optional(),
  /** ISO date (`YYYY-MM-DD`) of the review. */
  date: z.string().optional(),
  notes: z.string().optional(),
});
export type Review = z.infer<typeof reviewSchema>;

/** An exercise of the bank, as stored in `content/`. */
export const exerciseSchema = z
  .object({
    id: z.string().regex(/^[a-z]{2}-l[1-4]-\d{2}$/, 'Id format: <world prefix>-l<level>-<nn>, e.g. vr-l1-03'),
    world: z.enum(WORLDS),
    level: z.literal(LEVELS),
    type: z.enum(EXERCISE_TYPES),
    /** Short label for summaries and the team lab, e.g. "Cirujano y pintor". */
    title: z.string().min(3).max(60),
    /** What the student reads: one to three lines, a word list, an equation or a sequence. */
    stimulus: z.string().min(5).max(400),
    /** Context-shift only: the premise of the stimulus that is altered. */
    alteredPremise: z.string().min(10).optional(),
    question: z.string().min(5),
    /** Model answer. Guides the grader; never shown to the student. */
    referenceAnswer: z.string().min(10),
    criteria: z.array(criterionSchema).min(2).max(3),
    /** Predictable misreadings. They help the feedback be specific. */
    commonMistakes: z.array(z.string().min(5)).min(1),
    source: z.object({
      type: z.enum(['original', 'exam']),
      /** For exam sources: university, year and question number. */
      reference: z.string().optional(),
    }),
    review: reviewSchema,
  })
  .superRefine((e, ctx) => {
    if (!e.id.startsWith(`${WORLD_ID_PREFIX[e.world]}-l${e.level}-`)) {
      ctx.addIssue({ code: 'custom', message: `The id must start with ${WORLD_ID_PREFIX[e.world]}-l${e.level}-`, path: ['id'] });
    }
    if (!WORLD_EXERCISE_TYPES[e.world].includes(e.type)) {
      ctx.addIssue({ code: 'custom', message: `Type ${e.type} does not belong to world ${e.world}`, path: ['type'] });
    }
    const total = e.criteria.reduce((sum, c) => sum + c.weight, 0);
    if (total !== 100) {
      ctx.addIssue({ code: 'custom', message: `Weights add up to ${total}, they must add up to 100`, path: ['criteria'] });
    }
    if (new Set(e.criteria.map((c) => c.id)).size !== e.criteria.length) {
      ctx.addIssue({ code: 'custom', message: 'Duplicated criterion ids', path: ['criteria'] });
    }
    if (e.type === 'context_shift' && !e.alteredPremise) {
      ctx.addIssue({ code: 'custom', message: 'A context-shift exercise needs alteredPremise', path: ['alteredPremise'] });
    }
    if (e.type !== 'context_shift' && e.alteredPremise) {
      ctx.addIssue({ code: 'custom', message: 'Only context-shift exercises have alteredPremise', path: ['alteredPremise'] });
    }
  });
export type Exercise = z.infer<typeof exerciseSchema>;

/** The only part of an exercise the student sees: no reference answer, no criteria. */
export type PublicExercise = Pick<Exercise, 'id' | 'world' | 'level' | 'type' | 'title' | 'stimulus' | 'alteredPremise' | 'question'>;

/** Strips everything the student must not see from an exercise. */
export function toPublicExercise(e: Exercise): PublicExercise {
  return {
    id: e.id,
    world: e.world,
    level: e.level,
    type: e.type,
    title: e.title,
    stimulus: e.stimulus,
    question: e.question,
    ...(e.alteredPremise ? { alteredPremise: e.alteredPremise } : {}),
  };
}
