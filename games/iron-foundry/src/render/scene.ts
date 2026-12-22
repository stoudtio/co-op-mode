import { creations } from './solids';
import * as T from 'three';
import type { GameState, Level, Vec3 } from '../game/types';
import { actor, core } from './actors';
import { group, shapes } from './model';
import { world } from './world';

export type Aim = { id: string; point: Vec3 };
export type View = ReturnType<typeof createView>;

/**
 * A new graphics context can arrive already lost while the browser restarts its
 * graphics process, and Three.js then throws. Ask again instead of staying blank.
 */
export async function createRenderer(tries = 40) {
  for (;;) {
    const canvas = document.createElement('canvas');
    try {
      return new T.WebGLRenderer({ canvas, antialias: true });
    } catch (error) {
      if (--tries < 1 || !canvas.getContext('webgl2')?.isContextLost()) throw error;
      await new Promise((done) => setTimeout(done, 250));
    }
  }
}

export function createView(renderer: T.WebGLRenderer, container: HTMLElement, level: Level, practice: boolean) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  container.appendChild(renderer.domElement);
  const scene = new T.Scene(),
    s = shapes();
  scene.background = new T.Color(practice ? 0xbcdedc : 0x211728);
  scene.fog = new T.FogExp2(practice ? 0xbcdedc : 0x582d37, practice ? 0.034 : 0.022);
  scene.add(new T.HemisphereLight(0xfff4ef, 0xffad87, 1.58));
  const key = new T.DirectionalLight(0xffeed6, 2.3);
  key.position.set(5, 8, 6);
  scene.add(key);
  const rim = new T.DirectionalLight(practice ? 0xffffff : 0xff8c26, 4);
  rim.position.set(-4, 3, -6);
  scene.add(rim);
  const blue = new T.PointLight(0x29bcff, 35, 8);
  scene.add(blue);
  const built = creations(scene);
  const env = world(scene, s, level, practice),
    hero = actor(scene, s, practice);
  const robot = practice ? null : core(scene, s);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1.9, 1.25),
    new T.MeshBasicMaterial({
      color: 0x020512,
      map: s.map,
      transparent: true,
      opacity: 0.93,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const pad = group(scene);
  s.drum(pad, 0x202735, 0, 0.05, 0, 2, 0.1);
  const spring = s.drum(pad, -0x46ffbc, 0, 0.097, 0, 1.92, 0.056);
  spring.material = spring.material.clone();
  s.drum(pad, 0x164259, 0, 0.122, 0, 1.73, 0.02);
  for (const i of [-1, 1]) s.box(pad, -0x46ffbc, i * 0.18, 0.14, 0, 0.51, 0.015, 0.105).rotation.y = -i * 0.6;
  const reticle = s.mesh(scene, new T.TorusGeometry(0.26, 0.018, 6, 32), -0xaaffec, 0, 0, 0);
  reticle.rotation.x = Math.PI / 2;
  const beam = new T.Line(
    new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]),
    new T.LineBasicMaterial({ color: 0x8dffff, transparent: true, opacity: 0.72 }),
  );
  beam.frustumCulled = false;
  scene.add(beam);
  const camera = new T.PerspectiveCamera(47, 1, 0.05, 130);
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1 ? 59 : 47;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);
  const ray = new T.Raycaster(),
    hand = new T.Vector3();
  let selected: T.Object3D | null = null;
  const localHit = new T.Vector3(), worldHit = new T.Vector3();
  let aim: Aim | null = null;
  const focus = new T.Vector3().copy(level.spawn),
    desired = new T.Vector3();
  let last = 0;
  return {
    point(x: number, y: number) {
      ray.setFromCamera(new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
      const hit = ray.intersectObjects([...env.targets, ...built.meshes], false)[0];
      selected = null;
      aim = null;
      if (hit && hit.object.name.startsWith('group-')) {
        selected = hit.object;
        selected.worldToLocal(localHit.copy(hit.point));
        aim = { id: hit.object.name, point: { x: hit.point.x, y: hit.point.y, z: hit.point.z } };
      } else if (hit) {
        const { position, scale, name } = hit.object;
        // A side click selects the object. A top click aims directly at the surface.
        const spot = hit.face?.normal.y === 1 ? hit.point : position;
        aim = { id: name, point: { x: spot.x, y: position.y + scale.y / 2, z: spot.z } };
      }
      return aim;
    },
    clear() {
      selected = null;
      aim = null;
    },
    render(state: GameState) {
      const { position: p, time: t } = state;
      const dt = Math.max(0, t - last);
      last = t;
      focus.lerp(desired.set(p.x, Math.max(0, p.y), p.z), 1 - Math.exp(-dt * 10));
      // Widen and pitch down for high bounces so the landing stays visible.
      const lift = Math.max(0, p.y - 2.7);
      if (lift > 0) focus.y = p.y;
      camera.position.set(focus.x, 3.35 + focus.y + lift * 0.66, focus.z + 5.85 + lift * 0.11);
      camera.lookAt(focus.x, 1.17 + focus.y - lift * 0.22, focus.z - 2.6);
      built.update(state);
      if (selected && aim) {
        if (selected.parent === scene) {
          selected.localToWorld(worldHit.copy(localHit));
          Object.assign(aim.point, { x: worldHit.x, y: worldHit.y, z: worldHit.z });
        } else {
          selected = aim = null;
        }
      }
      hero.update(state, aim?.point);
      robot?.(state);
      env.animate(t);
      blue.position.set(p.x - 1.5, p.y + 2, p.z - 1.2);
      const support = level.boxes.find(
        ({ center: c, halfExtents: h }) => Math.abs(p.x - c.x) <= h.x && Math.abs(p.z - c.z) <= h.z,
      );
      shadow.visible = !!support;
      if (support) shadow.position.set(p.x, support.center.y + support.halfExtents.y + 0.033, p.z);
      pad.visible = !!state.bounce;
      pad.position.copy(state.pad);
      spring.material.color.setHex(state.bounce === 10 ? 0xffcd45 : 0x46ffbc);
      reticle.visible = beam.visible = !!aim;
      if (aim) {
        reticle.position.copy(aim.point);
        reticle.position.y += 0.16;
        reticle.scale.setScalar(1 + 0.1 * Math.sin(t * 6));
        hero.glove.getWorldPosition(hand);
        beam.geometry.setFromPoints([hand, reticle.position]);
      }
      renderer.render(scene, camera);
    },
    dispose() {
      window.removeEventListener('resize', resize);
      scene.traverse((m) => {
        if (m instanceof T.InstancedMesh) m.dispose();
        if (m instanceof T.Mesh || m instanceof T.Line || m instanceof T.Points || m instanceof T.Sprite) {
          m.geometry.dispose();
          m.material.dispose();
        }
      });
      s.map.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
