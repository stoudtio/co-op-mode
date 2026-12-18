import type { Level } from './types';

export const level: Level = {
  name: 'Iron Foundry',
  spawn: { x: 0, y: 0, z: 0 },
  boxes: [
    { id: 'floor', kind: 'floor', center: { x: 0, y: -0.5, z: 1.5 }, halfExtents: { x: 5, y: 0.5, z: 4.5 } },
    {
      id: 'platform',
      kind: 'solid',
      center: { x: 0, y: 0, z: -6.2 },
      halfExtents: { x: 2.5, y: 0.65, z: 2 },
    },
  ],
};

export const training: Level = {
  name: 'Practice room',
  spawn: { x: 0, y: 0, z: 2 },
  boxes: [
    { id: 'floor', kind: 'floor', center: { x: 0, y: -0.5, z: 0 }, halfExtents: { x: 7, y: 0.5, z: 7 } },
    { id: 'block', kind: 'solid', center: { x: 3, y: 0.5, z: -3 }, halfExtents: { x: 1, y: 0.5, z: 1 } },
  ],
};
