import { paint } from './axel-paint';
import * as T from 'three';

type Point = [number, number, number];
const vector = (p: Point) => new T.Vector3(...p);

// Sweep lenticular locks along cubic curves. The broad axis follows the scalp,
// with the light and shadow painted into the vertices once at construction.
export function hair(head: T.Object3D) {
  const uv: number[] = [],
    positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const root = new T.Color(0x68250e),
    amber = new T.Color(0xbb5c18),
    gold = new T.Color(0xffbf4b),
    sun = new T.Color(0xfff3ad),
    rim = new T.Color(0xfffbe1);
  const color = new T.Color();
  const steps = 16,
    sides = 18;
  const rings: { start: number; center: T.Vector3; width: number; radius: number }[] = [];
  const samples: typeof rings = [];
  function lock(normal: Point, w: number, h: number, a: Point, b: Point, c: Point, d: Point) {
    const path = new T.CubicBezierCurve3(vector(a), vector(b), vector(c), vector(d));
    const start = positions.length / 3;
    const phase = d[0] * 0.047 + d[1] * 0.073 + d[2] * 0.025;
    const guide = vector(normal).normalize();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = path.getPoint(t),
        tangent = path.getTangent(t);
      const across = guide.clone().cross(tangent).normalize();
      const out = tangent.cross(across);
      // Carry some width around the bend before curling into a fine tip.
      const radius = (0.26 + 0.81 * Math.sin(Math.PI * t) ** 0.82) * (1 - t ** 4) + 0.022;
      const light = T.MathUtils.clamp((p.y - 135) / 150 + 0.22 * out.y - 0.15 * out.x, -0.5, 1);
      const bend = Math.sin(phase + 4 * t);
      const center = 0.48 + 0.11 * Math.cos(phase);
      const wash = Math.exp(-(((t - center) / 0.32) ** 2));
      const ring = { start, center: p, width: w * radius, radius: h * radius };
      rings.push(ring);
      if (i % 2 === 1) samples.push(ring);
      const rootShadow = 0.35 * (1 - T.MathUtils.smoothstep(t, 0.04, 0.46));
      const back = 1 - T.MathUtils.smoothstep(p.z, -85, 15);
      const undercut = back * (1 - T.MathUtils.smoothstep(p.y, 45, 205));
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
        // Offset the honey-colored wash across each lock so neighboring
        // highlights meet in patches instead of tracing parallel stripes.
        const stroke = Math.max(0, 1 - ((u + 0.14 + 0.21 * bend) / 0.81) ** 2);
        const body = Math.abs(v) ** 0.94;
        const tone = T.MathUtils.clamp(
          0.17 + body * (0.49 + 0.11 * light + 0.22 * wash * stroke) +
            0.024 * Math.sin(5 * angle + bend) + 0.08 * t ** 3 - rootShadow - 0.15 * undercut,
          0,
          1,
        );
        if (tone < 0.5) color.copy(root).lerp(amber, tone * 2);
        else if (tone < 0.78) color.copy(amber).lerp(gold, (tone - 0.5) / 0.28);
        else color.copy(gold).lerp(sun, (tone - 0.78) / 0.22);
        // Catch the high arcs and the outermost flicks, leaving the fringe soft.
        const edge = Math.max(pos.y - 253, Math.abs(pos.x) - 133);
        color.lerp(rim, T.MathUtils.smoothstep(edge, 0, 19) * T.MathUtils.smoothstep(t, 0.38, 0.94));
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
    const wave = Math.sin(2.4 * i + 0.6);
    const end = 18 + side ** 3 * 82 + wave * 10;
    lock(
      point(a, 0, 100),
      25 + 3 * wave,
      17,
      point(a - 0.24, 159, 88),
      point(a - 0.12, 100, 123),
      point(a + 0.16, end + 29, 127),
      point(a + 0.08 + 0.09 * wave, end, 96 + side * 22),
    );
    lock(
      point(a, 0, 100),
      32 - 4 * wave,
      21,
      point(a + 0.66, 223, 60),
      point(a + 0.38, 187, 137),
      point(a - 0.03, 87 + side * 55, 134),
      point(a - 0.31 + 0.07 * wave, 67 + side * 42 - 14 * wave, 129 + 9 * wave),
    );
  }
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.35;
    const x = Math.sin(a),
      z = -Math.cos(a);
    lock(
      [x, 0.65, z],
      34 + 4 * Math.cos(2 * i),
      23,
      [52, 217, 39],
      [x * 74 + 42, 289, z * 96],
      [x * 122 - 26, 193, z * 149],
      [x * 132 - 12, 136 + 21 * Math.sin(i * 2), z * 145 + 8 * Math.cos(i * 2)],
    );
  }

  const front: Point = [0, 0, 1],
    part: Point = [62, 194, 86];
  // Crown flicks, long sweep across the part and the folded-back ends.
  lock(front, 23, 19, part, [58, 248, 78], [42, 263, 41], [6, 282, 57]);
  lock(front, 16, 14, part, [89, 236, 69], [84, 262, 31], [65, 275, 48]);
  lock(front, 14, 12, part, [90, 214, 76], [114, 236, 46], [108, 264, 36]);
  lock(front, 15, 12, part, [96, 230, 48], [122, 218, 26], [134, 200, 21]);
  lock(front, 33, 26, part, [9, 295, 45], [-58, 192, 94], [-89, 274, 82]);
  lock(front, 39, 25, part, [-15, 271, 75], [-71, 163, 62], [-142, 231, 61]);
  lock(front, 33, 25, [15, 216, 54], [-81, 238, 59], [-101, 144, 44], [-157, 192, 34]);
  lock(front, 27, 17, [3, 213, 76], [-67, 209, 94], [-100, 139, 61], [-151, 180, 48]);
  lock(front, 24, 18, part, [4, 256, 116], [-56, 174, 118], [-111, 204, 106]);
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
  lock(front, 26, 18, [-72, 178, 55], [-110, 164, 62], [-90, 100, 45], [-135, 86, 39]);
  lock(front, 13, 11, part, [105, 225, 80], [132, 208, 48], [140, 198, 45]);
  lock(front, 22, 16, part, [123, 230, 62], [117, 157, 53], [151, 172, 46]);
  lock(front, 28, 20, part, [119, 200, 94], [97, 99, 59], [154, 121, 40]);
  lock(front, 15, 12, part, [105, 172, 85], [109, 90, 60], [140, 84, 53]);
  lock(front, 13, 12, [75, 169, 77], [100, 135, 72], [100, 98, 64], [79, 76, 66]);
  // Fan the fringe away from the inner brows, with a shorter strand
  // tucked behind the long sweep at the center of the forehead.
  lock(front, 11, 10, part, [39, 178, 107], [24, 151, 108], [7, 135, 109]);
  lock(front, 26, 19, part, [-9, 239, 102], [-77, 173, 97], [-89, 130, 82]);
  lock(front, 27, 19, part, [-23, 227, 113], [-80, 155, 103], [-62, 111, 93]);
  lock(front, 21, 16, part, [7, 222, 123], [-58, 165, 118], [-40, 115, 107]);
  lock(front, 16, 13, part, [26, 198, 122], [-17, 169, 122], [-8, 120, 115]);
  lock(front, 12, 10, part, [84, 175, 101], [74, 142, 105], [69, 119, 96]);
  lock(front, 13, 11, part, [58, 181, 111], [70, 145, 119], [48, 116, 110]);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  // Bake contact shade from nearby locks. Sample every other cross-section
  // as a soft sphere and only shade surfaces facing into the overlap.
  const falloff = 18;
  const pos = new T.Vector3(),
    normal = new T.Vector3(),
    delta = new T.Vector3();
  const shades = geo.getAttribute('color');
  for (const [i, ring] of rings.entries()) {
    const nearby = samples.filter(
      (s) =>
        s.start !== ring.start &&
        s.center.distanceToSquared(ring.center) < (ring.width + s.radius + falloff) ** 2,
    );
    for (let k = i * sides; k < (i + 1) * sides; k++) {
      pos.fromBufferAttribute(geo.getAttribute('position'), k);
      normal.fromBufferAttribute(geo.getAttribute('normal'), k);
      let shadow = 0;
      for (const { center, radius } of nearby) {
        delta.subVectors(center, pos);
        const proximity = 1 - T.MathUtils.smoothstep(delta.length(), radius, radius + falloff);
        const facing = T.MathUtils.smoothstep(delta.dot(normal), -radius, radius * 0.5);
        shadow = Math.max(shadow, proximity * facing);
      }
      shades.setXYZ(
        k,
        shades.getX(k) * (1 - 0.64 * shadow),
        shades.getY(k) * (1 - 0.82 * shadow),
        shades.getZ(k) * (1 - 0.89 * shadow),
      );
    }
  }
  head.add(new T.Mesh(geo, paint()));
}
