import { Global, Module } from '@nestjs/common';
import { AdminGuard, IdentityGuard } from './common/identity.js';
import { ENV, readEnv } from './config.js';
import { PrismaService } from './prisma.service.js';

/** Dependencies used by every module: environment, database and guards. */
@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => readEnv() }, PrismaService, IdentityGuard, AdminGuard],
  exports: [ENV, PrismaService, IdentityGuard, AdminGuard],
})
export class CoreModule {}
