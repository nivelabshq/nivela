import { describe, expect, it } from 'vitest';
import {
  applySession,
  bandOf,
  buildLevelMap,
  computeScore,
  exerciseSchema,
  initialPlacementState,
  InvalidGraderOutputError,
  isPlacementFinished,
  LEVEL_STAGE,
  pickExercises,
  placementResult,
  recordPlacementAnswer,
  type Criterion,
  type PlacementState,
} from './index.js';

const criteria: Criterion[] = [
  { id: 'c1', description: 'Identifies the main idea of the stimulus', weight: 50 },
  { id: 'c2', description: 'Supports it with a detail from the stimulus', weight: 30 },
  { id: 'c3', description: 'Tells opinion from fact', weight: 20 },
];

describe('computeScore', () => {
  it('adds the weights according to the verdict on each criterion', () => {
    const score = computeScore(criteria, [
      { id: 'c1', verdict: 'meets', evidence: '' },
      { id: 'c2', verdict: 'partial', evidence: '' },
      { id: 'c3', verdict: 'missing', evidence: '' },
    ]);
    expect(score).toBe(65);
  });

  it('fails when the grader skips a criterion', () => {
    expect(() => computeScore(criteria, [{ id: 'c1', verdict: 'meets', evidence: '' }])).toThrow(InvalidGraderOutputError);
  });

  it('ignores criteria invented by the grader', () => {
    const score = computeScore(criteria, [
      { id: 'c1', verdict: 'meets', evidence: '' },
      { id: 'c2', verdict: 'meets', evidence: '' },
      { id: 'c3', verdict: 'meets', evidence: '' },
      { id: 'c9', verdict: 'missing', evidence: '' },
    ]);
    expect(score).toBe(100);
  });
});

describe('bandOf', () => {
  it.each([
    [100, 'correct'],
    [70, 'correct'],
    [69, 'partial'],
    [40, 'partial'],
    [39, 'incorrect'],
    [0, 'incorrect'],
  ])('%i → %s', (score, band) => {
    expect(bandOf(score)).toBe(band);
  });
});

function answer(scores: number[]): PlacementState {
  return scores.reduce((state, score) => recordPlacementAnswer(state, score), initialPlacementState());
}

describe('placement test (HU-06)', () => {
  it('moves up after two consecutive correct answers', () => {
    expect(answer([80]).currentLevel).toBe(2);
    expect(answer([80, 75]).currentLevel).toBe(3);
  });

  it('moves down after a wrong answer', () => {
    expect(answer([30]).currentLevel).toBe(1);
  });

  it('a wrong answer resets the streak', () => {
    expect(answer([80, 30, 80]).currentLevel).toBe(1);
    expect(answer([80, 30, 80, 80]).currentLevel).toBe(2);
  });

  it('stays within the level bounds', () => {
    expect(answer([0, 0, 0]).currentLevel).toBe(1);
    expect(answer([90, 90, 90, 90, 90, 90, 90, 90]).currentLevel).toBe(4);
  });

  it('records the level of the exercise actually answered', () => {
    const state = recordPlacementAnswer(initialPlacementState(), 80, 3);
    expect(state.answers[0]?.level).toBe(3);
    expect(state.currentLevel).toBe(2);
  });

  it('finishes after eight answers and assigns the final level with a rationale', () => {
    const state = answer([80, 80, 70, 30, 65, 70, 40, 90]);
    expect(isPlacementFinished(state)).toBe(true);
    const result = placementResult(state);
    expect(result.assignedLevel).toBe(state.currentLevel);
    expect(result.summary.reduce((sum, s) => sum + s.total, 0)).toBe(8);
    expect(result.rationale).toContain(`nivel ${result.assignedLevel}`);
    expect(result.rationale).toContain(LEVEL_STAGE[result.assignedLevel]);
  });
});

describe('level map (HU-08)', () => {
  it('without placement only level 1 is available', () => {
    expect(buildLevelMap(null, []).map((l) => l.status)).toEqual(['available', 'locked', 'locked', 'locked']);
  });

  it('placement unlocks up to the assigned level', () => {
    expect(buildLevelMap(3, []).map((l) => l.status)).toEqual(['available', 'available', 'available', 'locked']);
  });

  it('completing a level unlocks the next one', () => {
    const map = buildLevelMap(1, [{ level: 1, completed: true, bestScore: 72, sessionCount: 1 }]);
    expect(map.map((l) => l.status)).toEqual(['completed', 'available', 'locked', 'locked']);
  });
});

describe('level progress (HU-09)', () => {
  const base = { level: 1 as const, completed: false, bestScore: null, sessionCount: 0 };

  it('a session averaging 60 or more completes the level', () => {
    expect(applySession(base, 60).completed).toBe(true);
    expect(applySession(base, 59).completed).toBe(false);
  });

  it('keeps the best score', () => {
    const after85 = applySession(applySession(base, 70), 85);
    expect(after85.bestScore).toBe(85);
    const after60 = applySession(after85, 60);
    expect(after60.bestScore).toBe(85);
    expect(after60.sessionCount).toBe(3);
  });

  it('a worse retry does not un-complete the level', () => {
    expect(applySession(applySession(base, 80), 20).completed).toBe(true);
  });
});

describe('pickExercises (HU-09, scenario 3)', () => {
  const all = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

  it('prefers unseen exercises', () => {
    expect(new Set(pickExercises(all, ['a', 'b', 'c'], 4))).toEqual(new Set(['d', 'e', 'f', 'g']));
  });

  it('fills up with the exercises seen longest ago', () => {
    const picked = pickExercises(all, ['a', 'b', 'c', 'd', 'e', 'a'], 4);
    expect(picked.slice(0, 2).sort()).toEqual(['f', 'g']);
    expect(picked.slice(2)).toEqual(['b', 'c']);
  });

  it('never repeats an exercise', () => {
    expect(new Set(pickExercises(all, ['a', 'a', 'b'], 7)).size).toBe(7);
  });
});

describe('exercise schema', () => {
  const base = {
    id: 'vr-l2-11',
    world: 'verbal_reasoning',
    level: 2,
    type: 'short_inference',
    title: 'Bicicletas',
    stimulus: 'Muchos estudiantes llegan en bicicleta.',
    question: '¿Qué riesgo corren y por qué?',
    referenceAnswer: 'Circulan entre el tráfico sin ciclovía.',
    criteria: [
      { id: 'c1', description: 'Infers the risk of riding in traffic', weight: 40 },
      { id: 'c2', description: 'Connects it with the missing bike lane', weight: 60 },
    ],
    commonMistakes: ['Answering that they save money.'],
    source: { type: 'original' },
    review: { status: 'pending' },
  };

  it('accepts a topic of its own world', () => {
    expect(exerciseSchema.safeParse({ ...base, topic: 'economy' }).success).toBe(true);
  });

  it('rejects a topic of another world', () => {
    expect(exerciseSchema.safeParse({ ...base, topic: 'biology' }).success).toBe(false);
  });

  it('rejects an empty calibration list', () => {
    expect(exerciseSchema.safeParse({ ...base, source: { type: 'original', calibration: [] } }).success).toBe(false);
  });
});
