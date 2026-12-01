import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  bandOf,
  computeScore,
  GRADING_FAILED,
  InvalidGraderOutputError,
  type ApiError,
  type DetailedGrading,
  type GradingResult,
} from '@nivela/shared';
import type { VersionedExercise } from '../bank/bank.service.js';
import { ENV, type Env } from '../config.js';
import type { AttemptContext } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';
import { GRADER, type AnswerGroup, type Grader } from './grader.js';

export type GradingRequest = {
  studentId: string;
  exercise: VersionedExercise;
  answer: string;
  writingTimeMs: number;
  context: AttemptContext;
  sessionId?: string;
  placementTestId?: string;
};

/** Grades answers with the configured {@link Grader} and records every attempt. */
@Injectable()
export class GradingService {
  private readonly logger = new Logger(GradingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(GRADER) private readonly grader: Grader,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * Team lab: grades without recording anything.
   *
   * @throws ServiceUnavailableException with a readable message if the grader fails.
   */
  async tryAnswer(exercise: VersionedExercise, answer: string): Promise<DetailedGrading> {
    try {
      return await this.grade(exercise, answer);
    } catch (error) {
      throw new ServiceUnavailableException({ code: GRADING_FAILED, message: describeError(error) } satisfies ApiError);
    }
  }

  /** Grades an answer without recording it. */
  async grade(exercise: VersionedExercise, answer: string): Promise<DetailedGrading> {
    const start = performance.now();
    const output = await this.callGrader(exercise, answer);
    const score = computeScore(exercise.criteria, output.criteria);
    return {
      score,
      band: bandOf(exercise.criteria, output.criteria),
      output: { ...output, criteria: output.criteria.filter((c) => exercise.criteria.some((k) => k.id === c.id)) },
      provider: this.grader.provider,
      model: this.grader.model,
      latencyMs: Math.round(performance.now() - start),
    };
  }

  /**
   * Grades an answer and records the attempt (HT-02). Failed gradings are recorded too,
   * because the immediacy indicator counts every grading.
   *
   * @throws ServiceUnavailableException with code {@link GRADING_FAILED} if the grader fails.
   */
  async gradeAndRecord(req: GradingRequest): Promise<GradingResult> {
    const start = performance.now();
    const base = {
      studentId: req.studentId,
      exerciseVersionId: req.exercise.version,
      context: req.context,
      sessionId: req.sessionId ?? null,
      placementTestId: req.placementTestId ?? null,
      answer: req.answer,
      writingTimeMs: req.writingTimeMs,
      provider: this.grader.provider,
      model: this.grader.model,
    };

    try {
      const detail = await this.grade(req.exercise, req.answer);
      const attempt = await this.prisma.attempt.create({
        data: {
          ...base,
          status: 'graded',
          score: detail.score,
          band: detail.band,
          feedback: detail.output.feedback,
          latencyMs: detail.latencyMs,
          verdicts: {
            create: detail.output.criteria.map((c) => ({ criterionId: c.id, verdict: c.verdict, evidence: c.evidence })),
          },
        },
      });
      return { attemptId: attempt.id, score: detail.score, band: detail.band, feedback: detail.output.feedback };
    } catch (error) {
      const message = describeError(error);
      this.logger.warn(`Grading failed (${req.exercise.id}): ${message}`);
      await this.prisma.attempt.create({
        data: { ...base, status: 'failed', error: message.slice(0, 500), latencyMs: Math.round(performance.now() - start) },
      });
      throw new ServiceUnavailableException({
        code: GRADING_FAILED,
        message: 'No pudimos evaluar tu respuesta. Tu texto sigue aquí: vuelve a intentarlo.',
      } satisfies ApiError);
    }
  }

  /**
   * Groups a room's answers by interpretation (HU-12). Retries once on malformed output.
   *
   * @throws The grader's error if it fails twice or times out; the caller falls back to showing answers one by one.
   */
  async cluster(exercise: VersionedExercise, answers: string[]): Promise<AnswerGroup[]> {
    const signal = AbortSignal.timeout(this.env.GRADER_TIMEOUT_MS);
    try {
      return await this.grader.cluster(exercise, answers, signal);
    } catch (error) {
      if (!(error instanceof InvalidGraderOutputError)) throw error;
      this.logger.warn(`Invalid grouping output, retrying: ${error.message}`);
      return this.grader.cluster(exercise, answers, signal);
    }
  }

  /** Retries once only when the model returned malformed output; timeouts are not retried. */
  private async callGrader(exercise: VersionedExercise, answer: string) {
    const signal = AbortSignal.timeout(this.env.GRADER_TIMEOUT_MS);
    try {
      const output = await this.grader.grade(exercise, answer, signal);
      computeScore(exercise.criteria, output.criteria);
      return output;
    } catch (error) {
      if (!(error instanceof InvalidGraderOutputError)) throw error;
      this.logger.warn(`Invalid grader output, retrying: ${error.message}`);
      return this.grader.grade(exercise, answer, signal);
    }
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.cause instanceof DOMException && error.cause.name === 'TimeoutError') {
    return 'The grader exceeded the maximum response time';
  }
  return error instanceof Error ? error.message : String(error);
}
