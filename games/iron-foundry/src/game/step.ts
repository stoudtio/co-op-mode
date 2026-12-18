import { bounds, elevation, rotateAroundGroup } from './solids';
import type { Physics } from './physics';
import type { GameEvent, GameState, InputFrame } from './types';
import { FIXED_DT, WORLD_GRAVITY } from './tuning';

export function step(state: GameState, physics: Physics, input: InputFrame, dt = FIXED_DT): GameEvent[] {
  physics.world.timestep = dt;
  physics.world.step();
  state.tick++;
  state.time += dt;
  const { position: p, velocity: v, pad } = state;
  const { boxes, spawn } = physics.level;
  const speed = 6 / Math.max(1, Math.hypot(input.moveX, input.moveZ));
  const accelerate = (from: number, to: number) => from + Math.min(1, dt * 18) * (to - from);
  v.x = accelerate(v.x, input.moveX * speed);
  v.z = accelerate(v.z, -input.moveZ * speed);
  if (input.moveX || input.moveZ) {
    const angle = Math.atan2(input.moveX, -input.moveZ) - state.facing;
    state.facing += Math.atan2(Math.sin(angle), Math.cos(angle)) * dt * 18;
  }
  state.grace = state.grounded ? 0.1 : state.grace - dt;
  state.buffer = input.jump && !state.jumping ? 0.13 : state.buffer - dt;
  state.jumping = input.jump;
  if (state.buffer > 0 && state.grace > 0) {
    v.y = 10;
    state.buffer = state.grace = 0;
  }
  // Carry resting feet with spinning and bobbing surfaces, unless jumping away.
  const previous = { ...p };
  if (state.grounded && v.y === 0) {
    for (const solid of state.scene) {
      const old = bounds(solid, p, state.time - dt, state.scene);
      if (old && Math.abs(old.top - p.y) < 0.001) {
        Object.assign(p, rotateAroundGroup(state.scene, solid, p, dt * solid.spin));
        p.y += elevation(solid, state.time) - elevation(solid, state.time - dt);
        break;
      }
    }
  }
  // An edit or a rotation may put solid geometry around the player.
  // Lift the feet out before blocking lateral movement.
  for (const solid of state.scene) {
    const surface = bounds(solid, p, state.time, state.scene);
    if (
      surface &&
      p.y < surface.top &&
      p.y + 1.7 > surface.bottom &&
      previous.y + 1.7 > (bounds(solid, previous, state.time - dt, state.scene)?.bottom ?? -Infinity)
    ) {
      p.y = surface.top;
      v.y = Math.max(0, v.y);
    }
  }
  // Resolve each horizontal axis independently to slide along raised edges.
  const overlaps = ({ center: c, halfExtents: h }: (typeof boxes)[number]) =>
    Math.abs(p.x - c.x) < h.x + 0.16 && Math.abs(p.z - c.z) < h.z + 0.16;
  for (const axis of ['x', 'z'] as const) {
    const old = p[axis];
    p[axis] += v[axis] * dt;
    const blocked = state.scene.some((s) => {
      const b = bounds(s, p, state.time, state.scene);
      return b && p.y < b.top - 0.14 && p.y + 1.7 > b.bottom;
    });
    if (
      blocked ||
      boxes.some(
        (b) => overlaps(b) && p.y < b.center.y + b.halfExtents.y && p.y + 1.7 > b.center.y - b.halfExtents.y,
      )
    ) {
      p[axis] = old;
      v[axis] = 0;
    }
  }
  const before = p.y;
  v.y -= WORLD_GRAVITY * dt;
  p.y += v.y * dt;
  const resting = state.grounded && v.y < 0;
  state.grounded = false;
  let launch = 0;
  for (const b of boxes) {
    const top = b.center.y + b.halfExtents.y;
    if (overlaps(b) && before >= top - 0.001 && p.y <= top) {
      p.y = top;
      state.grounded = true;
      v.y = 0;
      if (b.id === 'platform') state.discovered = true;
      if (state.bounce && top === pad.y && Math.hypot(p.x - pad.x, p.z - pad.z) < 1) {
        // Scale height, not velocity, by the selected multiple.
        launch = 13 * Math.sqrt(state.bounce);
      }
    }
  }
  for (const solid of state.scene) {
    const b = bounds(solid, p, state.time, state.scene);
    if (!b) continue;
    const old = bounds(solid, previous, state.time - dt, state.scene);
    if (v.y > 0 && before + 1.7 <= (old?.bottom ?? b.bottom) && p.y + 1.7 >= b.bottom) {
      p.y = b.bottom - 1.7;
      v.y = 0;
      continue;
    }
    const crossing = (before >= b.top - 0.001 || previous.y >= (old?.top ?? b.top) - 0.001) && p.y <= b.top;
    const walking = resting && Math.abs(before - b.top) <= 0.14 && b.top >= p.y - 0.14;
    if ((crossing || walking) && (!state.grounded || b.top > p.y)) {
      p.y = b.top;
      v.y = 0;
      state.grounded = true;
      launch = solid.spring;
    }
  }
  if (launch) {
    v.y = launch;
    state.grounded = false;
    state.grace = 0;
  }
  if (p.y < -5) {
    Object.assign(p, spawn);
    Object.assign(v, { x: 0, y: 0, z: 0 });
    state.grounded = true;
    state.facing = -0.52;
  }
  return [{ type: 'tick', tick: state.tick }];
}
