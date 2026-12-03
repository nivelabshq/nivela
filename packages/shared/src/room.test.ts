import { describe, expect, it } from 'vitest';
import {
  createRoomSchema,
  finalRoundScore,
  generateRoomCode,
  normalizeRoomCode,
  pickRoomExercises,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  MAX_TIMED_SECONDS,
  roomAnswerSchema,
  roundSeconds,
  TIMED_BASE_SECONDS,
  tournamentSurvivors,
  worldsWithoutContent,
} from './index.js';

/** Deterministic pseudo-random sequence for repeatable tests. */
function seeded(seed = 1) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

describe('room codes (HU-11)', () => {
  it('generates codes of the fixed length with unambiguous characters', () => {
    const random = seeded(7);
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode(random);
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      expect([...code].every((c) => ROOM_CODE_ALPHABET.includes(c))).toBe(true);
      expect(code).not.toMatch(/[01OI]/);
    }
  });

  it('normalizes what a participant types', () => {
    expect(normalizeRoomCode(' ab-c d3 ')).toBe('ABCD3');
  });
});

describe('pickRoomExercises (HU-15)', () => {
  const available = { verbal_reasoning: ['vr1', 'vr2'], math: ['ma1', 'ma2', 'ma3'] };

  it('alternates the chosen worlds round by round', () => {
    const picked = pickRoomExercises(['verbal_reasoning', 'math'], available, 5, seeded(3));
    expect(picked.map((p) => p.world)).toEqual(['verbal_reasoning', 'math', 'verbal_reasoning', 'math', 'verbal_reasoning']);
  });

  it('does not repeat an exercise while the world has others', () => {
    const picked = pickRoomExercises(['math'], available, 3, seeded(5));
    expect(new Set(picked.map((p) => p.exerciseId)).size).toBe(3);
  });

  it('reuses exercises only when the world runs out', () => {
    const picked = pickRoomExercises(['verbal_reasoning'], available, 4, seeded(9));
    expect(picked).toHaveLength(4);
    expect(new Set(picked.map((p) => p.exerciseId))).toEqual(new Set(['vr1', 'vr2']));
  });

  it('reports the worlds without content (HU-15, scenario 3)', () => {
    expect(worldsWithoutContent(['verbal_reasoning', 'science'], available)).toEqual(['science']);
  });
});

describe('tournamentSurvivors (HU-16)', () => {
  it('keeps the upper half by points', () => {
    const survivors = tournamentSurvivors([
      { studentId: 'a', points: 100, writingTimeMs: 9 },
      { studentId: 'b', points: 40, writingTimeMs: 1 },
      { studentId: 'c', points: 80, writingTimeMs: 5 },
      { studentId: 'd', points: 20, writingTimeMs: 1 },
    ]);
    expect(survivors.sort()).toEqual(['a', 'c']);
  });

  it('breaks a tie at the cut with the lower accumulated time (scenario 2)', () => {
    const survivors = tournamentSurvivors([
      { studentId: 'a', points: 100, writingTimeMs: 9 },
      { studentId: 'slow', points: 70, writingTimeMs: 20 },
      { studentId: 'fast', points: 70, writingTimeMs: 10 },
      { studentId: 'd', points: 10, writingTimeMs: 1 },
    ]);
    expect(survivors.sort()).toEqual(['a', 'fast']);
  });

  it('lets everybody still tied after the time continue', () => {
    const survivors = tournamentSurvivors([
      { studentId: 'a', points: 100, writingTimeMs: 9 },
      { studentId: 'b', points: 70, writingTimeMs: 10 },
      { studentId: 'c', points: 70, writingTimeMs: 10 },
      { studentId: 'd', points: 10, writingTimeMs: 1 },
    ]);
    expect(survivors.sort()).toEqual(['a', 'b', 'c']);
  });

  it('never cuts whoever missed the round, who keeps playing with 0 points', () => {
    const survivors = tournamentSurvivors(
      [
        { studentId: 'a', points: 100, writingTimeMs: 9 },
        { studentId: 'b', points: 90, writingTimeMs: 9 },
        { studentId: 'c', points: 40, writingTimeMs: 9 },
        { studentId: 'd', points: 30, writingTimeMs: 9 },
        { studentId: 'left', points: 0, writingTimeMs: 0 },
      ],
      new Set(['left']),
    );
    expect(survivors.sort()).toEqual(['a', 'b', 'left']);
  });

  it('never eliminates below two finalists', () => {
    expect(tournamentSurvivors([{ studentId: 'a', points: 0, writingTimeMs: 0 }, { studentId: 'b', points: 100, writingTimeMs: 0 }]).sort()).toEqual(['a', 'b']);
  });
});

describe('room answers (HU-14)', () => {
  it('counts the second turn, or the first when there is none', () => {
    expect(finalRoundScore(40, 100)).toBe(100);
    expect(finalRoundScore(80, null)).toBe(80);
    expect(finalRoundScore(null, null)).toBeNull();
  });

  it('accepts keeping the first answer instead of writing a new one', () => {
    expect(roomAnswerSchema.safeParse({ keep: true }).success).toBe(true);
    expect(roomAnswerSchema.safeParse({ answer: 'corta', writingTimeMs: 1 }).success).toBe(false);
  });

  it('validates the room setup', () => {
    expect(createRoomSchema.safeParse({ worlds: ['math'], level: 2, rounds: 3, mode: 'classic' }).success).toBe(true);
    expect(createRoomSchema.safeParse({ worlds: [], level: 2, rounds: 3, mode: 'classic' }).success).toBe(false);
    expect(createRoomSchema.safeParse({ worlds: ['math', 'math'], level: 2, rounds: 3, mode: 'classic' }).success).toBe(false);
    expect(createRoomSchema.safeParse({ worlds: ['math'], level: 5, rounds: 3, mode: 'classic' }).success).toBe(false);
  });
});

describe('roundSeconds (timed rooms)', () => {
  const item = { stimulus: 'PANADERO : PAN :: CARPINTERO : ¿?', question: '¿Qué palabra completa la analogía y por qué?' };

  it('gives harder levels more time', () => {
    expect(roundSeconds({ ...item, level: 1 })).toBe(TIMED_BASE_SECONDS[1]);
    expect(roundSeconds({ ...item, level: 4 })).toBe(TIMED_BASE_SECONDS[4]);
  });

  it('adds reading time for long items, up to the cap', () => {
    const long = { level: 2 as const, stimulus: 'x'.repeat(360), question: '¿Por qué?' };
    expect(roundSeconds(long)).toBeGreaterThan(TIMED_BASE_SECONDS[2]);
    expect(roundSeconds({ ...long, stimulus: 'x'.repeat(5000) })).toBe(MAX_TIMED_SECONDS);
  });
});
