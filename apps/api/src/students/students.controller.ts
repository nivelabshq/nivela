import { Body, Controller, Get, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import {
  createStudentSchema,
  updateAvatarSchema,
  type CreateStudent,
  type Profile,
  type StudentCreated,
  type UpdateAvatar,
} from '@nivela/shared';
import { CurrentStudent, generateToken, hashToken, IdentityGuard } from '../common/identity.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Student } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';
import { ProgressService } from '../progress/progress.service.js';

@Controller()
export class StudentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progress: ProgressService,
  ) {}

  /** Login-free sign-up with a nickname and an avatar, no email or password (HU-10). */
  @Post('students')
  async create(@Body(new ZodPipe(createStudentSchema)) body: CreateStudent): Promise<StudentCreated> {
    const token = generateToken();
    const student = await this.prisma.student.create({ data: { nickname: body.nickname, avatar: body.avatar, tokenHash: hashToken(token) } });
    return { token, nickname: student.nickname, avatar: student.avatar };
  }

  /** Changes the avatar of the current student. */
  @Patch('me/avatar')
  @HttpCode(200)
  @UseGuards(IdentityGuard)
  async updateAvatar(@CurrentStudent() student: Student, @Body(new ZodPipe(updateAvatarSchema)) body: UpdateAvatar): Promise<Profile> {
    const updated = await this.prisma.student.update({ where: { id: student.id }, data: { avatar: body.avatar } });
    return this.progress.profile(updated);
  }

  @Get('me')
  @UseGuards(IdentityGuard)
  me(@CurrentStudent() student: Student): Promise<Profile> {
    return this.progress.profile(student);
  }
}
