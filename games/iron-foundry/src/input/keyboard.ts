import type { InputFrame } from '../game/types';

/** Turns held keys into an InputFrame. The only input code that touches the DOM. */
export function createKeyboard(target: Window = window) {
  const held = new Set<string>();
  const down = (e: KeyboardEvent) => held.add(e.code);
  const up = (e: KeyboardEvent) => held.delete(e.code);
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);

  const axis = (neg: string[], pos: string[]) =>
    (pos.some((k) => held.has(k)) ? 1 : 0) - (neg.some((k) => held.has(k)) ? 1 : 0);

  return {
    read(): InputFrame {
      return {
        moveX: axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']),
        moveZ: axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']),
        jump: held.has('Space'),
      };
    },
    dispose() {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
    },
  };
}
