import { Global, Module } from '@nestjs/common';
import { BankService } from './bank/bank.service.js';
import { AdminGuard, IdentityGuard } from './common/identity.js';
import { ENV, readEnv } from './config.js';
import { PrismaService } from './prisma.service.js';

/** Dependencies used by every module: environment, database, exercise bank and guards. */
@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => readEnv() }, PrismaService, BankService, IdentityGuard, AdminGuard],
  exports: [ENV, PrismaService, BankService, IdentityGuard, AdminGuard],
})
export class CoreModule {}
