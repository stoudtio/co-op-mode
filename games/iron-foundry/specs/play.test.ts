import { Raycaster, Scene, Vector3 } from 'three';
import { creations } from '../src/render/solids';
import { beforeAll, expect, it } from 'vitest';
import { level, training } from '../src/game/level';
import { createInitialState } from '../src/game/state';
import { step } from '../src/game/step';
import { createPhysics, disposePhysics, initPhysics } from '../src/game/physics';

beforeAll(async () => {
  await initPhysics();
});

function play(room = level) {
  const physics = createPhysics(room);
  const state = createInitialState(room);
  function advance(frames: number, moveZ = 0, jump = false, moveX = 0) {
    for (let i = 0; i < frames; i++) step(state, physics, { moveZ, jump, moveX });
  }
  return { state, advance, dispose: () => disposePhysics(physics) };
}

it('crosses the gap, discovers the core on landing and keeps a name through respawn', () => {
  const { state, advance, dispose } = play();
  advance(19, 1);
  advance(30, 1, true);
  expect(state.discovered).toBe(false);
  expect(state.position.y).toBeGreaterThan(1);
  advance(18, 1, true);
  expect(state.discovered).toBe(true);
  expect(state.grounded).toBe(true);
  expect(state.position.y).toBe(0.65);
  state.companion = 'Test';
  advance(28, 0, false, 1);
  advance(60);
  expect(state.position.x).toBeCloseTo(0);
  expect(state.position.z).toBeCloseTo(0);
  expect(state.companion).toBe('Test');
  dispose();
});

it('rescues a late jump but never repeats on a held key', () => {
  const { state, advance, dispose } = play();
  advance(36, 1);
  expect(state.grounded).toBe(false);
  advance(1, 1, true);
  expect(state.velocity.y).toBeGreaterThan(0);
  advance(22, 1, true);
  advance(50, 0, true);
  expect(state.grounded).toBe(true);
  dispose();
});

it('keeps practice disposable and multiplies launch height by ten', () => {
  function peak(bounce: 0 | 1 | 10) {
    const { state, advance, dispose } = play(training);
    state.pad = { ...state.position };
    state.bounce = bounce;
    let max = 0;
    for (let i = 0; i < 115; i++) {
      advance(1);
      max = Math.max(max, state.position.y);
    }
    expect(state.discovered).toBe(false);
    dispose();
    return max;
  }
  expect(peak(0)).toBe(0);
  expect(peak(10) / peak(1)).toBeCloseTo(10, 0);
  expect(createInitialState(training).bounce).toBe(0);
});

const solid = {
  group: 1,
  shape: 'box' as const,
  color: '#ff8800',
  x: 0,
  y: 1,
  z: 2,
  width: 2,
  height: 1,
  depth: 2,
  spin: 0,
  bob: 0,
  speed: 0,
  spring: 0,
};
it('rides animated creations, then launches on spring contact', () => {
  const { state, advance, dispose } = play(training);
  state.scene = [{ ...solid, bob: 0.4, speed: 2, spin: 1 }];
  state.position.y = 2;
  advance(120);
  expect(state.position.y).toBeCloseTo(1.5 + 0.4 * Math.sin(4), 5);
  state.scene = [{ ...solid, shape: 'cylinder', spring: 15 }];
  state.position.y = 1.5;
  advance(1);
  expect(state.velocity.y).toBe(15);
  expect(state.grounded).toBe(false);
  dispose();
});

it('lets the player fall through a ring but supports the rim', () => {
  const { state, advance, dispose } = play(training);
  state.scene = [{ ...solid, shape: 'torus' }];
  state.position.y = 2;
  advance(40);
  expect(state.position.y).toBe(0);
  state.position.x = 0.7;
  state.position.y = 2;
  advance(40);
  expect(state.position.y).toBeCloseTo(1.5);
  dispose();
});

function rocket() {
  const body = { ...solid, x: 3, spin: 1.5, shape: 'cylinder' as const };
  const fin = { ...body, shape: 'box' as const, width: 2, depth: 0.3 };
  return [
    body,
    { ...body, shape: 'cone' as const, y: 2 },
    { ...body, y: 3 },
    { ...body, y: 4 },
    { ...fin, x: 5 },
    { ...fin, x: 1 },
    { ...fin, z: 4, depth: 2, width: 0.3 },
    { ...fin, z: 0, depth: 2, width: 0.3 },
  ];
}

it('targets the rotated fin of an eight-part rocket around its offset body', () => {
  const state = createInitialState(training);
  state.scene = rocket();
  const built = creations(new Scene());
  built.update(state);
  state.time = Math.PI / 3;
  built.update(state);
  const ray = new Raycaster(new Vector3(3, 5, -0.7), new Vector3(0, -1, 0));
  const hit = ray.intersectObjects(built.meshes, false)[0]!;
  expect(hit.object === built.meshes[4]).toBe(true);
  expect(hit.object.name).toBe('group-1');
  expect(hit.point.y).toBeCloseTo(1.5);
  expect(state.scene[4]!.x).toBe(5);
});

it('lands on a rotating fin and rides it through a further quarter turn', () => {
  const { state, advance, dispose } = play(training);
  state.scene = rocket();
  state.time = Math.PI / 3 - 1 / 60;
  Object.assign(state.position, { x: 3, y: 1.505, z: -0.7 });
  state.grounded = false;
  state.velocity.y = -1;
  advance(1);
  expect(state.grounded).toBe(true);
  expect(state.position.y).toBeCloseTo(1.5);
  advance(63);
  expect(state.position.x).toBeCloseTo(3 + 2.7 * Math.cos(state.time * 1.5));
  expect(state.position.z).toBeCloseTo(2 - 2.7 * Math.sin(state.time * 1.5));
  expect(state.grounded).toBe(true);
  dispose();
});

it('leaves no spring contact behind when the fins rotate away', () => {
  const { state, advance, dispose } = play(training);
  state.scene = rocket().map((part) => ({ ...part, spring: 15 }));
  state.time = Math.PI / 6;
  Object.assign(state.position, { x: 5, y: 1.5, z: 2 });
  advance(1);
  expect(state.velocity.y).toBeLessThan(0);
  expect(state.grounded).toBe(false);
  dispose();
});
