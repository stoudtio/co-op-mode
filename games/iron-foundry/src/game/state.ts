import type { GameState, Level } from './types';

export function createInitialState(level: Level): GameState {
  return { tick: 0, time: 0, levelName: level.name };
}
