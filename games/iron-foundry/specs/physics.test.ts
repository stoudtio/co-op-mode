import { beforeAll, describe, expect, it } from 'vitest';
import { level } from '../src/game/level';
import { createPhysics, disposePhysics, initPhysics } from '../src/game/physics';
import { FIXED_DT } from '../src/game/tuning';

beforeAll(async () => {
  await initPhysics();
});

describe('physics', () => {
  it('builds one fixed collider per level box', () => {
    const physics = createPhysics(level);
    expect(physics.world.colliders.len()).toBe(level.boxes.length);
    disposePhysics(physics);
  });

  it('lets a dropped crate fall and rest on the foundry floor', () => {
    const physics = createPhysics(level);
    const { rapier, world } = physics;
    const crate = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(0, 5, 0));
    world.createCollider(rapier.ColliderDesc.cuboid(0.5, 0.5, 0.5), crate);
    world.timestep = FIXED_DT;
    for (let i = 0; i < 180; i++) world.step();

    const floorTop = 0;
    expect(crate.translation().y).toBeCloseTo(floorTop + 0.5, 1);
    expect(Math.abs(crate.linvel().y)).toBeLessThan(0.05);
    disposePhysics(physics);
  });
});
