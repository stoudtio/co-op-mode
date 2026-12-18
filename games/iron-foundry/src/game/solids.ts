import type { Vec3 } from './types';

export type Solid = Vec3 & {
  group: number;
  shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus';
  color: string;
  width: number;
  height: number;
  depth: number;
  spin: number;
  bob: number;
  speed: number;
  spring: number;
};

const range = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;
export function validScene(value: unknown): value is Solid[] {
  return (
    Array.isArray(value) &&
    value.length <= 24 &&
    value.every(
      (s: Solid) =>
        s &&
        Number.isInteger(s.group) &&
        range(s.group, 1, 8) &&
        ['box', 'sphere', 'cylinder', 'cone', 'torus'].includes(s.shape) &&
        typeof s.color === 'string' &&
        /^#[0-9a-f]{6}$/i.test(s.color) &&
        range(s.x, -12, 12) &&
        range(s.y, 0, 12) &&
        range(s.z, -12, 12) &&
        [s.width, s.depth, s.height].every((d) => range(d, 0.1, 8)) &&
        range(s.spin, -6, 6) &&
        range(s.bob, 0, 3) &&
        range(s.speed, 0, 6) &&
        range(s.spring, 0, 20),
    )
  );
}

export const elevation = (s: Solid, t: number) => s.y + s.bob * Math.sin(t * s.speed);

// Positive yaw turns +X toward -Z. The first part fixes the group's vertical axis.
export function rotateAroundGroup(scene: Solid[], s: Solid, point: Vec3, angle: number) {
  const pivot = scene.find((part) => part.group === s.group) ?? s;
  const x = point.x - pivot.x, z = point.z - pivot.z;
  const c = Math.cos(angle), d = Math.sin(angle);
  return { x: pivot.x + c * x + d * z, z: pivot.z - d * x + c * z };
}

export function pose(scene: Solid[], s: Solid, t: number) {
  const angle = t * s.spin;
  return { ...rotateAroundGroup(scene, s, s, angle), y: elevation(s, t), angle };
}

// Undo group rotation before measuring the foot point in unit shape space.
export function bounds(s: Solid, p: Vec3, t: number, scene: Solid[] = [s]) {
  const local = rotateAroundGroup(scene, s, p, -t * s.spin);
  const x = ((local.x - s.x) * 2) / s.width;
  const z = ((local.z - s.z) * 2) / s.depth;
  const r = Math.hypot(x, z),
    y = elevation(s, t),
    h = s.height / 2;
  if (s.shape === 'box') {
    if (Math.max(Math.abs(x), Math.abs(z)) > 1) return;
  } else if (r > 1) return;
  if (s.shape === 'cone') return { bottom: y - h, top: y + h * (1 - 2 * r) };
  const radial = s.shape === 'torus' ? (r - 0.7) / 0.3 : s.shape === 'sphere' ? r : 0;
  if (Math.abs(radial) > 1) return;
  const delta = h * Math.sqrt(1 - radial * radial);
  return { bottom: y - delta, top: y + delta };
}
