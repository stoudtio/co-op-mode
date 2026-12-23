import { paint } from './axel-paint';
import * as T from 'three';

// Work in the same units as the sculpt. The chin is at the bottom of the portrait.
function portrait(closed: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 768;
  const c = canvas.getContext('2d')!;
  c.scale(3.84, 3.84);
  c.translate(100, 0);
  type Paint = string | CanvasGradient;
  function fill(path: string, paint: Paint) {
    c.fillStyle = paint;
    c.fill(new Path2D(path));
  }
  function wash(x: number, y: number, w: number, h: number, color: string) {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  function gradient(y: number, end: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, y, 0, end);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  c.fillStyle = gradient(33, 196, '#ba532b', '#ffbd89', '#ffdaaf', '#ffca97', '#cf7251');
  c.fillRect(-100, 0, 200, 200);
  wash(0, 135, 97, 73, '#fff0c8');
  wash(-24, 42, 63, 54, '#6d260c96');
  wash(47, 50, 21, 52, '#71260ca1');
  wash(0, 170, 65, 32, '#ffdaab');
  wash(0, 200, 88, 20, '#71221866');
  wash(0, 194, 40, 11, '#ffdaab');
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.translate(-0.5, -1);
    c.scale(1.013, 1.037);
    wash(81, 137, 34, 39, '#ff775b99');
    wash(52, 98, 64, 30, '#a64328b5');
    wash(65, 68, 43, 62, '#70260f99');
    wash(21, 102, 14, 20, '#b3543188');
    const eye = 'M20 109 Q24 101 48 99 Q65 97 72 103 Q73 120 64 134 Q44 131 25 133 Q20 124 20 109';
    if (!closed) {
      c.save();
      c.clip(new Path2D(eye));
      c.fillStyle = gradient(98, 122, '#312737', '#d6d6e4', '#fcffff');
      c.fillRect(15, 93, 66, 44);
      c.translate(43, 113);
      c.scale(side, 1);
      function oval(x: number, y: number, w: number, h: number, color: Paint) {
        c.fillStyle = color;
        c.beginPath();
        c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        c.fill();
      }
      oval(0, 0, 19.4, 22.3, gradient(-9, 21, '#080e21', '#003c63', '#087b99'));
      oval(0, 0, 18.5, 20, gradient(-12, 20, '#080918', '#071831', '#006396', '#03e6ff', '#b2ffff'));
      wash(0, 14, 16, 7, '#60ffff');
      oval(0, 0, 7.9, 10.8, gradient(-10, 11, '#060b19', '#082041'));
      wash(10, 1, 4, 4, '#59faffba');
      wash(-3, -5, 9, 9, '#a3f4ff80');
      oval(-3, -5, 4.85, 4.8, '#ffffff');
      c.restore();
      fill(
        'M20 116 Q17 104 24 101 Q52 88 76 98 L73 101 Q75 115 66 128 Q70 108 65 103 Q59 97 29 105 Q22 106 20 116',
        '#180f1a',
      );
      fill('M24 134 Q44 130 65 135 L64 132 Q47 129 24 134', '#234661');
    } else {
      fill('M20 123 Q48 125 72 115 Q66 128 23 126', '#281626');
    }
    c.shadowColor = '#832e1c99';
    c.shadowBlur = 14;
    c.shadowOffsetY = 11;
    fill(
      'M13 92 L15 82 L16 85 C38 80 61 62 79 81 C61 73 47 88 18 97 Q14 98 13 92',
      gradient(76, 96, '#77321a', '#954219', '#5d220f'),
    );
    c.restore();
  }
  wash(0, 143, 12, 6, '#ee8954');
  wash(0, 139, 7, 6, '#fff7db');
  fill('M-8 145 C-7 139 7 139 8 145 Q0 151 -8 143', gradient(141, 148, '#d86734', '#ffbc85'));
  wash(1, 171, 13, 5, '#c76c4277');
  wash(1, 165, 24, 3, '#fff8ea');
  wash(26, 157, 5, 4, '#d67845');
  fill(
    'M-29 159 Q-29 164 -17 162 C-2 160 17 165 26 157 L25 155 Q29 156 29 159 L27 159 C18 167 1 162 -18 164 Q-26 166 -31 162 Z',
    '#802f22',
  );
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function face(head: T.Object3D) {
  // Cross sections from chin to crown. Flatten the front gently for the eyes,
  // round the jaw underneath and push the nose out of the cheek surface.
  const sections: [number, number, number, number][] = [
    [0, 1, 1, 54],
    [3, 23, 27, 47],
    [10, 46, 55, 31],
    [21, 64, 73, 19],
    [38, 79, 85, 11],
    [68, 88, 94, 4],
    [106, 93, 98, 0],
    [145, 91, 96, -1],
    [178, 80, 82, -4],
    [198, 48, 50, -5],
    [211, 1, 1, -5],
  ];
  const radii = new T.CatmullRomCurve3(
    sections.map(([y, w, d]) => new T.Vector3(w, d, y)),
    false,
    'catmullrom',
  );
  const centers = new T.CatmullRomCurve3(
    sections.map((a) => new T.Vector3(0, 0, a[3])),
    false,
    'catmullrom',
  );
  const geo = new T.PlaneGeometry(1, 1, 96, 64);
  const { position, uv } = geo.attributes;
  const tint = [];
  for (let i = 0; i < position!.count; i++) {
    const t = uv!.getY(i);
    const { x: w, y: d, z: y } = radii.getPoint(t);
    const a = (uv!.getX(i) - 0.5) * 2 * Math.PI;
    const x = Math.sin(a) * w;
    const depth = (1 - Math.abs(Math.sin(a)) ** 2.65) ** (1 / 2.65);
    const front = Math.cos(a) > 0;
    const z =
      centers.getPoint(t).z +
      (front ? d * depth + 6 * Math.exp(-((x / 8) ** 2) - ((y - 57) / 7) ** 2) : d * Math.cos(a));
    position!.setXYZ(i, x, y, z);
    uv!.setXY(i, front ? 0.5 + x / 200 : 0.5 + (Math.sign(x) * w) / 200, y / 200);
    const edge = Math.pow(Math.abs(Math.sin(a)), 4);
    tint.push(1 - 0.16 * edge, 1 - 0.4 * edge, 1 - 0.5 * edge);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(tint, 3));
  geo.computeVertexNormals();
  const open = portrait(false),
    closed = portrait(true);
  const skin = paint(open);
  head.add(new T.Mesh(geo, skin));
  for (const side of [-1, 1]) {
    const ear = new T.SphereGeometry(1, 32, 24);
    const p = ear.attributes.position!;
    const colors = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const inset = Math.max(0, z - 0.77) / 0.23;
      const col = new T.Color(0xc56243)
        .lerp(new T.Color(0xffc48b), Math.max(0, z))
        .lerp(new T.Color(0x9c3920), Math.min(1, inset * 1.6));
      colors.push(col.r, col.g, col.b);
      p.setXYZ(
        i,
        side * (95 + 4 * y) + x * 20 + side * z * 7,
        y * 32 + 70,
        9 + z * 16 - side * x * 9 - 9 * inset,
      );
    }
    ear.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    head.add(new T.Mesh(ear, new T.MeshBasicMaterial({ vertexColors: true })));
  }
  return {
    blink(shut: boolean) {
      skin.uniforms.portrait!.value = shut ? closed : open;
    },
    dispose() {
      open.dispose();
      closed.dispose();
    },
  };
}
