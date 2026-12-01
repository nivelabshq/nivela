import { Controller, Get, Module } from '@nestjs/common';
import { AdminController } from './admin/admin.controller.js';
import { CoreModule } from './core.module.js';
import { GradingModule } from './grading/grading.module.js';
import { PlacementController } from './placement/placement.controller.js';
import { PlacementService } from './placement/placement.service.js';
import { ProgressService } from './progress/progress.service.js';
import { RoomEventsService } from './rooms/room-events.service.js';
import { RoomsController } from './rooms/rooms.controller.js';
import { RoomsService } from './rooms/rooms.service.js';
import { SessionsController } from './sessions/sessions.controller.js';
import { SessionsService } from './sessions/sessions.service.js';
import { StudentsController } from './students/students.controller.js';

/** Liveness endpoint for the container healthcheck and uptime monitoring. */
@Controller()
class HealthController {
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Module({
  imports: [CoreModule, GradingModule],
  controllers: [HealthController, StudentsController, PlacementController, SessionsController, RoomsController, AdminController],
  providers: [ProgressService, PlacementService, SessionsService, RoomsService, RoomEventsService],
})
export class AppModule {}
