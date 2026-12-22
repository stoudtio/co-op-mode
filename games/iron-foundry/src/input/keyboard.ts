import type { InputFrame } from '../game/types';

export function createKeyboard(target: Window = window) {
  const held = new Set<string>();
  let tapped = false;
  function reset() {
    held.clear();
    tapped = false;
  }
  function down(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) tapped = true;
    }
    held.add(e.code);
  }
  const up = (e: KeyboardEvent) => held.delete(e.code);
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', reset);
  target.addEventListener('focusin', reset);
  const axis = (neg: string[], pos: string[]) =>
    (pos.some((k) => held.has(k)) ? 1 : 0) - (neg.some((k) => held.has(k)) ? 1 : 0);
  return {
    read(): InputFrame {
      const jump = tapped || held.has('Space');
      tapped = false;
      return {
        moveX: axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']),
        moveZ: axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']),
        jump,
      };
    },
    dispose() {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', reset);
      target.removeEventListener('focusin', reset);
    },
  };
}
