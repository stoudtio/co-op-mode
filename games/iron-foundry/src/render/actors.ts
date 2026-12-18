import * as T from 'three';
import { group, type Shapes } from './model';
import type { GameState, Vec3 } from '../game/types';

const black = 0x101829,
  iron = 0x344865,
  trim = 0x8197ad,
  light = -0x48edff;
export function actor(scene: T.Scene, s: Shapes, practice: boolean) {
  const { box, ball, drum, halo } = s;
  const root = group(scene),
    body = group(root),
    head = group(body, 0, 1.42);
  const legs: T.Group[] = [],
    arms: T.Group[] = [];
  if (practice) {
    drum(body, 0xe8eeee, 0, 0.86, 0, 0.56, 0.63);
    ball(head, 0xf5ffff, 0, -0.06, 0, 0.6);
    box(head, 0x21515d, 0, -0.05, 0.22, 0.49, 0.17, 0.17, 0.08);
  } else {
    box(body, black, 0, 0.86, 0, 0.56, 0.69, 0.4, 0.09);
    box(body, iron, 0, 1, 0, 0.69, 0.38, 0.47, 0.09);
    drum(body, black, 0, 1.17, 0, 0.52, 0.13);
    box(body, light, 0, 0.704, 0, 0.61, 0.065, 0.44, 0.02);
    for (const i of [-1, 1]) {
      box(body, black, 0, 1, i * 0.24, 0.4, 0.3, 0.08, 0.04);
      box(body, trim, 0, 1.03, i * 0.28, 0.19, 0.19, 0.04, 0.02).rotation.z = Math.PI / 4;
      box(body, light, 0, 1.03, i * 0.305, 0.13, 0.13, 0.04, 0.01).rotation.z = Math.PI / 4;
      halo(body, 0x00bfff, 0, 1.03, i * 0.36, 0.52);
      box(body, iron, i * 0.23, 0.62, 0, 0.21, 0.19, 0.46, 0.035).rotation.z = i * 0.22;
    }
    const skin = 0xffae72;
    box(head, skin, 0, 0.02, 0, 0.62, 0.57, 0.56, 0.17);
    for (const i of [-1, 1]) {
      ball(head, skin, i * 0.301, -0.035, 0, 0.13, 0.18, 0.12);
      box(head, black, i * 0.143, 0.005, 0.278, 0.18, 0.16, 0.05, 0.024);
      box(head, -0xeaffff, i * 0.143, -0.009, 0.29, 0.15, 0.117, 0.047, 0.02);
      ball(head, 0x0074af, i * 0.132, -0.005, 0.315, 0.107, 0.136, 0.035);
      ball(head, black, i * 0.132, 0.007, 0.327, 0.07, 0.095, 0.02);
      ball(head, -0xffffff, i * 0.111, 0.027, 0.34, 0.034);
      box(head, 0x612707, i * 0.14, 0.097, 0.313, 0.21, 0.04, 0.024, 0.01).rotation.z = i * 0.24;
    }
    box(head, 0x79341b, 0, -0.136, 0.273, 0.116, 0.016, 0.02).rotation.z = 0.09;
    ball(head, 0xe5840d, 0, 0.23, -0.05, 0.77, 0.58, 0.76);
    // Tapered swept locks, with alternating planes of gold and amber.
    function lock(x: number, y: number, z: number, dx: number, dy: number, dz: number, r: number, c: number) {
      const geo = new T.ConeGeometry(r, 1, 7, 4),
        pos = geo.attributes.position!;
      const dir = new T.Vector3(dx, dy, dz);
      const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize());
      for (let j = 0; j < pos.count; j++) {
        const t = pos.getY(j) + 0.5;
        const p = new T.Vector3(pos.getX(j), 0, pos.getZ(j)).applyQuaternion(q).addScaledVector(dir, t);
        p.y += 0.09 * Math.sin(Math.PI * t);
        pos.setXYZ(j, p.x, p.y, p.z);
      }
      geo.computeVertexNormals();
      s.mesh(head, geo, c, x, y, z);
    }
    for (let j = 0; j < 16; j++) {
      const a = (j * Math.PI) / 8,
        u = Math.sin(a),
        v = Math.cos(a);
      lock(
        0.24 * u,
        0.26,
        0.24 * v - 0.05,
        0.29 * u - 0.07,
        v > 0.65 ? -0.18 + u * 0.1 : -0.38 + 0.06 * (j % 3),
        0.26 * v,
        0.145,
        j % 2 ? 0xffad16 : 0xf28a07,
      );
      lock(
        0.18 * u,
        0.34,
        0.18 * v - 0.05,
        0.32 * u - 0.14,
        0.04 * (j % 3),
        0.29 * v,
        0.16,
        j % 2 ? 0xffc12e : 0xff9911,
      );
    }
    lock(0.15, 0.41, 0, -0.49, 0.22, -0.12, 0.17, 0xffbe22);
    lock(0.2, 0.39, 0.07, -0.29, 0.22, 0.19, 0.135, 0xffd44d);
  }
  for (const i of [-1, 1]) {
    const leg = group(body, i * 0.17, 0.6);
    legs.push(leg);
    const arm = group(body, i * 0.392, 1.09);
    arms.push(arm);
    arm.rotation.z = i * 0.19;
    const plate = practice ? 0x478888 : iron;
    box(leg, black, 0, -0.21, 0, 0.236, 0.43, 0.265, 0.045);
    box(leg, plate, 0, -0.4, 0, 0.296, 0.29, 0.33, 0.045);
    box(leg, black, 0, -0.51, 0.042, 0.32, 0.18, 0.43, 0.045);
    box(arm, black, 0, -0.23, 0, 0.197, 0.51, 0.235, 0.04);
    box(arm, plate, 0, -0.018, 0, 0.31, 0.28, 0.437, 0.07);
    box(arm, plate, 0, -0.365, 0, 0.26, 0.23, 0.29, 0.044);
    box(arm, black, 0, -0.514, 0.03, 0.235, 0.19, 0.235, 0.05);
    if (!practice) {
      box(arm, trim, 0, 0.067, 0, 0.27, 0.12, 0.41, 0.048);
      box(arm, light, 0, -0.082, 0, 0.317, 0.039, 0.444, 0.015);
      box(arm, light, 0, -0.31, 0, 0.264, 0.045, 0.3, 0.016);
      box(leg, light, 0, -0.316, 0, 0.302, 0.045, 0.34, 0.01);
      box(leg, light, 0, -0.49, 0.042, 0.33, 0.034, 0.445, 0.01);
    }
  }
  const glove = group(arms[0]!, 0, -0.56, 0.16);
  ball(glove, light, 0, 0, 0, 0.113);
  halo(glove, 0x00ccff, 0, 0, 0, 0.47);
  return {
    glove,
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
