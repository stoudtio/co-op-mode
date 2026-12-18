import * as T from 'three';
import { pose, type Solid } from '../game/solids';
import type { GameState } from '../game/types';

function geometry(shape: Solid['shape']) {
  switch (shape) {
    case 'box':
      return new T.BoxGeometry();
    case 'cylinder':
      return new T.CylinderGeometry(0.5, 0.5, 1, 32);
    case 'cone':
      return new T.ConeGeometry(0.5, 1, 32);
    case 'sphere':
      return new T.SphereGeometry(0.5, 32, 20);
    case 'torus':
      return new T.TorusGeometry(0.35, 0.15, 16, 48).rotateX(Math.PI / 2).scale(1, 1 / 0.3, 1);
  }
}

export function creations(scene: T.Scene) {
  let last: Solid[] = [];
  const meshes: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
  function update({ scene: items, time }: GameState) {
    if (last !== items) {
      for (const m of meshes) {
        scene.remove(m);
        m.geometry.dispose();
        m.material.dispose();
      }
      meshes.length = 0;
      for (const item of items) {
        const m = new T.Mesh(
          geometry(item.shape),
          new T.MeshStandardMaterial({
            color: item.color,
            metalness: 0.19,
            roughness: 0.41,
            emissive: item.color,
            emissiveIntensity: 0.13,
          }),
        );
        m.name = 'group-' + item.group;
        m.scale.set(item.width, item.height, item.depth);
        meshes.push(m);
        scene.add(m);
      }
      last = items;
    }
    items.forEach((s, i) => {
      const m = meshes[i]!;
      const { x, y, z, angle } = pose(items, s, time);
      m.position.set(x, y, z);
      m.rotation.y = angle;
      m.updateMatrixWorld();
      if (s.spring) m.material.emissiveIntensity = 0.38 + 0.25 * Math.sin(time * 5);
    });
  }
  return { meshes, update };
}
