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
