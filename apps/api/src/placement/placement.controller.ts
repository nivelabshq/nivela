import { Body, Controller, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { submitAnswerSchema, type SubmitAnswer, type World } from '@nivela/shared';
import { CurrentStudent, IdentityGuard } from '../common/identity.js';
import { WorldPipe } from '../common/params.pipe.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Student } from '../generated/prisma/client.js';
import { PlacementService } from './placement.service.js';

@Controller('worlds/:world/placement')
@UseGuards(IdentityGuard)
export class PlacementController {
  constructor(private readonly placement: PlacementService) {}

  @Post()
  @HttpCode(200)
  start(@CurrentStudent() student: Student, @Param('world', WorldPipe) world: World) {
    return this.placement.getOrStart(student, world);
  }

  @Post('answers')
  @HttpCode(200)
  answer(
    @CurrentStudent() student: Student,
    @Param('world', WorldPipe) world: World,
    @Body(new ZodPipe(submitAnswerSchema)) body: SubmitAnswer,
  ) {
    return this.placement.answer(student, world, body);
  }
}
