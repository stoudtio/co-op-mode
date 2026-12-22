import { paint } from './axel-paint';
import * as T from 'three';

type Point = [number, number, number];
const vector = (p: Point) => new T.Vector3(...p);

// Sweep lenticular locks along cubic curves. The broad axis follows the scalp,
// with a warm valley on either side and a narrow band of reflected light.
export function hair(head: T.Object3D) {
  const uv: number[] = [],
    positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const root = new T.Color(0x682209),
    amber = new T.Color(0xb4510c),
    gold = new T.Color(0xffbf40),
    sun = new T.Color(0xfff5b4);
  const color = new T.Color();
  function lock(normal: Point, w: number, h: number, a: Point, b: Point, c: Point, d: Point) {
    const path = new T.CubicBezierCurve3(vector(a), vector(b), vector(c), vector(d));
    const start = positions.length / 3;
    const steps = 17,
      sides = 20;
    const guide = vector(normal).normalize();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = path.getPoint(t),
        tangent = path.getTangent(t);
      const across = guide.clone().cross(tangent).normalize();
      const out = tangent.cross(across);
      const radius = (0.27 + 0.84 * Math.sin(Math.PI * t) ** 0.9) * (1 - t ** 3) + 0.015;
      const light = T.MathUtils.clamp(0.55 + (p.y - 160) / 260 + 0.15 * out.y, 0.18, 1);
      for (let j = 0; j < sides; j++) {
        const angle = (j * 2 * Math.PI) / sides;
        const u = Math.sin(angle),
          v = Math.cos(angle);
        const pos = p
          .clone()
          .addScaledVector(across, w * u * radius)
          .addScaledVector(out, h * v * radius);
        positions.push(pos.x, pos.y, pos.z);
        uv.push(u, t);
        const gloss = Math.exp(-(((u + 0.23 + 0.15 * Math.cos(t * 6)) / 0.27) ** 2));
        const streak = 0.055 * Math.sin(7 * angle + t * 4);
        const tone = T.MathUtils.clamp(
          (0.05 + 0.69 * Math.abs(v) ** 1.3 + gloss * 0.33 + streak) *
            (0.5 + 0.66 * light) *
            (0.4 + 0.6 * Math.min(1, t * 3)) +
            0.11 * t * t,
          0,
          1,
        );
        if (tone < 0.5) color.copy(root).lerp(amber, tone * 2);
        else if (tone < 0.78) color.copy(amber).lerp(gold, (tone - 0.5) / 0.28);
        else color.copy(gold).lerp(sun, (tone - 0.78) / 0.22);
        colors.push(color.r, color.g, color.b);
        if (i === steps) continue;
        const q = start + i * sides + j,
          r = start + i * sides + ((j + 1) % sides);
        indices.push(q, q + sides, r, r, q + sides, r + sides);
      }
    }
  }

  const base = new T.SphereGeometry(1, 32, 22);
  base.scale(107, 96, 106);
  base.translate(0, 163, -23);
  head.add(new T.Mesh(base, new T.MeshBasicMaterial({ color: 0x9a400d })));

  // Short undercut, then two overlapping tiers sweeping around the back.
  for (let i = -5; i <= 5; i++) {
    const a = i * 0.29;
    const point = (angle: number, y: number, r: number): Point => [
      r * Math.sin(angle),
      y,
      -r * Math.cos(angle) - 9,
    ];
    const side = Math.abs(a) / 1.45;
    const end = 12 + side ** 3 * 86 + (i % 2) * 9;
    lock(
      point(a, 0, 100),
      23,
      17,
      point(a, 159, 88),
      point(a, 100, 122),
      point(a - 0.08, end + 26, 125),
      point(a + 0.05, end, 94 + side * 22),
    );
    lock(
      point(a, 0, 100),
      28,
      21,
      point(a + 0.56, 223, 60),
      point(a + 0.32, 187, 129),
      point(a - 0.06, 95 + side * 55, 138),
      point(a - 0.23, 69 + side * 42 + 12 * Math.cos(3 * i), 129),
    );
  }
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.35;
    const x = Math.sin(a),
      z = -Math.cos(a);
    lock(
      [x, 0.65, z],
      29,
      22,
      [52, 217, 39],
      [x * 74 + 38, 284, z * 96],
      [x * 122 - 6, 204, z * 146],
      [x * 135 - 21, 146 + 19 * Math.sin(i * 2), z * 139],
    );
  }

  const front: Point = [0, 0, 1],
    part: Point = [68, 195, 86];
  // Crown flicks, long sweep across the part and the folded-back ends.
  lock(front, 25, 21, part, [69, 247, 61], [48, 268, 24], [22, 282, 64]);
  lock(front, 18, 14, part, [96, 242, 65], [86, 260, 25], [81, 271, 50]);
  lock(front, 15, 13, part, [88, 218, 76], [118, 248, 39], [110, 259, 33]);
  lock(front, 16, 12, part, [96, 233, 48], [125, 222, 26], [135, 204, 21]);
  lock(front, 34, 29, part, [4, 296, 28], [-68, 200, 73], [-92, 277, 71]);
  lock(front, 37, 24, part, [-9, 267, 80], [-78, 170, 54], [-142, 234, 63]);
  lock(front, 32, 26, [15, 216, 54], [-82, 241, 59], [-106, 147, 44], [-157, 192, 34]);
  lock(front, 25, 16, [3, 213, 76], [-76, 209, 90], [-96, 146, 58], [-151, 178, 48]);
  lock(front, 25, 17, part, [-5, 258, 112], [-54, 181, 114], [-95, 200, 113]);
  for (const side of [-1, 1]) {
    const guide: Point = [side * 0.65, 0, 1];
    lock(
      [side, 0, 0],
      32,
      18,
      [side * 69, 213, -10],
      [side * 140, 168, 0],
      [side * 108, 108, 9],
      [side * 112, 88, -14],
    );
    lock(
      [side, 0, 0],
      31,
      20,
      [side * 51, 222, 36],
      [side * 139, 197, 18],
      [side * 120, 145, -18],
      [side * 134, 114, -54],
    );
    lock(
      guide,
      17,
      14,
      [side * 79, 173, 45],
      [side * 119, 133, 32],
      [side * 112, 99, 28],
      [side * 89, 61, 26],
    );
    lock(
      guide,
      24,
      21,
      [side * 71, 192, 42],
      [side * 133, 182, 27],
      [side * 119, 119, 35],
      [side * 145, 129, 23],
    );
  }
  lock(front, 24, 18, [-72, 178, 55], [-111, 164, 62], [-94, 91, 45], [-126, 85, 39]);
  lock(front, 13, 11, part, [105, 225, 80], [132, 208, 48], [140, 198, 45]);
  lock(front, 22, 16, part, [123, 230, 62], [117, 157, 53], [151, 172, 46]);
  lock(front, 24, 20, part, [121, 198, 94], [102, 108, 59], [152, 116, 40]);
  lock(front, 15, 12, part, [105, 172, 85], [109, 90, 60], [140, 84, 53]);
  lock(front, 13, 12, [75, 169, 77], [100, 135, 72], [100, 98, 64], [79, 76, 66]);
  // Fringe. Keep the eyes clear and let two loose strands cross the brows.
  lock(front, 14, 13, part, [27, 193, 106], [11, 163, 105], [10, 134, 111]);
  lock(front, 22, 20, part, [-5, 228, 104], [-73, 178, 102], [-91, 123, 82]);
  lock(front, 24, 17, part, [-16, 220, 115], [-76, 162, 98], [-64, 105, 91]);
  lock(front, 18, 16, part, [13, 216, 123], [-49, 169, 117], [-41, 106, 109]);
  lock(front, 15, 13, part, [34, 194, 124], [-9, 173, 125], [-7, 115, 120]);
  lock(front, 11, 11, part, [74, 174, 103], [63, 144, 109], [65, 115, 103]);
  lock(front, 11, 10, part, [58, 182, 111], [55, 149, 118], [47, 110, 114]);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  head.add(new T.Mesh(geo, paint()));
}
