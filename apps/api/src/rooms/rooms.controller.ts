import { Body, Controller, Get, Header, HttpCode, Param, Post, Sse, UseGuards } from '@nestjs/common';
import {
  advanceRoomSchema,
  createRoomSchema,
  normalizeRoomCode,
  roomAnswerSchema,
  type AdvanceRoom,
  type CreateRoom,
  type RoomAnswer,
} from '@nivela/shared';
import { CurrentStudent, IdentityGuard } from '../common/identity.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Student } from '../generated/prisma/client.js';
import { RoomEventsService } from './room-events.service.js';
import { RoomsService } from './rooms.service.js';

/** Multiplayer rooms (HU-11 to HU-16). Every route needs the device token except the event stream. */
@Controller('rooms')
export class RoomsController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly events: RoomEventsService,
  ) {}

  @Post()
  @UseGuards(IdentityGuard)
  @HttpCode(200)
  create(@CurrentStudent() student: Student, @Body(new ZodPipe(createRoomSchema)) body: CreateRoom) {
    return this.rooms.create(student, body);
  }

  /** The newest unfinished room the student is in, to offer going back to it; `null` if none. */
  @Get('active')
  @UseGuards(IdentityGuard)
  active(@CurrentStudent() student: Student) {
    return this.rooms.active(student);
  }

  @Post(':code/join')
  @UseGuards(IdentityGuard)
  @HttpCode(200)
  join(@CurrentStudent() student: Student, @Param('code') code: string) {
    return this.rooms.join(student, code);
  }

  @Get(':code')
  @UseGuards(IdentityGuard)
  view(@CurrentStudent() student: Student, @Param('code') code: string) {
    return this.rooms.view(student, code);
  }

  @Post(':code/answers')
  @UseGuards(IdentityGuard)
  @HttpCode(200)
  answer(@CurrentStudent() student: Student, @Param('code') code: string, @Body(new ZodPipe(roomAnswerSchema)) body: RoomAnswer) {
    return this.rooms.answer(student, code, body);
  }

  @Post(':code/advance')
  @UseGuards(IdentityGuard)
  @HttpCode(200)
  advance(@CurrentStudent() student: Student, @Param('code') code: string, @Body(new ZodPipe(advanceRoomSchema)) body: AdvanceRoom) {
    return this.rooms.advance(student, code, body.from);
  }

  @Post(':code/finish')
  @UseGuards(IdentityGuard)
  @HttpCode(200)
  finish(@CurrentStudent() student: Student, @Param('code') code: string) {
    return this.rooms.finish(student, code);
  }

  /**
   * Server-sent events: `update` whenever the room changes. Carries no data, so it needs no token
   * (EventSource cannot send headers); clients refetch the room with their own identity.
   */
  @Sse(':code/events')
  @Header('Cache-Control', 'no-cache, no-transform')
  @Header('X-Accel-Buffering', 'no')
  stream(@Param('code') code: string) {
    return this.events.stream(normalizeRoomCode(code));
  }
}
