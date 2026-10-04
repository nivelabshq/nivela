import { Injectable } from '@nestjs/common';
import { buildLevelMap, WORLD_NAME, WORLDS, type Level, type LevelOnMap, type Profile, type World, type WorldInProfile } from '@nivela/shared';
import type { Student } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';

/** Reads a student's placement and level progress. */
@Injectable()
export class ProgressService {
  constructor(private readonly prisma: PrismaService) {}

  async profile(student: Student): Promise<Profile> {
    const worlds = await Promise.all(WORLDS.map((w) => this.world(student.id, w)));
    return { nickname: student.nickname, avatar: student.avatar, worlds };
  }

  async world(studentId: string, world: World): Promise<WorldInProfile> {
    const placement = await this.prisma.placementTest.findUnique({ where: { studentId_world: { studentId, world } } });
    const placementLevel = (placement?.assignedLevel ?? null) as Level | null;
    return {
      world,
      name: WORLD_NAME[world],
      placementLevel,
      placementInProgress: placement !== null && placement.finishedAt === null,
      levels: await this.levelMap(studentId, world, placementLevel),
    };
  }

  /**
   * Level map of a student in a world.
   *
   * @param placementLevel - Pass it when already known to save a query.
   */
  async levelMap(studentId: string, world: World, placementLevel?: Level | null): Promise<LevelOnMap[]> {
    if (placementLevel === undefined) {
      const placement = await this.prisma.placementTest.findUnique({ where: { studentId_world: { studentId, world } } });
      placementLevel = (placement?.assignedLevel ?? null) as Level | null;
    }
    const progress = await this.prisma.levelProgress.findMany({ where: { studentId, world } });
    return buildLevelMap(
      placementLevel,
      progress.map((p) => ({ level: p.level as Level, completed: p.completed, bestScore: p.bestScore, sessionCount: p.sessionCount })),
    );
  }
}
