import * as T from 'three';

// Mill scale, flecks of exposed steel and a few deep checks in the casting.
function patina() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  let seed = 41;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.fillStyle = '#888';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const r = i < 320 ? 3 + rand() * 15 : 0.5 + rand() * 2;
    const x = rand() * 256, y = rand() * 256;
    c.fillStyle = i < 320 ? (rand() < 0.5 ? '#fff1' : '#0002') : (rand() < 0.3 ? '#fff8' : '#0006');
    c.beginPath();
    c.moveTo(x - r, y);
    c.lineTo(x, y - r * rand());
    c.lineTo(x + r, y - r * 0.2);
    c.lineTo(x + r * 0.3, y + r * rand());
    c.fill();
  }
  for (let i = 0; i < 9; i++) {
    let x = rand() * 256, y = rand() * 256;
    const angle = rand() * 2 * Math.PI;
    c.beginPath();
    c.moveTo(x, y);
    for (let j = 0; j < 5; j++) {
      const a = angle + (rand() - 0.5) * 1.9;
      x += Math.cos(a) * 11;
      y += Math.sin(a) * 11;
      c.lineTo(x, y);
      if (j === 2) {
        c.lineTo(x + Math.sin(a) * 15, y - Math.cos(a) * 15);
        c.moveTo(x, y);
      }
    }
    c.lineWidth = 1.7;
    c.strokeStyle = '#090909df';
    c.stroke();
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

// Shared by all articulated plates. Use a broad studio reflection in view space
// to keep the graphite readable even while facing away from the foundry lights.
export function steel() {
  const tile = patina();
  const material = new T.ShaderMaterial({
    uniforms: { tile: { value: tile } },
    vertexColors: true,
    vertexShader: `
      varying vec3 n, paint, eye;
      varying vec2 st;
      void main(){
        n=normalize(normalMatrix*normal);
        st=uv;
        eye=-(modelViewMatrix*vec4(position,1.)).xyz;
        paint=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 n, paint, eye;
      varying vec2 st;
      uniform sampler2D tile;
      void main(){
        vec3 N=normalize(n);
        float wear=texture2D(tile,st).r;
        float key=max(0.,dot(N,vec3(-.47,.66,.58)));
        float rim=max(0.,dot(N,vec3(.67,.74,-.02)));
        vec3 r=reflect(-normalize(eye),N);
        float shine=max(0.,dot(r,vec3(-.58,.43,.69)));
        vec3 rgb;
        if(paint.b>0.9){
          float core=smoothstep(0.,.48,min(st.y,1.-st.y));
          rgb=mix(vec3(0.,.31,1.),vec3(.4,1.25,1.6),core)*(.65+wear*.85);
        }else if(paint.r>paint.b){
          // Oiled leather catches a soft, warm highlight across the knuckles.
          rgb=paint*(.42+key*1.12+pow(shine,4.)*.45)*(.7+.6*wear);
          rgb+=vec3(.19,.075,.03)*pow(rim,5.);
        }else{
          vec3 light=vec3(.31,.36,.52)+key*key*vec3(1.4,1.72,2.);
          rgb=paint*light*(.12+2.5*wear*wear);
          rgb+=vec3(1.,.37,.12)*pow(rim,6.)*(.045+wear*.36);
          rgb+=max(wear-.66,0.)*vec3(.38,.48,.6)*(.25+key);
          rgb+=pow(shine,12.)*(paint*1.35+vec3(.034,.05,.075))*wear*1.8;
          rgb+=vec3(.06,.1,.19)*pow(max(0.,dot(r,vec3(-.4,-.91,.05))),5.)*wear;
        }
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }`,
  });
  return { material, dispose: () => tile.dispose() };
}

type Point = [number, number, number];
export const rubber = 0x10101a,
  black = 0x1e1c27,
  iron = 0x343444,
  edge = 0x55586a,
  silver = 0x85899a,
  cyan = 0x00deff;

// Boot sections run from heel to toe (+Z). Keep both pads at the rig's
// contact height, cutting the arch into the rubber between them.
type Section = [z: number, halfWidth: number, bottom: number, top: number, bevel: number];
const outsole: Section[] = [
  [-87, 63, -210, -186, 5], [-74, 80, -210, -181, 6],
  [-28, 80, -210, -181, 6], [-13, 74, -196, -181, 4],
  [13, 74, -196, -181, 4], [34, 86, -210, -181, 6],
  [102, 89.5, -210, -181, 6], [122, 81, -210, -182, 6], [135, 63, -210, -188, 5],
];
const boot: Section[] = [
  [-84, 60, -192, -151, 7], [-69, 77, -192, -141, 9],
  [-24, 76, -191, -140, 9], [4, 70, -189, -140, 7],
  [56, 81, -191, -141, 9], [103, 85, -192, -158, 7], [135, 62, -194, -169, 6],
];
const toe: Section[] = [
  [44, 74, -166, -142, 5], [81, 84, -171, -141, 7],
  [105, 89, -176, -149, 7], [124, 80, -180, -158, 6], [138, 60, -184, -170, 4],
];

// Emit clipped corners and bevels directly into one buffer per joint.
export function plates(joint: T.Object3D, material: T.Material) {
  const positions: number[] = [],
    normals: number[] = [],
    indices: number[] = [],
    colors: number[] = [],
    uv: number[] = [];
  // The base castings in axel.ts precede their trim, vents and inlays.
  let shoulder = 0, shin = false;
  function plate(paint: number, center: Point, size: Point, cut = 6, rz = 0, rx = 0, ry = 0) {
    if (size[0] === 133 && size[1] === 94) shoulder = Math.sign(center[0]);
    if (size[0] === 141 && size[1] === 197) shin = true;
    const profile = shin && center[1] < -140 ? (paint === rubber ? outsole : paint === iron ? toe : boot) : null;
    const [w, h, d] = size.map((n) => n / 2) as Point;
    const k = Math.min(cut, w * 0.65, d * 0.65);
    // Only the palm, curled fingers and thumb are compact dark plates below
    // the wrist. Keep the metal emitter and its luminous inlays intact.
    const leather = center[1] <= -100 && Math.max(...size) < 100 && (paint === black || paint === iron);
    const glow = paint === cyan;
    const bevel = Math.min(k * (leather ? 0.9 : 0.55), glow ? 3 : 6, h * 0.45);
    const rotation = new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz));
    const offset = new T.Vector3(...center);
    // Flare the hanging hip guards over the thighs. Draw the lower edges
    // of the breastplate and shin panels in towards the body.
    const skirt = center[1] > 0 && center[1] < 20 && Math.abs(center[0]) > 90;
    const panel = center[0] === 0 && h >= 30 && w >= 40 && d < 16;
    function section(y: number, x: number, z: number, b: number, shift = 0) {
      return [
        [-x + b, z],
        [x - b, z],
        [x, z - b],
        [x, -z + b],
        [x - b, -z],
        [-x + b, -z],
        [-x, -z + b],
        [-x, z - b],
      ].map(([u, v]) => new T.Vector3(u, y, v! + shift));
    }
    function ring(y: number, inset: number) {
      const down = (1 - y / h) * 0.5;
      const taper = skirt ? 1.34 : panel ? 0.78 : 1;
      return section(y, (w - inset) * (1 + (taper - 1) * down), d - inset, k - inset * 0.5);
    }
    function buildRings() {
      if (profile) {
        rotation.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2));
        return profile.map(([z, width, bottom, top, bevel]) =>
          section(z - offset.z, width, (top - bottom) / 2, bevel, offset.y - (top + bottom) / 2));
      }
      // Roll the two upper castings into a low crown above the insignia.
      if (shoulder && center[1] === 41) return [
        section(-h, 64, 81, 25), section(-5, 68, 85, 27),
        section(4, 61, 78, 28), section(h, 50, 67, 24),
      ];
      if (shoulder && center[1] === 54) return [
        section(-h, 50, 67, 24), section(-2, 51, 68, 24),
        section(3, 37, 53, 19), section(h, 22, 36, 13),
      ];
      return [ring(-h, bevel), ring(-h + bevel, 0), ring(h - bevel, 0), ring(h, bevel)];
    }
    const rings = buildRings();
    const base = new T.Color(leather ? (paint === iron ? 0x70402e : 0x582f24) : paint);
    const trim = base.clone().lerp(new T.Color(silver), glow || leather ? 0 : paint === rubber ? 0.012 : 0.24);
    // Unroll the sides at a fixed scale, so a nick stays the same size on a
    // narrow bevel as on a breastplate. Only light strips need full-face UVs.
    const origin = offset.x + offset.z + w;
    const vertex = (p: T.Vector3, face: T.Vector3, col: T.Color, u: number, v: number) => {
      const point = p.clone().applyQuaternion(rotation).add(offset);
      // Roll the reflection over each face, retaining a hard break at the rim.
      const normal = new T.Vector3(p.x / w, p.y / (profile ? d : h), p.z / (profile ? h : d))
        .multiplyScalar(glow ? 0 : leather ? 0.65 : 0.32)
        .add(face).normalize().applyQuaternion(rotation);
      if (shoulder || (shin && !profile)) {
        // Fit the inlays to the same taper as their backing. Counter the
        // arm's outward cant so the rim slopes down over the deltoid.
        const slope = shoulder * 0.41;
        const rate = shoulder ? -0.002 : point.y < -35 ? 0.0015 : 0;
        const scale = 1 + rate * (point.y + (shoulder ? 20 : 35));
        // Inverse transpose of the taper followed by the shear.
        normal.y = scale * normal.y - rate * (point.x * normal.x + point.z * normal.z);
        normal.x += slope * normal.y;
        normal.normalize();
        point.x *= scale;
        point.z *= scale;
        point.y -= slope * point.x;
      }
      positions.push(point.x * 0.002, point.y * 0.002, point.z * 0.002);
      normals.push(normal.x, normal.y, normal.z);
      const shade = glow ? 1 : 0.89 + 0.33 * (profile ? -p.z : p.y) / h;
      colors.push(col.r * shade, col.g * shade, col.b * shade);
      uv.push(glow ? u : (u + origin) / 160, glow ? v : (v + offset.y) / 160);
    };
    const face = new T.Vector3();
    const last = rings.length - 1;
    for (let j = 0; j < last; j++) {
      const a = rings[j]!, b = rings[j + 1]!;
      const col = j === 0 || j === last - 1 ? trim : base;
      let u = 0;
      for (let i = 0; i < 8; i++) {
        const next = (i + 1) % 8;
        const left = a[i]!, right = a[next]!, upper = b[next]!;
        T.Triangle.getNormal(left, right, upper, face);
        const start = positions.length / 3;
        const end = u + rings[1]![i]!.distanceTo(rings[1]![next]!);
        vertex(left, face, col, glow ? 0 : u, glow ? 0 : left.y);
        vertex(right, face, col, glow ? 1 : end, glow ? 0 : right.y);
        vertex(upper, face, col, glow ? 1 : end, glow ? 1 : upper.y);
        vertex(b[i]!, face, col, glow ? 0 : u, glow ? 1 : upper.y);
        indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
        u = end;
      }
    }
    for (const j of [0, last]) {
      const start = positions.length / 3;
      face.set(0, j ? 1 : -1, 0);
      for (const p of rings[j]!) {
        vertex(p, face, base, glow ? 0.5 + p.x / (w * 2) : p.x, glow ? 0.5 + p.z / (d * 2) : p.z);
      }
      for (let i = 1; i < 7; i++) {
        if (j) indices.push(start, start + i, start + i + 1);
        else indices.push(start, start + i + 1, start + i);
      }
    }
  }
  function finish() {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
    geo.setIndex(indices);
    joint.add(new T.Mesh(geo, material));
  }
  return { plate, finish };
}
