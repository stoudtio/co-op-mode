import { level as foundry, training } from './game/level';
import { createPhysics, disposePhysics, initPhysics } from './game/physics';
import { createInitialState, resume } from './game/state';
import { step } from './game/step';
import { FIXED_DT, MAX_FRAME_DT } from './game/tuning';
import type { GameState } from './game/types';
import { createKeyboard } from './input/keyboard';
import { createRenderer, createView, type View } from './render/scene';

import { hud } from './input/hud';
import { workshop } from './input/workshop';

// Wires game, input and render together, and keeps GameState alive across
// hot reloads: when the AI edits any module, Vite re-runs this file, which
// rebuilds physics and the view from the *same* state, so a change appears
// mid-run without restarting the level.

type HotData = { state?: GameState; reloads?: number };

declare global {
  interface Window {
    __game?: { state: GameState; headless: boolean; reloads: number; previewFrame?: () => HTMLCanvasElement };
    /** Set by the console app before it loads a new build. */
    __resume?: Partial<GameState>;
  }
}

const params = new URLSearchParams(location.search);
const privateBuild = import.meta.env.DEV || import.meta.env.MODE === 'console';
const practice = privateBuild && params.has('training');
const level = practice ? training : foundry;
document.title = level.name;
const hot = import.meta.hot;
const data = (hot?.data ?? {}) as HotData;
const state = data.state ?? createInitialState(level);
if (privateBuild && !data.state) resume(state, level, window.__resume);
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
  const view: View | null = headless ? null : createView(await createRenderer(), container, level, practice);

  const controls = view ? hud(container, state, practice) : null;
  const controller = new AbortController();
  if (privateBuild && params.has('workshop') && controls && view)
    workshop(controls.ui, state, view, controller.signal);
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  const frame = (now: number) => {
    acc += Math.min((now - last) / 1000, MAX_FRAME_DT);
    last = now;
    while (acc >= FIXED_DT) {
      step(state, physics, keyboard.read());
      acc -= FIXED_DT;
    }
    controls?.update();
    view?.render(state);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  window.__game = { state, headless, reloads };

  // Native preview reads only the 3D render, never DOM controls or transcripts.
  if (privateBuild && view && params.has('workshop')) {
    window.__game.previewFrame = () => {
      view.render(state);
      return container.querySelector('canvas')!;
    };
  }

  hot?.dispose(() => {
    cancelAnimationFrame(raf);
    controller.abort();
    controls?.ui.remove();
    keyboard.dispose();
    view?.dispose();
    disposePhysics(physics);
  });
}

// Vite only detects a self-accepting module from this literal call.
if (import.meta.hot) import.meta.hot.accept();
void start();
