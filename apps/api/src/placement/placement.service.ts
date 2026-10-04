import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  initialPlacementState,
  isPlacementFinished,
  LEVELS,
  PLACEMENT_QUESTIONS,
  placementResult,
  recordPlacementAnswer,
  toPublicExercise,
  type Level,
  type PlacementAnswerSubmitted,
  type PlacementState,
  type PublicPlacementState,
  type SubmitAnswer,
  type World,
} from '@nivela/shared';
import { BankService, type VersionedExercise } from '../bank/bank.service.js';
import type { PlacementTest, Student } from '../generated/prisma/client.js';
import { GradingService } from '../grading/grading.service.js';
import { PrismaService } from '../prisma.service.js';

/**
 * Adaptive placement test of eight exercises (HU-06).
 * The test only stores its current exercise and outcome; the staircase state is replayed from its attempts.
 */
@Injectable()
export class PlacementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bank: BankService,
    private readonly grading: GradingService,
  ) {}

  /** Returns the test in progress, creates it if it does not exist, or shows its result if it is finished. */
  async getOrStart(student: Student, world: World): Promise<PublicPlacementState> {
    const existing = await this.prisma.placementTest.findUnique({ where: { studentId_world: { studentId: student.id, world } } });
    if (existing) return this.toPublic(existing);

    const first = this.nextExercise(world, initialPlacementState().currentLevel, []);
    const test = await this.prisma.placementTest.create({ data: { studentId: student.id, world, currentExerciseId: first.id } });
    return this.toPublic(test);
  }

  /**
   * Grades the answer to the current exercise and advances the staircase.
   *
   * @throws ConflictException if there is no test in progress or the exercise is not the current one.
   */
  async answer(student: Student, world: World, body: SubmitAnswer): Promise<PlacementAnswerSubmitted> {
    const test = await this.prisma.placementTest.findUnique({ where: { studentId_world: { studentId: student.id, world } } });
    if (!test) throw new ConflictException({ message: 'Primero inicia el test de ubicación' });
    if (test.finishedAt) throw new ConflictException({ message: 'El test de ubicación ya terminó' });
    if (test.currentExerciseId !== body.exerciseId) throw new ConflictException({ message: 'Ese no es el ejercicio actual del test' });

    const grading = await this.grading.gradeAndRecord({
      studentId: student.id,
      exercise: this.bank.get(body.exerciseId),
      answer: body.answer,
      writingTimeMs: body.writingTimeMs,
      context: 'placement',
      placementTestId: test.id,
    });

    const { state, usedExerciseIds } = await this.replay(test.id);
    const finished = isPlacementFinished(state);
    const next = finished ? null : this.nextExercise(world, state.currentLevel, usedExerciseIds);

    // Conditioned on the current exercise: if a duplicate submission arrives, only the first one advances the test.
    await this.prisma.placementTest.updateMany({
      where: { id: test.id, currentExerciseId: body.exerciseId },
      data: {
        currentExerciseId: next?.id ?? null,
        ...(finished ? { assignedLevel: placementResult(state).assignedLevel, finishedAt: new Date() } : {}),
      },
    });

    const updated = await this.prisma.placementTest.findUniqueOrThrow({ where: { id: test.id } });
    return { grading, state: await this.toPublic(updated) };
  }

  /**
   * Rebuilds the staircase from the test's graded attempts, in order.
   * Only the first graded attempt of each exercise counts, so a duplicate submission cannot move the staircase twice.
   */
  private async replay(testId: string): Promise<{ state: PlacementState; usedExerciseIds: string[] }> {
    const attempts = await this.prisma.attempt.findMany({
      where: { placementTestId: testId },
      orderBy: { createdAt: 'asc' },
      select: { status: true, score: true, exerciseVersion: { select: { exercise: { select: { id: true, level: true } } } } },
    });

    const counted = new Set<string>();
    let state = initialPlacementState();
    for (const a of attempts) {
      const { id, level } = a.exerciseVersion.exercise;
      if (a.status !== 'graded' || a.score === null || counted.has(id)) continue;
      counted.add(id);
      state = recordPlacementAnswer(state, a.score, level as Level);
    }
    return { state, usedExerciseIds: [...new Set(attempts.map((a) => a.exerciseVersion.exercise.id))] };
  }

  private async toPublic(test: PlacementTest): Promise<PublicPlacementState> {
    const { state } = await this.replay(test.id);
    if (test.finishedAt || !test.currentExerciseId) {
      return { finished: true, total: PLACEMENT_QUESTIONS, result: placementResult(state) };
    }
    return {
      finished: false,
      question: state.answers.length + 1,
      total: PLACEMENT_QUESTIONS,
      level: state.currentLevel,
      exercise: toPublicExercise(this.bank.get(test.currentExerciseId)),
    };
  }

  /**
   * A presentable exercise of the requested level not yet used in this test.
   * If the level runs out, it falls back to the nearest level.
   */
  private nextExercise(world: World, level: Level, used: string[]): VersionedExercise {
    const byDistance = [...LEVELS].sort((a, b) => Math.abs(a - level) - Math.abs(b - level) || a - b);
    for (const candidateLevel of byDistance) {
      const candidates = this.bank.presentable(world, candidateLevel).filter((e) => !used.includes(e.id));
      if (candidates.length > 0) return candidates[Math.floor(Math.random() * candidates.length)]!;
    }
    throw new ServiceUnavailableException({ message: 'No hay ejercicios aprobados suficientes para el test de ubicación' });
  }
}
