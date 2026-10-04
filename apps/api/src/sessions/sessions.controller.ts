import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { submitAnswerSchema, type Level, type SubmitAnswer, type World } from '@nivela/shared';
import { CurrentStudent, IdentityGuard } from '../common/identity.js';
import { LevelPipe, WorldPipe } from '../common/params.pipe.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Student } from '../generated/prisma/client.js';
import { SessionsService } from './sessions.service.js';

@Controller()
@UseGuards(IdentityGuard)
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Post('worlds/:world/levels/:level/sessions')
  @HttpCode(200)
  start(@CurrentStudent() student: Student, @Param('world', WorldPipe) world: World, @Param('level', LevelPipe) level: Level) {
    return this.sessions.start(student, world, level);
  }

  @Get('sessions/:id')
  get(@CurrentStudent() student: Student, @Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.get(student, id);
  }

  @Post('sessions/:id/answers')
  @HttpCode(200)
  answer(
    @CurrentStudent() student: Student,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(submitAnswerSchema)) body: SubmitAnswer,
  ) {
    return this.sessions.answer(student, id, body);
  }
}
