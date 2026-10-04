import { Body, Controller, Get, Header, HttpCode, Post, UseGuards } from '@nestjs/common';
import { tryAnswerSchema, type AdminExercise, type DetailedGrading, type TryAnswer } from '@nivela/shared';
import { BankService } from '../bank/bank.service.js';
import { AdminGuard } from '../common/identity.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { GradingService } from '../grading/grading.service.js';
import { PrismaService } from '../prisma.service.js';

/** Highest criterion id used in the bank (`c1`–`c4`); defines the CSV columns. */
const MAX_CRITERIA = 4;

/** Team-only endpoints: bank review, rubric calibration and attempt export (HT-02). */
@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    private readonly bank: BankService,
    private readonly grading: GradingService,
    private readonly prisma: PrismaService,
  ) {}

  /** The whole bank, including exercises pending review. */
  @Get('exercises')
  exercises(): AdminExercise[] {
    return this.bank.all().map(({ file: _file, ...e }) => e);
  }

  /** Grading lab: grades any answer without recording it as an attempt. */
  @Post('grade')
  @HttpCode(200)
  grade(@Body(new ZodPipe(tryAnswerSchema)) body: TryAnswer): Promise<DetailedGrading> {
    return this.grading.tryAnswer(this.bank.get(body.exerciseId), body.answer);
  }

  /** Reloads the bank from disk without restarting the API. */
  @Post('bank/sync')
  @HttpCode(200)
  async syncBank() {
    await this.bank.sync();
    return { exercises: this.bank.all().length };
  }

  /** Every attempt as CSV, with the verdict per criterion for the agreement study (HT-02, OE-3). */
  @Get('attempts.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="nivela-attempts.csv"')
  async attemptsCsv(): Promise<string> {
    const attempts = await this.prisma.attempt.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        verdicts: true,
        exerciseVersion: { select: { exerciseId: true, exercise: { select: { level: true, type: true } } } },
      },
    });
    const criterionColumns = Array.from({ length: MAX_CRITERIA }, (_, i) => `c${i + 1}`);
    const columns = [
      'attempt_id', 'created_at', 'student_id', 'exercise_id', 'exercise_version_id', 'level', 'type', 'context',
      'session_id', 'placement_test_id', 'status', 'score', 'band', ...criterionColumns,
      'feedback', 'answer', 'provider', 'model', 'latency_ms', 'writing_time_ms', 'error',
    ];

    const rows = attempts.map((a) => {
      const verdicts = new Map(a.verdicts.map((v) => [v.criterionId, v.verdict]));
      const { exerciseId, exercise } = a.exerciseVersion;
      return [
        a.id, a.createdAt.toISOString(), a.studentId, exerciseId, a.exerciseVersionId, exercise.level, exercise.type, a.context,
        a.sessionId, a.placementTestId, a.status, a.score, a.band, ...criterionColumns.map((c) => verdicts.get(c)),
        a.feedback, a.answer, a.provider, a.model, a.latencyMs, a.writingTimeMs, a.error,
      ];
    });

    // The BOM makes Excel open the file as UTF-8 (accents and ñ).
    return '\uFEFF' + [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
}

/** Escapes a value as a CSV cell (RFC 4180). */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
