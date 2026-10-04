import { Controller, Get, Module } from '@nestjs/common';
import { AdminController } from './admin/admin.controller.js';
import { CoreModule } from './core.module.js';
import { GradingModule } from './grading/grading.module.js';
import { PlacementController } from './placement/placement.controller.js';
import { PlacementService } from './placement/placement.service.js';
import { ProgressService } from './progress/progress.service.js';
import { SessionsController } from './sessions/sessions.controller.js';
import { SessionsService } from './sessions/sessions.service.js';
import { StudentsController } from './students/students.controller.js';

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
  controllers: [HealthController, StudentsController, PlacementController, SessionsController, AdminController],
  providers: [ProgressService, PlacementService, SessionsService],
})
export class AppModule {}
