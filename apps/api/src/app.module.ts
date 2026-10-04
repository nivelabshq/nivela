import { Controller, Get, Module } from '@nestjs/common';
import { CoreModule } from './core.module.js';

/** Liveness endpoint used by Railway's healthcheck. */
@Controller()
class HealthController {
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Module({
  imports: [CoreModule],
  controllers: [HealthController],
})
export class AppModule {}
