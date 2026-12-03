import { z } from 'zod';
import { LEVELS, MAX_ANSWER_LENGTH, MIN_ANSWER_LENGTH, WORLDS, type Avatar, type Band, type Level, type World } from './constants.js';
import type { PublicExercise } from './exercise.js';

/**
 * Multiplayer room (HU-11 to HU-16): a host projects the room, every participant answers from a phone.
 * Each round follows Peer Instruction with open answers: answer → see how the group answered → answer again.
 *
 * @packageDocumentation
 */

/** Characters of a room code: no 0/O or 1/I, so it can be read aloud and typed from a projector. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

/** Rounds a host can choose for a room. */
export const MIN_ROOM_ROUNDS = 1;
export const MAX_ROOM_ROUNDS = 8;
export const DEFAULT_ROOM_ROUNDS = 3;

/** Participants a room accepts. */
export const MAX_ROOM_PARTICIPANTS = 60;

/**
 * Below this many first-turn answers there is no distribution to compare: answers are shown one by one
 * (HU-12, scenario 2) and the second turn is skipped (HU-14, scenario 3).
 */
export const MIN_ANSWERS_TO_COMPARE = 3;

/** Most groups the distribution of interpretations shows. */
export const MAX_ANSWER_GROUPS = 5;

/** In a tournament, at least this many participants reach the next round (HU-16). */
export const MIN_TOURNAMENT_FINALISTS = 2;

/**
 * Phases of a room. Inside a round: `answering` (first turn) → `revealed` (the group's distribution)
 * → `second` (second turn) → `results`. A round with too few answers skips `second`.
 */
export const ROOM_PHASES = ['lobby', 'answering', 'revealed', 'second', 'results', 'finished'] as const;
export type RoomPhase = (typeof ROOM_PHASES)[number];

/** `classic`: everybody plays every round. `tournament`: the lower half becomes spectators after each round (HU-16). */
export const ROOM_MODES = ['classic', 'tournament'] as const;
export type RoomMode = (typeof ROOM_MODES)[number];

export const ROOM_MODE_NAME: Record<RoomMode, string> = { classic: 'Clásica', tournament: 'Torneo' };

/** Generates a room code with {@link ROOM_CODE_ALPHABET}. */
export function generateRoomCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  return code;
}

/** Normalizes what a participant typed: upper case, no spaces or dashes. */
export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Picks the exercises of a room: one per round, alternating the chosen worlds so each round says
 * which world it belongs to (HU-15, scenario 2). Avoids repeating an exercise while there are others.
 *
 * @param available Presentable exercise ids at the room level, by world.
 * @returns Exercises with their world, in round order.
 * @throws If a chosen world has no exercises (the caller checks with {@link worldsWithoutContent} first).
 */
export function pickRoomExercises(
  worlds: readonly World[],
  available: Partial<Record<World, string[]>>,
  rounds: number,
  random: () => number = Math.random,
): { world: World; exerciseId: string }[] {
  const pools = new Map(worlds.map((w) => [w, shuffle(available[w] ?? [], random)]));
  const used = new Map(worlds.map((w) => [w, 0]));
  const picked: { world: World; exerciseId: string }[] = [];
  for (let round = 0; round < rounds; round++) {
    const world = worlds[round % worlds.length]!;
    const pool = pools.get(world)!;
    if (pool.length === 0) throw new Error(`World ${world} has no exercises`);
    const index = used.get(world)!;
    picked.push({ world, exerciseId: pool[index % pool.length]! });
    used.set(world, index + 1);
  }
  return picked;
}

/** Worlds of a room without presentable exercises at its level (HU-15, scenario 3). */
export function worldsWithoutContent(worlds: readonly World[], available: Partial<Record<World, string[]>>): World[] {
  return worlds.filter((w) => (available[w]?.length ?? 0) === 0);
}

/** A participant's standing in a tournament. */
export type Standing = { studentId: string; points: number; writingTimeMs: number };

/**
 * Who continues after a tournament round (HU-16): the upper half by points, at least
 * {@link MIN_TOURNAMENT_FINALISTS}. Ties at the cut are broken by the lower accumulated writing time;
 * participants still tied after that all continue. Participants in `absent` did not answer the round
 * and are never cut for it.
 *
 * @returns Ids of the participants who continue.
 */
export function tournamentSurvivors(standings: Standing[], absent: ReadonlySet<string> = new Set()): string[] {
  // Whoever missed the round (left and came back, lost the connection) is not cut for it:
  // they keep playing with 0 points for that round. The cut applies to those who answered.
  const answered = standings.filter((s) => !absent.has(s.studentId));
  const kept = standings.filter((s) => absent.has(s.studentId)).map((s) => s.studentId);
  return [...kept, ...cutUpperHalf(answered)];
}

function cutUpperHalf(standings: Standing[]): string[] {
  if (standings.length <= MIN_TOURNAMENT_FINALISTS) return standings.map((s) => s.studentId);
  const keep = Math.max(MIN_TOURNAMENT_FINALISTS, Math.ceil(standings.length / 2));
  const ranked = [...standings].sort((a, b) => b.points - a.points || a.writingTimeMs - b.writingTimeMs);
  const cut = ranked[keep - 1]!;
  return ranked.filter((s, i) => i < keep || (s.points === cut.points && s.writingTimeMs === cut.writingTimeMs)).map((s) => s.studentId);
}

/**
 * Score that counts for a participant in a round: the second-turn answer if there is one
 * (a confirmed answer keeps the first-turn score), otherwise the first.
 */
export function finalRoundScore(first: number | null, second: number | null): number | null {
  return second ?? first;
}

/** Base seconds per question in a timed room, by level: harder stages need more thought. */
export const TIMED_BASE_SECONDS: Record<Level, number> = { 1: 45, 2: 60, 3: 75, 4: 90 };
/** Longest time a timed question can get. */
export const MAX_TIMED_SECONDS = 120;
/**
 * Seconds after the deadline during which late answers are still accepted, so an answer sent
 * as the clock hits zero can finish grading before the room reveals the distribution.
 */
export const TIMED_GRACE_SECONDS = 8;

/**
 * Time to answer one question in a timed room: the level's base time plus 1 second for every
 * 12 characters of reading beyond 120, capped at {@link MAX_TIMED_SECONDS}. Speed never adds points.
 */
export function roundSeconds(exercise: { level: Level; stimulus: string; question: string; alteredPremise?: string | undefined }): number {
  const reading = exercise.stimulus.length + exercise.question.length + (exercise.alteredPremise?.length ?? 0);
  const extra = Math.max(0, Math.ceil((reading - 120) / 12));
  return Math.min(MAX_TIMED_SECONDS, TIMED_BASE_SECONDS[exercise.level] + extra);
}

/** The second turn of a timed room gets this share of the first turn's time. */
export const SECOND_TURN_TIME_SHARE = 0.6;

// ---------------------------------------------------------------- HTTP contract

export const createRoomSchema = z.object({
  worlds: z
    .array(z.enum(WORLDS))
    .min(1, 'Elige al menos un mundo')
    .refine((w) => new Set(w).size === w.length, 'Cada mundo una sola vez'),
  level: z
    .number()
    .int()
    .refine((n): n is Level => (LEVELS as readonly number[]).includes(n), 'Elige un nivel del 1 al 4'),
  rounds: z.number().int().min(MIN_ROOM_ROUNDS).max(MAX_ROOM_ROUNDS),
  mode: z.enum(ROOM_MODES),
  /** The host answers too, from the projected screen. */
  hostPlays: z.boolean().default(false),
  /** Show who wrote each answer in the round results; anonymous by default (HU-12, scenario 3). */
  showNames: z.boolean().default(false),
  /** Answer again after seeing the group (HU-14). On by default in classic rooms. */
  secondTurn: z.boolean().default(true),
  /** Each question has a countdown and the room reveals itself when it ends. */
  timed: z.boolean().default(false),
});
export type CreateRoom = z.infer<typeof createRoomSchema>;

/** First or second turn answer. In the second turn `keep: true` confirms the first answer (HU-14, scenario 2). */
export const roomAnswerSchema = z.union([
  z.object({
    answer: z.string().trim().min(MIN_ANSWER_LENGTH, 'Escribe tu respuesta antes de enviar').max(MAX_ANSWER_LENGTH),
    writingTimeMs: z.number().int().nonnegative().max(24 * 60 * 60 * 1000),
  }),
  z.object({ keep: z.literal(true) }),
]);
export type RoomAnswer = z.infer<typeof roomAnswerSchema>;

/** The host moves the room forward. `from` guards against double clicks and stale screens. */
export const advanceRoomSchema = z.object({ from: z.enum(ROOM_PHASES) });
export type AdvanceRoom = z.infer<typeof advanceRoomSchema>;

/** Error code when a chosen world has no exercises at the room level (HU-15, scenario 3). */
export const WORLDS_WITHOUT_CONTENT = 'WORLDS_WITHOUT_CONTENT';

export type RoomParticipantView = { nickname: string; avatar: Avatar; answered: boolean; eliminated: boolean };

/** How the group answered, without names (HU-12, scenario 3). */
export type AnswerDistribution =
  | { mode: 'groups'; total: number; groups: { label: string; count: number }[] }
  | { mode: 'individual'; total: number; answers: string[] };

/** A room answer as its author sees it. Score, band and feedback stay `null` until the round results. */
export type RoomGrading = { answer: string; score: number | null; band: Band | null; feedback: string | null };

/** What a participant sees of their own round. */
export type MyRound = {
  first: RoomGrading | null;
  second: (RoomGrading & { confirmed: boolean }) | null;
  /** The second turn scored higher than the first (HU-14, scenario 1). */
  improved: boolean;
};

/** One final answer of the round as everybody sees it in the results. `nickname` is `null` in anonymous rooms. */
export type RoundAnswerView = {
  nickname: string | null;
  avatar: Avatar | null;
  answer: string;
  score: number;
  band: Band;
  improved: boolean;
  me: boolean;
};

/** Round summary for the projected screen. */
export type RoundSummary = {
  answered: number;
  firstAverage: number;
  finalAverage: number;
  improved: number;
  confirmed: number;
  bands: Record<Band, number>;
};

export type StandingView = { nickname: string; avatar: Avatar; points: number; eliminated: boolean; me: boolean };

/** Group report for the host when the room finishes (HU-13). */
export type RoomReport =
  | { available: false; reason: string }
  | {
      available: true;
      participantCount: number;
      averageImprovement: number;
      /** Per participant, for the teacher's export: final score of each round and total. */
      participants: { nickname: string; rounds: (number | null)[]; total: number }[];
      rounds: {
        number: number;
        world: World;
        title: string;
        finalAverage: number;
        /** Interpretations whose average stayed below the passing score, most frequent first. */
        confusions: { label: string; count: number; share: number }[];
        /** Rubric ideas the group missed most often, for the next class. */
        review: string[];
      }[];
      recommendation: string;
    };

export type PublicRoom = {
  code: string;
  role: 'host' | 'player';
  hostNickname: string;
  worlds: World[];
  level: Level;
  mode: RoomMode;
  hostPlays: boolean;
  showNames: boolean;
  secondTurn: boolean;
  timed: boolean;
  phase: RoomPhase;
  roundNumber: number;
  /** Server clock when the view was built, so clients can correct their own clock for countdowns. */
  serverNow: string;
  roundCount: number;
  participants: RoomParticipantView[];
  /** Current round; `null` in the lobby. */
  round: {
    world: World;
    exercise: PublicExercise;
    answeredFirst: number;
    answeredSecond: number;
    /** Participants who may answer this round (not spectators). */
    playing: number;
    distribution: AnswerDistribution | null;
    secondTurnSkipped: boolean;
    summary: RoundSummary | null;
    /** End of the current turn in a timed room (ISO time); `null` otherwise. */
    deadline: string | null;
    /** Final answers of the round, best first; shown to everybody in the results. */
    answers: RoundAnswerView[] | null;
  } | null;
  /** Participant's own state; for the host only when the host plays. */
  me: {
    nickname: string;
    eliminated: boolean;
    round: MyRound | null;
  } | null;
  standings: StandingView[] | null;
  /** Host only, once the room is finished. */
  report: RoomReport | null;
};

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/** A room the student is in that has not finished, to offer going back to it. */
export type ActiveRoom = { code: string; role: 'host' | 'player'; phase: RoomPhase; hostNickname: string } | null;
