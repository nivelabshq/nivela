import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  BANDS,
  finalRoundScore,
  generateRoomCode,
  MAX_LEVEL,
  MAX_ROOM_PARTICIPANTS,
  MIN_ANSWERS_TO_COMPARE,
  normalizeRoomCode,
  PASSING_SCORE,
  pickRoomExercises,
  toPublicExercise,
  tournamentSurvivors,
  worldsWithoutContent,
  WORLD_NAME,
  WORLDS_WITHOUT_CONTENT,
  type AnswerDistribution,
  type ApiError,
  type Band,
  type CreateRoom,
  type Level,
  type MyRound,
  type PublicRoom,
  type RoomAnswer as RoomAnswerBody,
  type RoomGrading,
  type RoomPhase,
  type RoomReport,
  type RoundSummary,
  type StandingView,
  type World,
} from '@nivela/shared';
import { BankService } from '../bank/bank.service.js';
import { Prisma, type Student } from '../generated/prisma/client.js';
import { GradingService } from '../grading/grading.service.js';
import { PrismaService } from '../prisma.service.js';
import { RoomEventsService } from './room-events.service.js';

/** Distribution as stored: groups keep their authors so the report can relate them to scores. */
type StoredDistribution =
  | { mode: 'groups'; groups: { label: string; studentIds: string[] }[] }
  | { mode: 'individual'; answers: string[] };

const ROOM_INCLUDE = {
  host: true,
  participants: { include: { student: true }, orderBy: { joinedAt: 'asc' } },
  rounds: { orderBy: { number: 'asc' } },
  answers: { include: { attempt: { include: { verdicts: true } } } },
} as const satisfies Prisma.RoomInclude;

type LoadedRoom = Prisma.RoomGetPayload<{ include: typeof ROOM_INCLUDE }>;
type LoadedAnswer = LoadedRoom['answers'][number];

/** Multiplayer rooms (HU-11 to HU-16). */
@Injectable()
export class RoomsService {
  private readonly logger = new Logger(RoomsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bank: BankService,
    private readonly grading: GradingService,
    private readonly events: RoomEventsService,
  ) {}

  /**
   * Creates a room hosted by `host` with one exercise per round (HU-11, HU-15).
   *
   * @throws ConflictException with code {@link WORLDS_WITHOUT_CONTENT} if a chosen world has no approved exercises at the level.
   */
  async create(host: Student, body: CreateRoom): Promise<PublicRoom> {
    const level = body.level as Level;
    const available = Object.fromEntries(body.worlds.map((w) => [w, this.bank.presentable(w, level).map((e) => e.id)])) as Record<World, string[]>;
    const missing = worldsWithoutContent(body.worlds, available);
    if (missing.length > 0) {
      const names = missing.map((w) => WORLD_NAME[w]).join(', ');
      throw new ConflictException({
        code: WORLDS_WITHOUT_CONTENT,
        message: `${names} no tiene ejercicios aprobados de nivel ${level}. Quítalo de la selección para crear la sala.`,
      } satisfies ApiError);
    }
    const rounds = pickRoomExercises(body.worlds, available, body.rounds);

    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        const room = await this.prisma.room.create({
          data: {
            code: generateRoomCode(),
            hostId: host.id,
            worlds: body.worlds,
            level,
            mode: body.mode,
            roundCount: body.rounds,
            rounds: { create: rounds.map((r, i) => ({ number: i + 1, world: r.world, exerciseId: r.exerciseId })) },
          },
          select: { code: true },
        });
        return this.view(host, room.code);
      } catch (error) {
        // Code already taken: try another one.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
      }
    }
    throw new ConflictException({ message: 'No pudimos generar un código libre. Vuelve a intentarlo.' });
  }

  /**
   * Joins the room by code; joining again is harmless and the host just gets the host view (HU-11).
   * Once the room is finished, its host and participants can still open it, but nobody new can join.
   *
   * @throws NotFoundException if no active room has that code (HU-11, scenario 4).
   */
  async join(student: Student, rawCode: string): Promise<PublicRoom> {
    const code = normalizeRoomCode(rawCode);
    const room = await this.prisma.room.findUnique({ where: { code }, include: { _count: { select: { participants: true } } } });
    const notActive = () =>
      new NotFoundException({ message: 'Ese código no corresponde a ninguna sala activa. Revisa las letras con tu profesor o anfitrión.' });
    if (!room) throw notActive();
    if (room.hostId !== student.id) {
      const seat = await this.prisma.roomParticipant.findUnique({ where: { roomId_studentId: { roomId: room.id, studentId: student.id } } });
      // A finished room stays visible to its host and participants (report, final standings), but takes nobody new.
      if (!seat && room.phase === 'finished') throw notActive();
      if (!seat) {
        if (room._count.participants >= MAX_ROOM_PARTICIPANTS) throw new ConflictException({ message: 'La sala está llena.' });
        await this.prisma.roomParticipant.create({ data: { roomId: room.id, studentId: student.id } }).catch((error: unknown) => {
          if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
        });
        this.events.notify(code);
      }
    }
    return this.view(student, code);
  }

  /**
   * The room as `student` sees it: the host gets the projected view, a participant the phone view.
   *
   * @throws NotFoundException if the code does not exist.
   * @throws ForbiddenException if the student has not joined.
   */
  async view(student: Student, rawCode: string): Promise<PublicRoom> {
    const room = await this.load(rawCode);
    const isHost = room.hostId === student.id;
    const seat = room.participants.find((p) => p.studentId === student.id);
    if (!isHost && !seat) throw new ForbiddenException({ message: 'Primero únete a la sala.' });
    return this.toPublic(room, isHost ? null : student.id);
  }

  /**
   * Records a participant's answer in the current turn. First-turn and new second-turn answers are graded
   * right away; `keep` confirms the first answer without penalty (HU-14, scenario 2).
   *
   * @throws ConflictException if the room is not taking answers, or the participant already answered this turn.
   * @throws ForbiddenException if the participant is a spectator.
   */
  async answer(student: Student, rawCode: string, body: RoomAnswerBody): Promise<PublicRoom> {
    const room = await this.load(rawCode);
    const seat = room.participants.find((p) => p.studentId === student.id);
    if (!seat) throw new ForbiddenException({ message: 'Primero únete a la sala.' });
    if (seat.eliminatedAfterRound !== null) throw new ForbiddenException({ message: 'En esta ronda participas como espectador.' });
    if (room.phase !== 'answering' && room.phase !== 'second') throw new ConflictException({ message: 'Ahora no se reciben respuestas: mira la pantalla.' });

    const turn = room.phase === 'answering' ? 1 : 2;
    const roundNumber = room.currentRound;
    const mine = room.answers.filter((a) => a.roundNumber === roundNumber && a.studentId === student.id);
    if (mine.some((a) => a.turn === turn)) throw new ConflictException({ message: 'Ya enviaste tu respuesta en esta vuelta.' });

    let attemptId: string;
    let writingTimeMs = 0;
    let confirmed = false;
    if ('keep' in body) {
      const first = mine.find((a) => a.turn === 1);
      if (!first) throw new ConflictException({ message: 'No tienes una respuesta en la primera vuelta: escribe una.' });
      attemptId = first.attemptId;
      confirmed = true;
    } else {
      const round = room.rounds.find((r) => r.number === roundNumber)!;
      const result = await this.grading.gradeAndRecord({
        studentId: student.id,
        exercise: this.bank.get(round.exerciseId),
        answer: body.answer,
        writingTimeMs: body.writingTimeMs,
        context: 'room',
      });
      attemptId = result.attemptId;
      writingTimeMs = body.writingTimeMs;
    }

    try {
      await this.prisma.roomAnswer.create({
        data: { roomId: room.id, roundNumber, studentId: student.id, turn, attemptId, confirmed, writingTimeMs },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ message: 'Ya enviaste tu respuesta en esta vuelta.' });
      }
      throw error;
    }
    this.events.notify(room.code);
    return this.view(student, room.code);
  }

  /**
   * Moves the room to its next phase. Only the host can do it; `from` must match the current phase,
   * so a double click or a stale screen does nothing.
   */
  async advance(host: Student, rawCode: string, from: RoomPhase): Promise<PublicRoom> {
    const room = await this.load(rawCode);
    if (room.hostId !== host.id) throw new ForbiddenException({ message: 'Solo el anfitrión controla la sala.' });
    if (room.phase !== from) return this.toPublic(room, null);

    const round = room.currentRound;
    switch (room.phase) {
      case 'lobby':
        if (room.participants.length === 0) throw new ConflictException({ message: 'Espera a que se una al menos un participante.' });
        await this.moveTo(room.id, from, { phase: 'answering', currentRound: 1 });
        break;
      case 'answering': {
        const { distribution, skip } = await this.distribution(room);
        await this.prisma.$transaction([
          this.prisma.roomRound.update({
            where: { roomId_number: { roomId: room.id, number: round } },
            data: { distribution: distribution as Prisma.InputJsonValue, secondTurnSkipped: skip },
          }),
          this.prisma.room.updateMany({ where: { id: room.id, phase: from }, data: { phase: 'revealed' } }),
        ]);
        break;
      }
      case 'revealed': {
        const skipped = room.rounds.find((r) => r.number === round)?.secondTurnSkipped ?? true;
        await this.moveTo(room.id, from, { phase: skipped ? 'results' : 'second' });
        break;
      }
      case 'second':
        await this.moveTo(room.id, from, { phase: 'results' });
        break;
      case 'results':
        if (round >= room.roundCount) {
          await this.moveTo(room.id, from, { phase: 'finished', finishedAt: new Date() });
        } else {
          if (room.mode === 'tournament') await this.eliminate(room);
          await this.moveTo(room.id, from, { phase: 'answering', currentRound: round + 1 });
        }
        break;
      case 'finished':
        break;
    }
    this.events.notify(room.code);
    return this.view(host, room.code);
  }

  /** Ends the room at any moment (host only). */
  async finish(host: Student, rawCode: string): Promise<PublicRoom> {
    const room = await this.load(rawCode);
    if (room.hostId !== host.id) throw new ForbiddenException({ message: 'Solo el anfitrión controla la sala.' });
    if (room.phase !== 'finished') {
      await this.prisma.room.update({ where: { id: room.id }, data: { phase: 'finished', finishedAt: new Date() } });
      this.events.notify(room.code);
    }
    return this.view(host, room.code);
  }

  private async moveTo(roomId: string, from: RoomPhase, data: Prisma.RoomUpdateManyMutationInput) {
    await this.prisma.room.updateMany({ where: { id: roomId, phase: from }, data });
  }

  private async load(rawCode: string): Promise<LoadedRoom> {
    const room = await this.prisma.room.findUnique({ where: { code: normalizeRoomCode(rawCode) }, include: ROOM_INCLUDE });
    if (!room) throw new NotFoundException({ message: 'Ese código no corresponde a ninguna sala.' });
    return room;
  }

  /**
   * Distribution of the first-turn interpretations (HU-12). With fewer than {@link MIN_ANSWERS_TO_COMPARE}
   * answers they are shown one by one and the second turn is skipped (HU-14, scenario 3). If grouping fails,
   * the answers are shown one by one but the second turn still happens.
   */
  private async distribution(room: LoadedRoom): Promise<{ distribution: StoredDistribution; skip: boolean }> {
    const firsts = room.answers.filter((a) => a.roundNumber === room.currentRound && a.turn === 1);
    const texts = firsts.map((a) => a.attempt.answer);
    if (firsts.length < MIN_ANSWERS_TO_COMPARE) return { distribution: { mode: 'individual', answers: shuffle(texts) }, skip: true };

    const round = room.rounds.find((r) => r.number === room.currentRound)!;
    try {
      const groups = await this.grading.cluster(this.bank.get(round.exerciseId), texts);
      return {
        distribution: { mode: 'groups', groups: groups.map((g) => ({ label: g.label, studentIds: g.answers.map((i) => firsts[i]!.studentId) })) },
        skip: false,
      };
    } catch (error) {
      this.logger.warn(`Grouping failed in room ${room.code}: ${error instanceof Error ? error.message : String(error)}`);
      return { distribution: { mode: 'individual', answers: shuffle(texts) }, skip: false };
    }
  }

  /** Tournament cut after a round (HU-16): the lower half becomes spectators. */
  private async eliminate(room: LoadedRoom) {
    const alive = room.participants.filter((p) => p.eliminatedAfterRound === null).map((p) => p.studentId);
    const survivors = new Set(tournamentSurvivors(this.standings(room, alive, room.currentRound)));
    const out = alive.filter((id) => !survivors.has(id));
    if (out.length === 0) return;
    await this.prisma.roomParticipant.updateMany({
      where: { roomId: room.id, studentId: { in: out } },
      data: { eliminatedAfterRound: room.currentRound },
    });
  }

  /** Accumulated points (final score of each round) and writing time up to `upToRound`. */
  private standings(room: LoadedRoom, studentIds: string[], upToRound: number) {
    return studentIds.map((studentId) => {
      let points = 0;
      let writingTimeMs = 0;
      for (let n = 1; n <= upToRound; n++) {
        const { first, second } = turns(room.answers, n, studentId);
        const final = second ?? first;
        if (final?.attempt.score != null) points += final.attempt.score;
        writingTimeMs += (first?.writingTimeMs ?? 0) + (second?.writingTimeMs ?? 0);
      }
      return { studentId, points, writingTimeMs };
    });
  }

  private toPublic(room: LoadedRoom, viewerId: string | null): PublicRoom {
    const isHost = viewerId === null;
    const n = room.currentRound;
    const round = room.rounds.find((r) => r.number === n) ?? null;
    const inRound = (turn: number) => room.answers.filter((a) => a.roundNumber === n && a.turn === turn);
    const playingIds = room.participants.filter((p) => p.eliminatedAfterRound === null).map((p) => p.studentId);
    const answeredNow = new Set(inRound(room.phase === 'second' ? 2 : 1).map((a) => a.studentId));
    const showResults = room.phase === 'results' || room.phase === 'finished';

    const participants = room.participants.map((p) => ({
      nickname: p.student.nickname,
      avatar: p.student.avatar,
      answered: answeredNow.has(p.studentId),
      eliminated: p.eliminatedAfterRound !== null,
    }));

    const stored = round?.distribution as StoredDistribution | null | undefined;
    const distribution: AnswerDistribution | null =
      stored && room.phase !== 'answering'
        ? stored.mode === 'groups'
          ? {
              mode: 'groups',
              total: stored.groups.reduce((s, g) => s + g.studentIds.length, 0),
              groups: stored.groups.map((g) => ({ label: g.label, count: g.studentIds.length })),
            }
          : { mode: 'individual', total: stored.answers.length, answers: stored.answers }
        : null;

    const me = viewerId
      ? (() => {
          const seat = room.participants.find((p) => p.studentId === viewerId)!;
          return {
            nickname: seat.student.nickname,
            eliminated: seat.eliminatedAfterRound !== null,
            round: round ? myRound(room.answers, n, viewerId, showResults) : null,
          };
        })()
      : null;

    const standings: StandingView[] | null =
      room.mode === 'tournament' && n > 0
        ? this.standings(room, room.participants.map((p) => p.studentId), showResults ? n : n - 1)
            .map((s) => {
              const p = room.participants.find((x) => x.studentId === s.studentId)!;
              return { nickname: p.student.nickname, avatar: p.student.avatar, points: s.points, eliminated: p.eliminatedAfterRound !== null, me: s.studentId === viewerId };
            })
            .sort((a, b) => b.points - a.points)
        : null;

    return {
      code: room.code,
      role: isHost ? 'host' : 'player',
      hostNickname: room.host.nickname,
      worlds: room.worlds,
      level: room.level as Level,
      mode: room.mode,
      phase: room.phase,
      roundNumber: n,
      roundCount: room.roundCount,
      participants,
      round: round
        ? {
            world: round.world,
            exercise: toPublicExercise(this.bank.get(round.exerciseId)),
            answeredFirst: inRound(1).length,
            answeredSecond: inRound(2).length,
            playing: playingIds.length,
            distribution,
            secondTurnSkipped: round.secondTurnSkipped,
            summary: showResults && isHost ? summary(room.answers, n) : null,
          }
        : null,
      me,
      standings,
      report: isHost && room.phase === 'finished' ? this.report(room) : null,
    };
  }

  /** Group report for the host (HU-13): confusions that persisted and rubric ideas to review. */
  private report(room: LoadedRoom): RoomReport {
    const played = room.rounds.filter((r) => room.answers.some((a) => a.roundNumber === r.number));
    if (played.length === 0) return { available: false, reason: 'La sala terminó sin respuestas registradas: no hay datos suficientes para elaborar el informe.' };

    const improvements: number[] = [];
    const rounds = played.map((r) => {
      const exercise = this.bank.get(r.exerciseId);
      const students = [...new Set(room.answers.filter((a) => a.roundNumber === r.number).map((a) => a.studentId))];
      const finals: LoadedAnswer[] = [];
      const firstScore = new Map<string, number>();
      for (const id of students) {
        const { first, second } = turns(room.answers, r.number, id);
        if (first?.attempt.score != null) firstScore.set(id, first.attempt.score);
        const final = second ?? first;
        if (final?.attempt.score != null) finals.push(final);
        if (first?.attempt.score != null && second?.attempt.score != null) improvements.push(second.attempt.score - first.attempt.score);
      }

      const stored = r.distribution as StoredDistribution | null;
      const total = stored?.mode === 'groups' ? stored.groups.reduce((s, g) => s + g.studentIds.length, 0) : 0;
      const confusions =
        stored?.mode === 'groups'
          ? stored.groups
              .map((g) => {
                const scores = g.studentIds.map((id) => firstScore.get(id)).filter((s): s is number => s !== undefined);
                return { label: g.label, count: g.studentIds.length, share: Math.round((100 * g.studentIds.length) / Math.max(1, total)), avg: mean(scores) };
              })
              .filter((g) => g.avg < PASSING_SCORE)
              .map(({ label, count, share }) => ({ label, count, share }))
          : [];

      const misses = exercise.criteria
        .map((c) => {
          const judged = finals.flatMap((f) => f.attempt.verdicts.filter((v) => v.criterionId === c.id));
          const missed = judged.filter((v) => v.verdict !== 'meets').length;
          return { description: c.description, rate: judged.length ? missed / judged.length : 0 };
        })
        .filter((c) => c.rate >= 0.4)
        .sort((a, b) => b.rate - a.rate)
        .slice(0, 2)
        .map((c) => c.description);

      return { number: r.number, world: r.world, title: exercise.title, finalAverage: mean(finals.map((f) => f.attempt.score!)), confusions, review: misses };
    });

    const weakest = [...rounds].sort((a, b) => a.finalAverage - b.finalAverage)[0]!;
    const recommendation =
      weakest.finalAverage < PASSING_SCORE
        ? `En la próxima clase conviene repasar «${weakest.title}» (${WORLD_NAME[weakest.world]}): el grupo cerró esa ronda con ${weakest.finalAverage} de promedio.${weakest.review[0] ? ` Idea a reforzar: ${lowerFirst(weakest.review[0])}` : ''}`
        : `El grupo superó ${PASSING_SCORE} en todas las rondas. ${
            room.level < MAX_LEVEL ? `Pueden pasar al nivel ${room.level + 1}` : 'Pueden mantener el nivel 4 con otros ejercicios'
          }${room.worlds.length === 1 ? ' o probar una sala de tema surtido' : ''}.`;

    return {
      available: true,
      participants: new Set(room.answers.map((a) => a.studentId)).size,
      averageImprovement: mean(improvements),
      rounds,
      recommendation,
    };
  }
}

/** First and second turn answers of a participant in a round. */
function turns(answers: LoadedAnswer[], round: number, studentId: string) {
  const mine = answers.filter((a) => a.roundNumber === round && a.studentId === studentId);
  return { first: mine.find((a) => a.turn === 1), second: mine.find((a) => a.turn === 2) };
}

function grading(a: LoadedAnswer): RoomGrading | null {
  const { attempt } = a;
  if (attempt.score === null || attempt.band === null) return null;
  return { answer: attempt.answer, score: attempt.score, band: attempt.band, feedback: attempt.feedback ?? '' };
}

/** A participant's view of their own round. Scores and feedback appear only in the results phase. */
function myRound(answers: LoadedAnswer[], round: number, studentId: string, withGrades: boolean): MyRound {
  const { first, second } = turns(answers, round, studentId);
  const hide = (g: RoomGrading | null): RoomGrading | null => (g && !withGrades ? { answer: g.answer, score: null, band: null, feedback: null } : g);
  const firstGrading = first ? hide(grading(first)) : null;
  const secondGrading = second ? hide(grading(second)) : null;
  return {
    first: firstGrading,
    second: secondGrading ? { ...secondGrading, confirmed: second!.confirmed } : null,
    improved: withGrades && !second?.confirmed && (secondGrading?.score ?? -1) > (firstGrading?.score ?? Infinity),
  };
}

/** Round summary for the projected screen. */
function summary(answers: LoadedAnswer[], round: number): RoundSummary {
  const students = [...new Set(answers.filter((a) => a.roundNumber === round).map((a) => a.studentId))];
  const firsts: number[] = [];
  const finals: number[] = [];
  const bands = Object.fromEntries(BANDS.map((b) => [b, 0])) as Record<Band, number>;
  let improved = 0;
  let confirmed = 0;
  for (const id of students) {
    const { first, second } = turns(answers, round, id);
    const f = first?.attempt.score ?? null;
    const s = second?.attempt.score ?? null;
    const final = finalRoundScore(f, s);
    if (f !== null) firsts.push(f);
    if (final !== null) finals.push(final);
    const finalBand = (second ?? first)?.attempt.band;
    if (finalBand) bands[finalBand]++;
    if (second?.confirmed) confirmed++;
    else if (f !== null && s !== null && s > f) improved++;
  }
  return { answered: students.length, firstAverage: mean(firsts), finalAverage: mean(finals), improved, confirmed, bands };
}

function mean(values: number[]): number {
  return values.length ? Math.round(values.reduce((s, v) => s + v, 0) / values.length) : 0;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}
