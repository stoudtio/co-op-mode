import * as T from 'three';
import { batch, group, type Shapes } from './model';
import type { Level } from '../game/types';
import { palette } from './palette';

const dark = 0x151e2d,
  steel = palette.steel,
  orange = -0xff8b24,
  hot = -0xffeb98;
export function world(scene: T.Scene, s: Shapes, level: Level, practice: boolean) {
  const { box, drum, halo, mesh } = s;
  const decor = group(scene);
  const targets = level.boxes.map(({ center: c, halfExtents: h, id }) => {
    const top = c.y + h.y;
    const m = box(scene, practice ? 0x78989a : dark, c.x, c.y, c.z, h.x * 2, h.y * 2, h.z * 2);
    m.name = id;
    for (let x = -h.x + 0.5; x < h.x; x++)
      for (let z = -h.z + 0.5; z < h.z; z++) {
        const tone = practice ? 0xb1cfca : (x + z) % 3 === 0 ? 0x485466 : 0x40495a;
        box(decor, tone, x + c.x, top, z + c.z, 0.985, 0.028, 0.985);
        if (!practice)
          for (const i of [-1, 1])
            drum(decor, dark, x + c.x + i * 0.412, top + 0.016, z + c.z - 0.413, 0.046, 0.01);
      }
    for (const i of [-1, 1]) {
      const color = practice ? -0xb2ffe2 : id === 'platform' ? -palette.cyan : orange;
      box(decor, color, c.x + i * (h.x - 0.15), top + 0.018, c.z, 0.051, 0.01, 2 * h.z);
      box(decor, color, c.x, top - 0.14, c.z + i * h.z, h.x * 1.96, 0.064, 0.04);
      box(decor, color, c.x, top + 0.018, c.z + i * (h.z - 0.16), h.x * 2 - 0.28, 0.012, 0.052);
      if (practice) continue;
      for (let x = -h.x + 0.4; x < h.x - 0.3; x += 0.29) {
        if (Math.abs(x) < 0.97) continue;
        box(decor, -0xffb434, x, top + 0.021, c.z + i * (h.z - 0.33), 0.132, 0.012, 0.215).rotation.y =
          i * 0.54;
      }
      for (let z = -h.z + 0.5; z < h.z; z += 1)
        for (let j = 0; j < 6; j++)
          box(decor, dark, c.x + i * (h.x - 0.54), top + 0.02, c.z + z - 0.3 + j * 0.12, 0.43, 0.013, 0.067);
      for (let x = -h.x + 0.5; x < h.x; x++)
        box(decor, steel, x, top - 0.56, c.z + i * h.z, 0.93, 0.62, 0.08);
    }
    return m;
  });
  if (practice) {
    box(decor, 0x839da6, 0, 2, -10, 30, 14, 1);
    for (let i = -5; i <= 5; i++) box(decor, -0xd1fff3, i * 2, 3, -9.45, 0.08, 6, 0.05);
    batch(decor);
    return { targets, animate: () => {} };
  }
  const lava = box(decor, -0xff5010, 0, -3.4, 0, 80, 0.1, 80);
  lava.material.fog = false;
  for (let i = 0; i < 140; i++)
    box(
      decor,
      i % 3 ? orange : hot,
      Math.sin(i * 185) * 13,
      -3.33,
      Math.cos(i * 39) * 18,
      0.2 + (i % 7) * 0.31,
      0.02,
      0.083,
    );
  // Furnace throat, segmented outer casing and hot expansion joints.
  box(decor, dark, 0, 5, -24, 65, 40, 1);
  for (const [r, c] of [
    [9, steel],
    [8.1, orange],
    [7.91, dark],
    [6.7, steel],
    [6.34, hot],
    [6.15, orange],
    [5.9, dark],
    [5.45, steel],
    [5.2, -0xff5310],
    [4.9, orange],
    [4.55, hot],
  ] as const) {
    drum(decor, c, 0, 1, -19 - r * 0.35, r * 2, 0.34).rotation.x = Math.PI / 2;
  }
  for (let j = 0; j < 36; j++) {
    const a = (j * Math.PI) / 18;
    box(
      decor,
      j % 3 ? steel : dark,
      7.36 * Math.sin(a),
      1 + 7.36 * Math.cos(a),
      -20.85,
      1.16,
      1.26,
      0.9,
    ).rotation.z = -a;
    box(
      decor,
      j % 3 ? orange : hot,
      7.36 * Math.sin(a),
      1 + 7.36 * Math.cos(a),
      -20.38,
      0.12,
      0.81,
      0.05,
    ).rotation.z = -a;
  }
  halo(decor, 0xff5107, 0, 2, -15, 28, 1);
  for (const i of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const z = 2 - k * 5,
        x = i * (7.8 + k * 0.66);
      box(decor, dark, x, 5, z, 3, 22, 3);
      for (let j = 0; j < 8; j++) {
        box(decor, steel, x, 1.9 * j - 3, z, 3.34, 1.78, 3.25);
        box(decor, j % 3 === 0 ? -0x5bbaff : orange, x - i * 1.69, 1.9 * j - 3, z, 0.05, 1.4, 0.16);
      }
      for (let j = 0; j < 3; j++) {
        const px = x + i * (j - 1) * 0.81;
        drum(decor, j === 1 ? 0x764032 : steel, px, 4, z + 1.95, 0.73, 20);
        for (let l = 0; l < 6; l++) drum(decor, dark, px, l * 2.5 - 2, z + 1.95, 0.85, 0.23);
      }
      box(decor, dark, x - i * 1.85, 6, z, 0.55, 9, 0.72).rotation.z = i * -0.46;
      box(decor, steel, x - i * 1.3, 1.5, z, 3, 0.44, 5);
      box(decor, orange, x - i * 2.82, 1.5, z, 0.06, 0.066, 4.7);
      for (let j = 0; j < 6; j++) box(decor, dark, x - i * 2.77, 2, z - 2.5 + j, 0.065, 1, 0.066);
      box(decor, dark, x - i * 2.77, 2.46, z, 0.066, 0.065, 5);
      halo(decor, 0xff5800, x - i * 3, 1.46, z, 4);
    }
    for (const z of [-5, -11]) {
      const x = i * 7;
      box(decor, steel, x, 4, z, 0.55, 6, 0.58);
      box(decor, -0x5acfff, x - i * 0.27, 4, z + 0.28, 0.145, 5.85, 0.085);
      for (const y of [2, 4, 6]) halo(decor, 0x009bff, x - i * 0.4, y, z + 0.3, 4, 0.66);
    }
    for (const z of [-9, -15]) {
      const x = i * (z === -9 ? 5.2 : 7);
      drum(decor, steel, x, 8, z, 1.8, 6);
      for (const y of [5, 5.5, 8]) drum(decor, dark, x, y, z, 2.1, 0.32);
      for (let j = -4; j <= 4; j++)
        box(decor, j % 3 ? orange : hot, x + j * 0.109, 0.8, z + 0.06 * Math.sin(j), 0.121, 8.3, 0.23);
      halo(decor, 0xff4600, x, 1, z + 0.3, 7);
      halo(decor, 0xff8a11, x, 4.72, z + 0.48, 3);
    }
    for (let j = 0; j < 4; j++) {
      const path = new T.CatmullRomCurve3([
        new T.Vector3(i * 9, 12, -6),
        new T.Vector3(i * 5, 5 + j * 0.42, -10),
        new T.Vector3(-i * 11, 11, -16),
      ]);
      mesh(decor, new T.TubeGeometry(path, 32, 0.046 + j * 0.02, 6), dark, 0, 0, 0);
    }
  }
  batch(decor);
  const points = new T.BufferGeometry(),
    coords = new Float32Array(650 * 3);
  const attr = new T.BufferAttribute(coords, 3);
  points.setAttribute('position', attr);
  const sparks = new T.Points(
    points,
    new T.PointsMaterial({
      size: 0.065,
      color: 0xffbf52,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  sparks.frustumCulled = false;
  scene.add(sparks);
  return {
    targets,
    animate(t: number) {
      for (let j = 0; j < attr.count; j++) {
        attr.setXYZ(
          j,
          Math.sin(j * 932) * 10 + 0.45 * Math.sin(t + j),
          ((j * 14.7 + t * (1 + (j % 6) * 0.26)) % 13) - 3,
          Math.sin(j * 53) * 9 - 6,
        );
      }
      attr.needsUpdate = true;
    },
  };
}
