import type { Physics } from './physics';
import type { GameEvent, GameState, InputFrame } from './types';
import { FIXED_DT } from './tuning';

/**
 * The one entry point for game logic: advance everything by one fixed step.
 * Axel, the jump and everything else get added here on camera.
 */
export function step(
  state: GameState,
  physics: Physics,
  _input: InputFrame,
  dt: number = FIXED_DT,
): GameEvent[] {
  physics.world.timestep = dt;
  physics.world.step();
  state.tick += 1;
  state.time += dt;
  return [{ type: 'tick', tick: state.tick }];
}
