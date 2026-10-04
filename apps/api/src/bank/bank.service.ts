import { Inject, Injectable, Logger, NotFoundException, type OnApplicationBootstrap } from '@nestjs/common';
import type { Exercise, Level, World } from '@nivela/shared';
import { readBank, type VersionedExercise } from '@nivela/shared/bank';
import { ENV, type Env } from '../config.js';
import { PrismaService } from '../prisma.service.js';

export type { VersionedExercise };

/**
 * Keeps the exercise bank in memory. The bank is versioned in `/content` (one JSON per exercise)
 * and synced to the database on startup. Only approved exercises are shown to students (HT-01).
 */
@Injectable()
export class BankService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BankService.name);
  private exercises = new Map<string, VersionedExercise>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onApplicationBootstrap() {
    await this.sync();
  }

  /** Reloads the bank from disk and persists any new version. */
  async sync() {
    const loaded = await readBank(this.env.BANK_DIR);
    for (const exercise of loaded) await this.persist(exercise);
    this.exercises = new Map(loaded.map((e) => [e.id, e]));
    const approved = loaded.filter((e) => e.review.status === 'approved').length;
    this.logger.log(`Bank synced: ${loaded.length} exercises, ${approved} approved`);
    if (this.env.BANK_INCLUDE_PENDING) this.logger.warn('BANK_INCLUDE_PENDING is on: exercises pending review are served');
  }

  /**
   * Any exercise by id, approved or not: the grading lab and already recorded attempts need them all.
   *
   * @throws NotFoundException if the id does not exist.
   */
  get(id: string): VersionedExercise {
    const e = this.exercises.get(id);
    if (!e) throw new NotFoundException({ message: `No existe el ejercicio ${id}` });
    return e;
  }

  /** Exercises that may be shown to students at a given level. */
  presentable(world: World, level: Level): VersionedExercise[] {
    return [...this.exercises.values()].filter((e) => e.world === world && e.level === level && this.isPresentable(e));
  }

  all(): VersionedExercise[] {
    return [...this.exercises.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  private isPresentable(e: Exercise): boolean {
    if (e.review.status === 'approved') return true;
    return this.env.BANK_INCLUDE_PENDING && e.review.status === 'pending';
  }

  /**
   * Stores one exercise. Versions are immutable: content, criteria and common mistakes are
   * written only when the version is new; the review state is refreshed on every sync.
   */
  private async persist(e: VersionedExercise) {
    const review = {
      reviewStatus: e.review.status,
      reviewer: e.review.reviewer ?? null,
      reviewedAt: e.review.date ? new Date(e.review.date) : null,
      reviewNotes: e.review.notes ?? null,
    };

    await this.prisma.$transaction(async (tx) => {
      const identity = { world: e.world, level: e.level, type: e.type };
      await tx.exercise.upsert({ where: { id: e.id }, create: { id: e.id, ...identity }, update: identity });

      const existing = await tx.exerciseVersion.findUnique({ where: { id: e.version }, select: { id: true } });
      if (existing) {
        await tx.exerciseVersion.update({ where: { id: e.version }, data: review });
      } else {
        await tx.exerciseVersion.create({
          data: {
            id: e.version,
            exerciseId: e.id,
            title: e.title,
            stimulus: e.stimulus,
            alteredPremise: e.alteredPremise ?? null,
            question: e.question,
            referenceAnswer: e.referenceAnswer,
            sourceType: e.source.type,
            sourceReference: e.source.reference ?? null,
            ...review,
            criteria: {
              create: e.criteria.map((c, i) => ({ criterionId: c.id, position: i + 1, description: c.description, weight: c.weight })),
            },
            commonMistakes: { create: e.commonMistakes.map((description, i) => ({ position: i + 1, description })) },
          },
        });
      }

      await tx.exercise.update({ where: { id: e.id }, data: { currentVersionId: e.version } });
    });
  }
}
