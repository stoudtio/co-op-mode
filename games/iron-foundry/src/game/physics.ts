import RAPIER from '@dimforge/rapier3d-compat';
import type { Level } from './types';
import { WORLD_GRAVITY } from './tuning';

// Rapier (#28) contains no three.js and no DOM, so it lives inside src/game.
// The world is always rebuilt from the level plus GameState, never stored in
// GameState, which keeps hot reload simple.

let ready: Promise<void> | undefined;

/** Loads Rapier's WebAssembly once. Await it before createPhysics. */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

export type Physics = {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  level: Level;
};

export function createPhysics(level: Level): Physics {
  const world = new RAPIER.World({ x: 0, y: -WORLD_GRAVITY, z: 0 });
  for (const box of level.boxes) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(box.center.x, box.center.y, box.center.z),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(box.halfExtents.x, box.halfExtents.y, box.halfExtents.z),
      body,
    );
  }
  return { rapier: RAPIER, world, level };
}

export function disposePhysics(physics: Physics): void {
  physics.world.free();
}
