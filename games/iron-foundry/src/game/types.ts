import type { Solid } from './solids';
// Plain data only. Nothing in src/game may import three or touch the DOM
// (specs/purity.test.ts enforces it), so the AI edits small, testable pieces
// and a later Migration keeps all of this.

export type Vec3 = { x: number; y: number; z: number };

/** An axis-aligned box in the level, in metres. */
export type Box = {
  id: string;
  kind: 'floor' | 'solid';
  center: Vec3;
  halfExtents: Vec3;
};

export type Level = {
  name: string;
  spawn: Vec3;
  boxes: Box[];
};

/** One fixed step's worth of player input, built by src/input from the keyboard. */
export type InputFrame = {
  moveX: number; // -1..1, right is +
  moveZ: number; // -1..1, forward is +
  jump: boolean;
};

/**
 * Everything that must survive a hot reload. Keep it plain data:
 * the physics world and the renderer are rebuilt from it after each edit.
 */
export type GameState = {
  tick: number;
  time: number;
  levelName: string;
  position: Vec3;
  velocity: Vec3;
  facing: number;
  grounded: boolean;
  grace: number;
  buffer: number;
  jumping: boolean;
  discovered: boolean;
  companion: string;
  bounce: 0 | 1 | 10;
  pad: Vec3;
  scene: Solid[];
};

export type GameEvent = { type: 'tick'; tick: number };
