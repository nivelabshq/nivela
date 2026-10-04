import { Controller, Get, Module } from '@nestjs/common';
import { CoreModule } from './core.module.js';
import { GradingModule } from './grading/grading.module.js';

/** Liveness endpoint used by Railway's healthcheck. */
@Controller()
class HealthController {
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Module({
  imports: [CoreModule, GradingModule],
  controllers: [HealthController],
})
export class AppModule {}
