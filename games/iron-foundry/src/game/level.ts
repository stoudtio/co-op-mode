import type { Level } from './types';

// The foundry as data. The renderer builds meshes from it and physics builds
// colliders from it, so one edit here changes both.
export const level: Level = {
  name: 'The Foundry',
  spawn: { x: 0, y: 1, z: 0 },
  boxes: [
    {
      id: 'floor',
      kind: 'floor',
      center: { x: 0, y: -0.5, z: 0 },
      halfExtents: { x: 20, y: 0.5, z: 20 },
    },
  ],
};
