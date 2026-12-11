import * as THREE from 'three';
import type { GameState, Level } from '../game/types';
import { palette } from './palette';

// The only folder that imports three. It reads GameState and never writes it.

export type View = {
  render(state: GameState, alpha: number): void;
  dispose(): void;
};

export function createView(container: HTMLElement, level: Level): View {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(palette.soot);
  scene.fog = new THREE.Fog(palette.soot, 25, 70);

  scene.add(new THREE.HemisphereLight(0xffd8b0, 0x2a1a12, 1.4));
  const sun = new THREE.DirectionalLight(0xffe2c4, 3);
  sun.position.set(8, 16, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22 });
  scene.add(sun);
  const furnaceGlow = new THREE.PointLight(palette.molten, 120, 40, 2);
  furnaceGlow.position.set(0, 3, -10);
  scene.add(furnaceGlow);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  for (const box of level.boxes) {
    const geometry = new THREE.BoxGeometry(box.halfExtents.x * 2, box.halfExtents.y * 2, box.halfExtents.z * 2);
    const material = new THREE.MeshStandardMaterial({
      color: box.kind === 'floor' ? palette.floor : palette.steel,
      roughness: 0.85,
      metalness: 0.2,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(box.center.x, box.center.y, box.center.z);
    mesh.receiveShadow = true;
    mesh.castShadow = box.kind !== 'floor';
    scene.add(mesh);
    geometries.push(geometry);
    materials.push(material);
  }

  // A faint one-metre grid, so "make it three tiles wide" means something on camera.
  const floorBox = level.boxes.find((b) => b.kind === 'floor');
  if (floorBox) {
    const size = floorBox.halfExtents.x * 2;
    const grid = new THREE.GridHelper(size, size, palette.grid, palette.grid);
    grid.position.set(floorBox.center.x, floorBox.center.y + floorBox.halfExtents.y + 0.002, floorBox.center.z);
    const gridMaterial = grid.material as THREE.Material;
    gridMaterial.transparent = true;
    gridMaterial.opacity = 0.12;
    scene.add(grid);
    geometries.push(grid.geometry);
    materials.push(gridMaterial);
  }

  // Placeholder camera; the chase camera from #25 arrives with Axel.
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  camera.position.set(0, 9, 16);
  camera.lookAt(level.spawn.x, level.spawn.y, level.spawn.z);

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  return {
    render(state) {
      // The furnace breathes, so a still scene still shows the loop is alive.
      furnaceGlow.intensity = 120 + Math.sin(state.time * 2) * 25;
      renderer.render(scene, camera);
    },
    dispose() {
      window.removeEventListener('resize', resize);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
