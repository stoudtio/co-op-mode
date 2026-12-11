import { level } from './game/level';
import { createPhysics, disposePhysics, initPhysics } from './game/physics';
import { createInitialState } from './game/state';
import { step } from './game/step';
import { FIXED_DT, MAX_FRAME_DT } from './game/tuning';
import type { GameState } from './game/types';
import { createKeyboard } from './input/keyboard';
import { createView, type View } from './render/scene';

// Wires game, input and render together, and keeps GameState alive across
// hot reloads: when the AI edits any module, Vite re-runs this file, which
// rebuilds physics and the view from the *same* state, so a change appears
// mid-run without restarting the level.

type HotData = { state?: GameState; reloads?: number };

declare global {
  interface Window {
    __game?: { state: GameState; headless: boolean; reloads: number };
  }
}

const hot = import.meta.hot;
const data = (hot?.data ?? {}) as HotData;
const state = data.state ?? createInitialState(level);
const reloads = data.state ? (data.reloads ?? 0) + 1 : 0;
data.state = state;
data.reloads = reloads;

// ?headless runs the full game loop without WebGL, for CI smoke tests.
const headless = new URLSearchParams(window.location.search).has('headless');

async function start() {
  await initPhysics();
  const physics = createPhysics(level);
  const keyboard = createKeyboard();
  const container = document.getElementById('app');
  if (!container) throw new Error('#app is missing from index.html');
  const view: View | null = headless ? null : createView(container, level);

  let raf = 0;
  let last = performance.now();
  let acc = 0;
  const frame = (now: number) => {
    acc += Math.min((now - last) / 1000, MAX_FRAME_DT);
    last = now;
    const input = keyboard.read();
    while (acc >= FIXED_DT) {
      step(state, physics, input);
      acc -= FIXED_DT;
    }
    view?.render(state, acc / FIXED_DT);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  window.__game = { state, headless, reloads };

  hot?.dispose(() => {
    cancelAnimationFrame(raf);
    keyboard.dispose();
    view?.dispose();
    disposePhysics(physics);
  });
}

// Vite only detects a self-accepting module from this literal call.
if (import.meta.hot) import.meta.hot.accept();
void start();
