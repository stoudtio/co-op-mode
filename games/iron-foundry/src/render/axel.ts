import * as T from 'three';
import { group, type Shapes } from './model';
import { face } from './axel-face';
import { hair } from './axel-hair';
import { plates, steel, rubber, black, iron, edge, silver, cyan } from './axel-armor';
import type { GameState, Vec3 } from '../game/types';

const sides = [-1, 1] as const;
function torso(hips: T.Group, chest: T.Group, material: T.Material) {
  const belt = plates(hips, material);
  belt.plate(rubber, [0, 0, 0], [202, 90, 135], 24);
  belt.plate(iron, [0, 6, 63], [111, 46, 32], 10);
  belt.plate(black, [0, 42, 0], [249, 64, 168], 25);
  belt.plate(cyan, [0, 52, 0], [252, 21, 171], 26);
  belt.plate(iron, [0, 80, 0], [256, 36, 176], 26);
  for (const z of sides) belt.plate(black, [0, 80, z * 88], [116, 32, 6], 3);
  for (const i of sides) {
    belt.plate(iron, [i * 99, 14, 0], [55, 70, 185], 12, i * 0.2);
    for (const j of sides) {
      belt.plate(edge, [i * 99, 16, j * 89], [46, 58, 15], 6, i * 0.2);
      belt.plate(black, [i * 99, 17, j * 96], [39, 48, 8], 4, i * 0.2);
      belt.plate(black, [i * 55, 56, j * 85], [7, 31, 10], 2);
    }
  }
  belt.finish();
  const { plate, finish } = plates(chest, material);
  plate(black, [0, 90, 0], [225, 190, 147], 33);
  plate(iron, [0, 133, 0], [258, 112, 161], 42);
  plate(rubber, [0, 198, 0], [179, 53, 141], 24);
  plate(iron, [0, 194, 0], [205, 50, 161], 29);
  plate(rubber, [0, 219, 0], [186, 25, 149], 31);
  const neck = new T.Mesh(
    new T.CylinderGeometry(0.081, 0.088, 0.113, 24),
    new T.MeshLambertMaterial({ color: 0x783924 }),
  );
  neck.position.y = 0.474;
  chest.add(neck);
  for (const z of sides) {
    plate(black, [0, 99, z * 75], [149, 130, 25], 12);
    plate(iron, [0, 55, z * 84], [84, 74, 20], 9);
    if (z < 0) for (const y of [40, 55, 70]) plate(rubber, [0, y, -94], [54, 8, 6], 2);
    plate(black, [0, 20, z * 82], [120, 16, 23], 8);
    plate(iron, [0, 132, z * 88], [88, 77, 19], 9);
    plate(black, [0, 138, z * 95], [83, 44, 18], 7);
    plate(cyan, [0, 138, z * 106], [66, 21, 8], 2);
    plate(black, [0, 187, z * 86], [91, 33, 20], 6);
    plate(cyan, [0, 187, z * 97], [53, 13, 6], 2);
    for (const i of sides) {
      plate(black, [i * 61, 114, z * 86], [38, 106, 37], 8, -i * 0.34);
      plate(iron, [i * 60, 126, z * 98], [40, 60, 21], 6, -i * 0.34);
      plate(edge, [i * 68, 148, z * 102], [39, 16, 25], 5, -i * 0.34);
      plate(iron, [i * 47, 85, z * 96], [37, 37, 18], 5, -i * 0.63);
      plate(iron, [i * 65, 40, z * 77], [37, 35, 25], 6);
      plate(cyan, [i * 65, 40, z * 91], [16, 16, 5], 2);
      plate(cyan, [i * 42, 21, z * 96], [6, 5, 4], 1);
      plate(edge, [i * 78, 199, z * 59], [32, 66, 60], 9, i * 0.36);
    }
  }
  finish();
}

function leg(thigh: T.Group, shin: T.Group, i: number, material: T.Material) {
  const upper = plates(thigh, material);
  upper.plate(rubber, [0, -65, 0], [105, 170, 119], 17);
  for (const y of [-47, -97]) {
    upper.plate(black, [0, y, 0], [110, 45, 129], 17);
    upper.plate(iron, [i * 44, y, 0], [34, 41, 137], 10);
  }
  upper.finish();
  const { plate, finish } = plates(shin, material);
  plate(black, [0, -68, 0], [141, 197, 144], 19);
  plate(iron, [0, -45, 0], [154, 106, 154], 17);
  plate(cyan, [0, -12, 0], [159, 27, 161], 22);
  plate(black, [0, -35, 0], [166, 26, 167], 23);
  for (const z of sides) {
    plate(iron, [0, -72, z * 75], [96, 64, 16], 6);
    plate(black, [0, 8, z * 62], [135, 40, 58], 11);
    plate(edge, [0, 16, z * 73], [119, 24, 49], 10);
    plate(cyan, [0, -12, z * 85], [80, 22, 16], 4);
    for (const x of sides) plate(iron, [x * 52, 5, z * 86], [27, 46, 33], 7, x * 0.17);
  }
  plate(black, [i * 75, -73, 0], [14, 63, 93], 5);
  plate(iron, [i * 81, -73, 0], [9, 49, 78], 4);
  plate(iron, [0, -112, 0], [160, 35, 161], 18);
  plate(cyan, [0, -135, 5], [162, 15, 166], 19);
  plate(black, [0, -171, 25], [176, 60, 218], 24, -i * 0.05);
  plate(iron, [0, -157, 80], [178, 32, 116], 18, -i * 0.05);
  plate(rubber, [0, -196, 24], [179, 28, 222], 20, -i * 0.09);
  finish();
}

function arm(upper: T.Group, fore: T.Group, i: number, material: T.Material) {
  const shoulder = plates(upper, material);
  shoulder.plate(rubber, [0, -75, 0], [84, 161, 92], 20);
  for (const y of [-76, -107, -137]) shoulder.plate(black, [0, y, 0], [92, 26, 101], 18);
  shoulder.plate(black, [i * 8, -9, 0], [133, 94, 168], 21);
  shoulder.plate(iron, [i * 8, 10, 0], [135, 70, 169], 21);
  shoulder.plate(edge, [i * 8, 41, 0], [127, 21, 162], 20);
  shoulder.plate(iron, [i * 8, 54, 0], [99, 10, 137], 16);
  shoulder.plate(iron, [i * 8, -39, 0], [142, 17, 175], 21);
  shoulder.plate(black, [i * 67, 6, 0], [31, 72, 104], 11);
  shoulder.plate(iron, [i * 81, 8, 0], [12, 55, 85], 5);
  for (const y of [-4, 9, 22]) shoulder.plate(rubber, [i * 87, y, 0], [5, 6, 55], 2);
  shoulder.plate(cyan, [i * 84, -24, 0], [6, 7, 30], 2);
  for (const z of sides) {
    shoulder.plate(edge, [i * 5, 7, z * 82], [96, 66, 17], 6);
    shoulder.plate(iron, [i * 5, 6, z * 89], [85, 59, 10], 4);
    shoulder.plate(edge, [i * 38, 6, z * 93], [22, 61, 11], 4);
    shoulder.plate(silver, [0, 8, z * 94], [32, 32, 7], 3, 0.785);
    for (const k of sides) shoulder.plate(cyan, [0, 8, z * 99], [2, 40, 5], 1, k * 0.785);
    shoulder.plate(cyan, [-i * 34, -23, z * 90], [15, 10, 10], 3);
  }
  shoulder.finish();
  const { plate, finish } = plates(fore, material);
  plate(rubber, [0, -38, 0], [90, 125, 96], 22);
  plate(iron, [0, -41, 0], [108, 71, 116], 21);
  plate(edge, [0, -17, 0], [111, 24, 120], 21);
  plate(black, [0, -77, 0], [113, 23, 121], 22);
  plate(i < 0 ? cyan : iron, [0, -67, 0], [114, 9, 122], 21);
  plate(black, [0, -115, 0], [81, 63, 91], 17);
  for (let j = 0; j < 4; j++) {
    plate(black, [0, -124, 36 - j * 24], [99, 57, 23], 6, 0, 0.04);
    plate(black, [i * 8, -149 + 2 * Math.abs(j - 1), 36 - j * 24], [74, 31, 23], 5, -i * 0.17);
  }
  plate(iron, [-i * 39, -107, 36], [34, 57, 39], 8, i * 0.32, 0.42);
  if (i < 0) {
    plate(edge, [0, -121, 47], [65, 52, 17], 8);
    plate(cyan, [0, -121, 57], [39, 31, 9], 4);
    plate(cyan, [i * 52, -121, 0], [10, 32, 42], 4);
    plate(edge, [0, -119, -50], [58, 32, 13], 5);
    plate(cyan, [0, -119, -58], [39, 16, 6], 2);
  }
  finish();
}

export function sculpt(root: T.Object3D, s: Shapes) {
  // Joint transforms are in metres. The mesh builders use 500 units per metre.
  const hips = group(root, 0, 0.6763),
    chest = group(hips, 0, 0.196),
    head = group(chest, 0, 0.475, 0.027);
  const bust = group(head);
  bust.scale.setScalar(0.002);
  const expression = face(bust);
  hair(bust);
  const metal = steel();
  torso(hips, chest, metal.material);
  const thighs = sides.map((i) => group(hips, i * 0.133, 0));
  const shins = thighs.map((thigh) => group(thigh, 0, -0.28));
  const arms = sides.map((i) => group(chest, i * 0.298, 0.336));
  const forearms = arms.map((upper) => group(upper, 0, -0.284));
  // Billboards should disappear as their emitter turns edge-on.
  function glow(joint: T.Group, color: number, y: number, z: number, size: number, alpha: number) {
    const sprite = s.halo(joint, color, 0, y, z, size, alpha);
    const normal = new T.Vector3(),
      view = new T.Vector3();
    sprite.onBeforeRender = (_renderer, _scene, camera) => {
      normal.setFromMatrixColumn(sprite.matrixWorld, 2).normalize();
      view.setFromMatrixColumn(camera.matrixWorld, 2);
      sprite.material.opacity = alpha * T.MathUtils.smoothstep(Math.sign(z) * normal.dot(view), 0.05, 0.75);
    };
  }
  sides.forEach((i, j) => {
    const thigh = thighs[j]!,
      shin = shins[j]!,
      upper = arms[j]!,
      fore = forearms[j]!;
    leg(thigh, shin, i, metal.material);
    arm(upper, fore, i, metal.material);
    thigh.rotation.z = i * 0.4;
    shin.rotation.z = -i * 0.31;
    upper.rotation.z = i * 0.29;
    fore.rotation.x = -0.25;
    for (const z of sides) glow(shin, 0x008cff, -0.02, z * 0.219, 0.39, 0.61);
    for (const z of sides) glow(upper, 0x36cdff, 0.016, z * 0.224, 0.22, 0.5);
    for (const z of sides) glow(shin, 0x00aaff, -0.27, z * 0.19, 0.28, 0.46);
    glow(chest, 0x00afff, 0.276, i * 0.265, 0.37, 0.82);
    glow(hips, 0x00baff, 0.104, i * 0.218, 0.46, 0.59);
  });
  glow(forearms[0]!, 0x00cfff, -0.238, -0.14, 0.31, 0.67);
  const glove = group(forearms[0]!, 0, -0.242, 0.135);
  s.halo(glove, 0x00cfff, 0, 0, 0, 0.4);
  s.halo(glove, 0x00bbff, -0.12, 0, -0.12, 0.37);
  return {
    hips,
    chest,
    head,
    thighs,
    shins,
    arms,
    forearms,
    glove,
    blink: expression.blink,
    dispose() {
      expression.dispose();
      metal.dispose();
    },
  };
}

export function axel(scene: T.Scene, s: Shapes) {
  const root = group(scene);
  const rig = sculpt(root, s);
  const { hips, chest, head, thighs, shins, arms, forearms, glove } = rig;
  const sole = new T.Vector3();
  let grounded = true,
    landed = -1;
  return {
    glove,
    update(state: GameState, aim?: Vec3) {
      const { position: p, velocity: v, time: t } = state;
      root.position.copy(p);
      root.rotation.y = aim ? Math.atan2(aim.x - p.x, aim.z - p.z) : state.facing;
      const run = Math.min(1, Math.hypot(v.x, v.z) / 6);
      const air = !state.grounded;
      if (!grounded && !air) landed = t;
      grounded = !air;
      const land = Math.sin(Math.PI * T.MathUtils.clamp((t - landed) / 0.19, 0, 1));
      const stride = Math.sin(t * 14) * run * (1 - land);
      const recovery = Math.cos(t * 14) * run * (1 - land);
      const tuck = T.MathUtils.clamp(v.y / 10, -1, 1);
      const breath = Math.sin(t * 3.4);
      hips.position.y = air ? 0.677 : 0;
      chest.position.y = 0.196 + breath * 0.007;
      chest.rotation.set(0.13 * run + 0.18 * land, -0.14 * stride, 0.024 * breath);
      head.rotation.set(-0.074 - 0.08 * run, 0.09 * Math.sin(t * 1.6), 0.075 + 0.03 * breath);
      rig.blink(t % 3.81 > 2.92 && t % 3.81 < 3.05);
      sides.forEach((i, j) => {
        const swing = i * stride;
        const thigh = thighs[j]!,
          shin = shins[j]!;
        const lift = Math.max(0, -i * recovery);
        thigh.rotation.set(
          air ? i * (0.48 + 0.11 * tuck) - 0.41 : swing * 0.66 - lift * 0.66 - land * 0.62,
          0,
          i * (0.4 - 0.22 * run),
        );
        shin.rotation.set(air ? 0.7 + 0.17 * tuck : 0.62 * land + lift * 0.95, 0, -i * (0.31 - 0.22 * run));
        // Follow the lower boot through heel strike, toe-off and compression.
        if (!air) {
          for (const z of [-0.174, 0.27]) {
            sole
              .set(0, -0.42, z)
              .applyQuaternion(shin.quaternion)
              .add(shin.position)
              .applyQuaternion(thigh.quaternion);
            hips.position.y = Math.max(hips.position.y, -sole.y);
          }
        }
        arms[j]!.rotation.set(
          air ? -i * 0.63 : -swing * 0.69,
          0,
          i * (air ? 0.77 : 0.29 + 0.024 * breath),
          'YXZ',
        );
        forearms[j]!.rotation.x = -0.25 - run * 0.57;
      });
      if (!air) hips.position.y += 0.035 * stride * stride + 0.012 * land + 0.003 * run;
      if (aim) {
        const reach = Math.hypot(aim.x - p.x, aim.z - p.z);
        const pitch = Math.atan2(reach, p.y + 1.21 - aim.y);
        chest.rotation.y = 0;
        head.rotation.set((Math.PI / 2 - pitch) * 0.48, 0, 0.04);
        arms[0]!.rotation.set(
          -pitch - chest.rotation.x + 0.18,
          Math.atan2(0.298, Math.max(1, reach)),
          0,
          'YXZ',
        );
        forearms[0]!.rotation.x = -0.09;
      }
    },
    dispose() {
      rig.dispose();
      root.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Sprite) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      root.removeFromParent();
    },
  };
}
