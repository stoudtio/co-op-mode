import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}

export function shapes() {
  const cube = new T.BoxGeometry(),
    sphere = new T.SphereGeometry(0.5, 20, 12);
  const barrel = new T.CylinderGeometry(0.5, 0.5, 1, 24);
  const paints = new Map<number, T.MeshBasicMaterial | T.MeshStandardMaterial>();
  // Negative colors are self-lit in the scene.
  function mesh(
    o: T.Object3D,
    geo: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
  ) {
    if (!paints.has(c))
      paints.set(
        c,
        c < 0
          ? new T.MeshBasicMaterial({ color: -c })
          : new T.MeshStandardMaterial({ color: c, roughness: 0.52, metalness: 0.28, flatShading: true }),
      );
    const m = new T.Mesh(geo, paints.get(c)!);
    o.add(m);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    return m;
  }
  function box(
    o: T.Object3D,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
  ) {
    return r
      ? mesh(o, new RoundedBoxGeometry(w, h, d, 1, r), c, x, y, z)
      : mesh(o, cube, c, x, y, z, w, h, d);
  }
  function ball(o: T.Object3D, c: number, x: number, y: number, z: number, w: number, h = w, d = w) {
    return mesh(o, sphere, c, x, y, z, w, h, d);
  }
  function drum(o: T.Object3D, c: number, x: number, y: number, z: number, w: number, h: number) {
    return mesh(o, barrel, c, x, y, z, w, h, w);
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!,
    grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [
    [0, 1],
    [0.18, 0.54],
    [0.48, 0.16],
    [1, 0],
  ] as const)
    grad.addColorStop(at, 'rgba(255,255,255,' + a + ')');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const map = new T.CanvasTexture(canvas);
  function halo(o: T.Object3D, c: number, x: number, y: number, z: number, size: number, opacity = 0.75) {
    const s = new T.Sprite(
      new T.SpriteMaterial({
        map,
        color: c,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        opacity,
      }),
    );
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    o.add(s);
    return s;
  }
  return { mesh, box, ball, drum, halo, map };
}
export type Shapes = ReturnType<typeof shapes>;

// Batch repeated steelwork without baking moving parts into the scenery.
export function batch(root: T.Group) {
  const sets = new Map<string, T.Mesh[]>();
  for (const m of root.children) {
    if (!(m instanceof T.Mesh)) continue;
    const key = m.geometry.uuid + m.material.uuid;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key)!.push(m);
  }
  for (const ms of sets.values()) {
    if (ms.length < 3) continue;
    const m = ms[0]!,
      instances = new T.InstancedMesh(m.geometry, m.material, ms.length);
    ms.forEach((part, i) => {
      part.updateMatrix();
      instances.setMatrixAt(i, part.matrix);
      root.remove(part);
    });
    root.add(instances);
  }
}
