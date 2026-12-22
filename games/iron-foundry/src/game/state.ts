import type { GameState, Level } from './types';

export function createInitialState(level: Level): GameState {
  return {
    tick: 0,
    time: 0,
    levelName: level.name,
    position: { ...level.spawn },
    velocity: { x: 0, y: 0, z: 0 },
    facing: -0.52,
    grounded: true,
    grace: 0,
    buffer: 0,
    jumping: false,
    discovered: false,
    companion: '',
    bounce: 0,
    scene: [],
    pad: { x: 0, y: 0, z: -1.5 },
  };
}

/**
 * Keep the player where they were when the Workshop swaps in a new build. Everything else
 * starts the way the new build made it, so new things always appear.
 */
export function resume(state: GameState, level: Level, saved?: Partial<GameState>): void {
  const p = saved?.position;
  if (!saved || !p || ![p.x, p.y, p.z, saved.facing].every(Number.isFinite)) return;
  if (saved.discovered) state.discovered = true;
  if (saved.companion) state.companion = saved.companion;
  // Never wake up inside something that was just built. The start is always clear.
  const stuck = level.boxes.some(
    ({ center: c, halfExtents: h }) =>
      Math.abs(p.x - c.x) < h.x + 0.16 && Math.abs(p.z - c.z) < h.z + 0.16 && p.y < c.y + h.y - 0.01 && p.y + 1.7 > c.y - h.y,
  );
  if (stuck) return;
  state.position = { x: p.x, y: p.y, z: p.z };
  state.facing = saved.facing!;
}
