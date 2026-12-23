import { expect, it } from 'vitest';
import { training } from '../src/game/level';
import { createInitialState, resume } from '../src/game/state';

const after = (saved?: object) => {
  const state = createInitialState(training);
  resume(state, training, saved);
  return state;
};

it('keeps the player in place across a new build and leaves the rest fresh', () => {
  const state = after({ position: { x: -4, y: 0, z: 5 }, facing: 1, tick: 900, bounce: 10, discovered: true, companion: 'Test' });
  expect(state).toMatchObject({ position: { x: -4, y: 0, z: 5 }, facing: 1, tick: 0, bounce: 0, discovered: true, companion: 'Test' });
  // Standing on top of a block is fine.
  expect(after({ position: { x: 3, y: 1, z: -3 }, facing: 0 }).position).toEqual({ x: 3, y: 1, z: -3 });
});

it('goes back to the start instead of waking up inside something or trusting bad data', () => {
  const start = createInitialState(training);
  for (const saved of [undefined, {}, { position: { x: 3, y: 0, z: -3 }, facing: 0 }, { position: { x: NaN, y: 0, z: 0 }, facing: 0 }])
    expect(after(saved)).toEqual(start);
});
