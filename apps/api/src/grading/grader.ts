import { graderOutputSchema, InvalidGraderOutputError, VERDICTS, type Exercise, type GraderOutput } from '@nivela/shared';
import OpenAI from 'openai';
import type { ReasoningEffort } from 'openai/resources/shared';
import { z } from 'zod';
import { CLUSTER_INSTRUCTIONS, clusterMessage, clusterSchema, graderInstructions, gradingMessage, outputSchema } from './prompt.js';

/** Grader port: the rest of the API does not know which provider is behind it. */
export interface Grader {
  readonly provider: string;
  readonly model: string;
  grade(exercise: Exercise, answer: string, signal: AbortSignal): Promise<GraderOutput>;
  /**
   * Groups answers by interpretation (HU-12).
   *
   * @returns Groups with a neutral label and the indexes (0-based) of their answers; every answer in exactly one group.
   */
  cluster(exercise: Exercise, answers: string[], signal: AbortSignal): Promise<AnswerGroup[]>;
}

/** A group of answers that share an interpretation. */
export type AnswerGroup = { label: string; answers: number[] };

/** Injection token for the configured {@link Grader}. */
export const GRADER = Symbol('GRADER');

type OpenAiCompatibleOptions = {
  provider: string;
  model: string;
  apiKey: string;
  baseURL?: string;
  reasoningEffort?: ReasoningEffort;
  /**
   * Sampling temperature. Set to 0 for local models so the same answer gets the same verdict (RNF-03).
   * Left unset for OpenAI reasoning models, which only accept their default.
   */
  temperature?: number;
};

/**
 * Grader for OpenAI and for any server compatible with its API
 * (Ollama and LM Studio expose `/v1/chat/completions` with structured output).
 */
export class OpenAiCompatibleGrader implements Grader {
  readonly provider: string;
  readonly model: string;
  private readonly client: OpenAI;

  constructor(private readonly options: OpenAiCompatibleOptions) {
    this.provider = options.provider;
    this.model = options.model;
    this.client = new OpenAI({ apiKey: options.apiKey, baseURL: options.baseURL, maxRetries: 1 });
  }

  async grade(exercise: Exercise, answer: string, signal: AbortSignal): Promise<GraderOutput> {
    const completion = await this.client.chat.completions.create(
      {
        model: this.model,
        messages: [
          { role: 'system', content: graderInstructions(exercise.world) },
          { role: 'user', content: gradingMessage(exercise, answer) },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'grading', strict: true, schema: outputSchema(exercise) },
        },
        ...(this.options.reasoningEffort ? { reasoning_effort: this.options.reasoningEffort } : {}),
        ...(this.options.temperature !== undefined ? { temperature: this.options.temperature } : {}),
      },
      { signal },
    );

    const choice = completion.choices[0];
    if (choice?.message.refusal) throw new InvalidGraderOutputError(`The model refused: ${choice.message.refusal}`);
    return parseModelOutput(choice?.message.content);
  }

  async cluster(exercise: Exercise, answers: string[], signal: AbortSignal): Promise<AnswerGroup[]> {
    const completion = await this.client.chat.completions.create(
      {
        model: this.model,
        messages: [
          { role: 'system', content: CLUSTER_INSTRUCTIONS },
          { role: 'user', content: clusterMessage(exercise, answers) },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'grouping', strict: true, schema: clusterSchema } },
        ...(this.options.reasoningEffort ? { reasoning_effort: this.options.reasoningEffort } : {}),
        ...(this.options.temperature !== undefined ? { temperature: this.options.temperature } : {}),
      },
      { signal },
    );
    return parseClusterOutput(completion.choices[0]?.message.content, answers.length);
  }
}

const clusterOutputSchema = z.object({ groups: z.array(z.object({ label: z.string(), answers: z.array(z.string()) })) });

/**
 * Parses the grouping output and repairs it: unknown or repeated ids are dropped, empty groups removed,
 * and answers the model left out go to an extra group, so every answer is counted exactly once.
 *
 * @throws {@link InvalidGraderOutputError} if the content is not valid JSON of the expected shape.
 */
export function parseClusterOutput(content: string | null | undefined, count: number): AnswerGroup[] {
  if (!content) throw new InvalidGraderOutputError('The model returned no content');
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new InvalidGraderOutputError('The model returned invalid JSON');
  }
  const raw = clusterOutputSchema.safeParse(json);
  if (!raw.success) throw new InvalidGraderOutputError(`Off-schema grouping: ${raw.error.issues[0]?.message}`);

  const assigned = new Set<number>();
  const groups: AnswerGroup[] = [];
  for (const g of raw.data.groups) {
    const members: number[] = [];
    for (const id of g.answers) {
      const index = Number(/^r(\d+)$/.exec(id.trim())?.[1]) - 1;
      if (Number.isInteger(index) && index >= 0 && index < count && !assigned.has(index)) {
        assigned.add(index);
        members.push(index);
      }
    }
    const label = g.label.trim().slice(0, 140);
    if (members.length > 0) groups.push({ label: label || 'Otra interpretación', answers: members });
  }
  const leftOut = Array.from({ length: count }, (_, i) => i).filter((i) => !assigned.has(i));
  if (leftOut.length > 0) groups.push({ label: 'Otras interpretaciones', answers: leftOut });
  return groups.sort((a, b) => b.answers.length - a.answers.length);
}

/** Shape the model returns: one object per criterion id, see {@link outputSchema}. */
const modelOutputSchema = z.object({
  criteria: z.record(z.string(), z.object({ verdict: z.enum(VERDICTS), evidence: z.string() })),
  feedback: z.string(),
});

/**
 * Parses the raw model output and converts it to the internal {@link GraderOutput} format.
 *
 * @throws {@link InvalidGraderOutputError} if the content is empty, not JSON or off-schema.
 */
export function parseModelOutput(content: string | null | undefined): GraderOutput {
  if (!content) throw new InvalidGraderOutputError('The model returned no content');
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new InvalidGraderOutputError('The model returned invalid JSON');
  }
  const raw = modelOutputSchema.safeParse(json);
  if (!raw.success) throw new InvalidGraderOutputError(`Off-schema output: ${raw.error.issues[0]?.message}`);
  const parsed = graderOutputSchema.safeParse({
    criteria: Object.entries(raw.data.criteria).map(([id, c]) => ({ id, ...c })),
    feedback: raw.data.feedback.trim(),
  });
  if (!parsed.success) throw new InvalidGraderOutputError(`Off-schema output: ${parsed.error.issues[0]?.message}`);
  return parsed.data;
}

/**
 * Deterministic grader for development and tests: it calls no model and scores by length.
 * An answer containing `#fail` simulates a service failure.
 */
export class FakeGrader implements Grader {
  readonly provider = 'fake';
  readonly model = 'by-length';

  async grade(exercise: Exercise, answer: string): Promise<GraderOutput> {
    if (answer.includes('#fail')) throw new Error('Simulated grader failure');
    const length = answer.trim().length;
    const verdict = length >= 120 ? 'meets' : length >= 60 ? 'partial' : 'missing';
    return {
      criteria: exercise.criteria.map((c, i) => ({
        id: c.id,
        verdict: i === 0 && length >= 60 ? 'meets' : verdict,
        evidence: verdict === 'missing' ? '' : answer.slice(0, 40),
      })),
      feedback:
        verdict === 'meets'
          ? 'Evaluador de prueba: respuesta desarrollada, con todos los criterios marcados como cumplidos.'
          : 'Evaluador de prueba: desarrolla más tu respuesta y vuelve al texto para sustentarla.',
    };
  }

  /** Groups by the first word of each answer, enough to exercise the room flow without a model. */
  async cluster(_exercise: Exercise, answers: string[]): Promise<AnswerGroup[]> {
    const byWord = new Map<string, number[]>();
    answers.forEach((a, i) => {
      const word = a.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || '—';
      byWord.set(word, [...(byWord.get(word) ?? []), i]);
    });
    return [...byWord.entries()]
      .map(([word, members]) => ({ label: `Empiezan con «${word}»`, answers: members }))
      .sort((a, b) => b.answers.length - a.answers.length);
  }
}
