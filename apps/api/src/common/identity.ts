import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ADMIN_HEADER, TOKEN_HEADER } from '@nivela/shared';
import type { Request } from 'express';
import { ENV, type Env } from '../config.js';
import type { Student } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';

/** Random device token, impossible to guess. Only its hash is stored. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

type RequestWithStudent = Request & { student?: Student };

const ONE_HOUR_MS = 60 * 60 * 1000;

/** Resolves the student from the device token header (HU-10). */
@Injectable()
export class IdentityGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestWithStudent>();
    const token = req.header(TOKEN_HEADER);
    if (!token) throw new UnauthorizedException({ message: 'Falta el token del dispositivo' });

    const student = await this.prisma.student.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!student) throw new UnauthorizedException({ message: 'Token desconocido' });

    // Last-seen is only refreshed hourly to avoid a write on every request.
    if (Date.now() - student.lastSeenAt.getTime() > ONE_HOUR_MS) {
      await this.prisma.student.update({ where: { id: student.id }, data: { lastSeenAt: new Date() } });
    }
    req.student = student;
    return true;
  }
}

/** Injects the student resolved by {@link IdentityGuard}. */
export const CurrentStudent = createParamDecorator((_: unknown, ctx: ExecutionContext): Student => {
  const student = ctx.switchToHttp().getRequest<RequestWithStudent>().student;
  if (!student) throw new Error('CurrentStudent requires IdentityGuard');
  return student;
});

/** Allows the request only with the admin token, compared in constant time. */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(ctx: ExecutionContext): boolean {
    const received = Buffer.from(ctx.switchToHttp().getRequest<Request>().header(ADMIN_HEADER) ?? '');
    const expected = Buffer.from(this.env.ADMIN_TOKEN);
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new ForbiddenException({ message: 'Acceso solo para el equipo' });
    }
    return true;
  }
}
