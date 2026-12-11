import { beforeAll, describe, expect, it } from 'vitest';
import { level } from '../src/game/level';
import { createPhysics, disposePhysics, initPhysics } from '../src/game/physics';
import { createInitialState } from '../src/game/state';
import { step } from '../src/game/step';
import { FIXED_DT } from '../src/game/tuning';
import type { InputFrame } from '../src/game/types';

const idle: InputFrame = { moveX: 0, moveZ: 0, jump: false };

beforeAll(async () => {
  await initPhysics();
});

function run(steps: number) {
  const state = createInitialState(level);
  const physics = createPhysics(level);
  for (let i = 0; i < steps; i++) step(state, physics, idle);
  disposePhysics(physics);
  return state;
}

describe('step', () => {
  it('advances the tick and the clock by one fixed step', () => {
    const state = run(60);
    expect(state.tick).toBe(60);
    expect(state.time).toBeCloseTo(60 * FIXED_DT, 10);
  });

  it('is deterministic', () => {
    expect(run(120)).toEqual(run(120));
  });

  it('starts in the level it was given', () => {
    expect(run(0).levelName).toBe(level.name);
  });
});
