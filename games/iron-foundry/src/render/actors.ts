import * as T from 'three';
import { group, type Shapes } from './model';
import type { GameState, Vec3 } from '../game/types';

const black = 0x101829,
  trim = 0x8197ad,
  light = -0x48edff;
/** The plain figure in the practice room. Axel himself is in axel.ts. */
export function dummy(scene: T.Scene, s: Shapes) {
  const { box, ball, drum, halo } = s;
  const root = group(scene),
    body = group(root),
    head = group(body, 0, 1.42);
  const legs: T.Group[] = [],
    arms: T.Group[] = [];
  drum(body, 0xe8eeee, 0, 0.86, 0, 0.56, 0.63);
  ball(head, 0xf5ffff, 0, -0.06, 0, 0.6);
  box(head, 0x21515d, 0, -0.05, 0.22, 0.49, 0.17, 0.17, 0.08);
  for (const i of [-1, 1]) {
    const leg = group(body, i * 0.17, 0.6);
    legs.push(leg);
    const arm = group(body, i * 0.392, 1.09);
    arms.push(arm);
    arm.rotation.z = i * 0.19;
    const plate = 0x478888;
    box(leg, black, 0, -0.21, 0, 0.236, 0.43, 0.265, 0.045);
    box(leg, plate, 0, -0.4, 0, 0.296, 0.29, 0.33, 0.045);
    box(leg, black, 0, -0.51, 0.042, 0.32, 0.18, 0.43, 0.045);
    box(arm, black, 0, -0.23, 0, 0.197, 0.51, 0.235, 0.04);
    box(arm, plate, 0, -0.018, 0, 0.31, 0.28, 0.437, 0.07);
    box(arm, plate, 0, -0.365, 0, 0.26, 0.23, 0.29, 0.044);
    box(arm, black, 0, -0.514, 0.03, 0.235, 0.19, 0.235, 0.05);
  }
  const glove = group(arms[0]!, 0, -0.56, 0.16);
  ball(glove, light, 0, 0, 0, 0.113);
  halo(glove, 0x00ccff, 0, 0, 0, 0.47);
  return {
    glove,
    dispose() {},
    update(state: GameState, aim?: Vec3) {
      const { position: p, time: t, velocity: v } = state;
      root.position.copy(p);
      root.rotation.y = aim ? Math.atan2(aim.x - p.x, aim.z - p.z) : state.facing;
      const run = Math.min(1, Math.hypot(v.x, v.z) / 6);
      const stride = state.grounded ? Math.sin(t * 14) * run : 0.55;
      body.position.y = Math.abs(stride) * 0.075;
      head.rotation.y = 0.105 * Math.sin(t * 1.8);
      head.position.y = 1.42 + 0.015 * Math.sin(t * 3);
      legs[0]!.rotation.x = stride;
      legs[1]!.rotation.x = -stride;
      arms[0]!.rotation.x = aim
        ? -Math.atan2(Math.hypot(aim.x - p.x, aim.z - p.z), p.y + 1 - aim.y)
        : -stride - 0.14;
      arms[1]!.rotation.x = stride - 0.14;
    },
  };
}

export function core(scene: T.Scene, { ball, box, halo, mesh }: Shapes) {
  const o = group(scene);
  ball(o, 0x0657ae, 0, 0, 0, 0.68);
  ball(o, -0x0da9ff, 0, 0, 0, 0.62, 0.64, 0.74);
  box(o, black, 0, 0, 0.26, 0.59, 0.36, 0.27, 0.135);
  const eyes = group(o);
  for (const i of [-1, 1]) {
    box(eyes, light, i * 0.117, 0, 0.4, 0.076, 0.18, 0.04, 0.033);
    halo(eyes, 0x00baff, i * 0.117, 0, 0.43, 0.35);
    box(o, trim, i * 0.39, 0, 0, 0.094, 0.31, 0.22, 0.04).rotation.z = i * 0.24;
  }
  const ring = mesh(o, new T.TorusGeometry(0.43, 0.023, 6, 36, 4.45), light, 0, 0, 0);
  halo(o, 0x008aff, 0, 0, -0.12, 2.6);
  return (state: GameState) => {
    const { position: p, time: t, companion } = state;
    const follow = !!companion || state.discovered;
    o.position.set(
      follow ? p.x + 1.12 : 0,
      (follow ? p.y + 1.8 : 2) + 0.11 * Math.sin(t * 3),
      follow ? p.z - 0.4 : -6.2,
    );
    ring.rotation.z = t;
    eyes.scale.y = t % 3.7 < 0.14 ? 0.1 : 1;
    eyes.position.x = 0.04 * Math.sin(t * 2);
    o.rotation.z = 0.13 * Math.sin(t * 2);
  };
}
