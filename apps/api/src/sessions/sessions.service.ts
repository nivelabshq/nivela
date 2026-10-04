import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  applySession,
  average,
  buildLevelMap,
  EXERCISES_PER_SESSION,
  isSessionPassed,
  MAX_LEVEL,
  pickExercises,
  requiredLevelFor,
  toPublicExercise,
  type Level,
  type LevelProgress as LevelProgressValue,
  type PublicSession,
  type SessionAnswerSubmitted,
  type SessionResultItem,
  type SubmitAnswer,
  type World,
} from '@nivela/shared';
import { BankService } from '../bank/bank.service.js';
import type { LevelSession, LevelSessionExercise, Student } from '../generated/prisma/client.js';
import { GradingService } from '../grading/grading.service.js';
import { PrismaService } from '../prisma.service.js';
import { ProgressService } from '../progress/progress.service.js';

/** A session with its exercises in order. */
type SessionWithExercises = LevelSession & { exercises: LevelSessionExercise[] };

const WITH_EXERCISES = { exercises: { orderBy: { position: 'asc' } } } as const;

/** Level sessions: progression with unlocking (HU-08) and retries (HU-09). */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bank: BankService,
    private readonly grading: GradingService,
    private readonly progress: ProgressService,
  ) {}

  /**
   * Resumes the unfinished session of the level, or builds a new one.
   *
   * @throws ForbiddenException if the level is locked (HU-08, scenario 3).
   * @throws ConflictException if the level has no presentable exercises.
   */
  async start(student: Student, world: World, level: Level): Promise<PublicSession> {
    const map = await this.progress.levelMap(student.id, world);
    if (map.find((l) => l.level === level)?.status === 'locked') {
      throw new ForbiddenException({ message: `Completa el nivel ${requiredLevelFor(level)} para desbloquear este nivel` });
    }

    const inProgress = await this.prisma.levelSession.findFirst({
      where: { studentId: student.id, world, level, finishedAt: null },
      orderBy: { createdAt: 'desc' },
      include: WITH_EXERCISES,
    });
    if (inProgress) return this.toPublic(inProgress);

    const available = this.bank.presentable(world, level).map((e) => e.id);
    if (available.length === 0) throw new ConflictException({ message: 'Este nivel todavía no tiene ejercicios aprobados' });

    const seen = await this.prisma.attempt.findMany({
      where: { studentId: student.id, status: 'graded', exerciseVersion: { exerciseId: { in: available } } },
      orderBy: { createdAt: 'asc' },
      select: { exerciseVersion: { select: { exerciseId: true } } },
    });
    const exerciseIds = pickExercises(available, seen.map((s) => s.exerciseVersion.exerciseId), EXERCISES_PER_SESSION);
    const session = await this.prisma.levelSession.create({
      data: {
        studentId: student.id,
        world,
        level,
        exercises: { create: exerciseIds.map((exerciseId, i) => ({ position: i + 1, exerciseId })) },
      },
      include: WITH_EXERCISES,
    });
    return this.toPublic(session);
  }

  async get(student: Student, id: string): Promise<PublicSession> {
    return this.toPublic(await this.find(student, id));
  }

  /**
   * Grades the answer to the next pending exercise; closes the session after the last one.
   *
   * @throws ConflictException if the session is finished or the exercise is not the next pending one.
   */
  async answer(student: Student, id: string, body: SubmitAnswer): Promise<SessionAnswerSubmitted> {
    const session = await this.find(student, id);
    if (session.finishedAt) throw new ConflictException({ message: 'Esta pasada ya terminó' });

    const pending = (await this.pendingExercises(session))[0];
    if (pending !== body.exerciseId) throw new ConflictException({ message: 'Ese no es el ejercicio actual de la pasada' });

    const grading = await this.grading.gradeAndRecord({
      studentId: student.id,
      exercise: this.bank.get(body.exerciseId),
      answer: body.answer,
      writingTimeMs: body.writingTimeMs,
      context: 'level',
      sessionId: session.id,
    });

    if ((await this.pendingExercises(session)).length === 0) await this.close(session);
    return { grading, session: await this.get(student, id) };
  }

  /**
   * Closes a session: stores its average, updates the level progress cache and records
   * which level it unlocked, comparing the level map before and after.
   */
  private async close(session: SessionWithExercises) {
    const results = await this.results(session);
    const sessionAverage = average(results.map((r) => r.score));
    const world = session.world as World;

    await this.prisma.$transaction(async (tx) => {
      // If two concurrent submissions try to close the same session, only one updates the progress.
      const { count } = await tx.levelSession.updateMany({
        where: { id: session.id, finishedAt: null },
        data: { finishedAt: new Date(), average: sessionAverage, passed: isSessionPassed(sessionAverage) },
      });
      if (count === 0) return;

      const placement = await tx.placementTest.findUnique({ where: { studentId_world: { studentId: session.studentId, world } } });
      const placementLevel = (placement?.assignedLevel ?? null) as Level | null;
      const progress: LevelProgressValue[] = (await tx.levelProgress.findMany({ where: { studentId: session.studentId, world } })).map((p) => ({
        level: p.level as Level,
        completed: p.completed,
        bestScore: p.bestScore,
        sessionCount: p.sessionCount,
      }));
      const before = buildLevelMap(placementLevel, progress);

      const previous = progress.find((p) => p.level === session.level) ?? { level: session.level as Level, completed: false, bestScore: null, sessionCount: 0 };
      const updated = applySession(previous, sessionAverage);
      const key = { studentId: session.studentId, world, level: session.level };
      const data = { completed: updated.completed, bestScore: updated.bestScore, sessionCount: updated.sessionCount };
      await tx.levelProgress.upsert({ where: { studentId_world_level: key }, create: { ...key, ...data }, update: data });

      const after = buildLevelMap(placementLevel, [...progress.filter((p) => p.level !== updated.level), updated]);
      const unlocked = after.find((l) => l.status !== 'locked' && before.find((b) => b.level === l.level)?.status === 'locked');
      if (unlocked) await tx.levelSession.update({ where: { id: session.id }, data: { unlockedLevel: unlocked.level } });
    });
  }

  private async toPublic(session: SessionWithExercises): Promise<PublicSession> {
    const world = session.world as World;
    const level = session.level as Level;
    const base = { id: session.id, world, level, total: session.exercises.length, results: await this.results(session) };

    if (!session.finishedAt) {
      const next = (await this.pendingExercises(session))[0]!;
      return { ...base, finished: false, exercise: toPublicExercise(this.bank.get(next)) };
    }

    const map = await this.progress.levelMap(session.studentId, world);
    const current = map.find((l) => l.level === level);
    const next = level < MAX_LEVEL ? map.find((l) => l.level === level + 1) : undefined;
    return {
      ...base,
      finished: true,
      average: session.average ?? 0,
      passed: session.passed ?? false,
      bestScore: current?.bestScore ?? session.average ?? 0,
      unlockedLevel: (session.unlockedLevel ?? null) as Level | null,
      nextLevel: next && next.status !== 'locked' ? next.level : null,
    };
  }

  /**
   * Latest graded attempt of each exercise of the session, in session order.
   * The title comes from the version that was graded, not from the current bank.
   */
  private async results(session: SessionWithExercises): Promise<SessionResultItem[]> {
    const attempts = await this.prisma.attempt.findMany({
      where: { sessionId: session.id, status: 'graded' },
      orderBy: { createdAt: 'asc' },
      select: { score: true, band: true, exerciseVersion: { select: { exerciseId: true, title: true } } },
    });
    const latest = new Map(attempts.map((a) => [a.exerciseVersion.exerciseId, a]));
    return session.exercises.flatMap(({ exerciseId }) => {
      const a = latest.get(exerciseId);
      if (!a || a.score === null || a.band === null) return [];
      return [{ exerciseId, title: a.exerciseVersion.title, score: a.score, band: a.band }];
    });
  }

  private async pendingExercises(session: SessionWithExercises): Promise<string[]> {
    const answered = new Set((await this.results(session)).map((r) => r.exerciseId));
    return session.exercises.map((e) => e.exerciseId).filter((id) => !answered.has(id));
  }

  /** @throws NotFoundException if the session does not exist or belongs to another student. */
  private async find(student: Student, id: string): Promise<SessionWithExercises> {
    const session = await this.prisma.levelSession.findFirst({ where: { id, studentId: student.id }, include: WITH_EXERCISES });
    if (!session) throw new NotFoundException({ message: 'No encontramos esa pasada' });
    return session;
  }
}
