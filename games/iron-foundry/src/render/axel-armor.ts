import * as T from 'three';

// A single tile of mill scale, pits, and chips along the edges of the plates.
function patina() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  let seed = 41;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = c.createLinearGradient(0, 0, 48, 256);
  g.addColorStop(0, '#d0d0d0');
  g.addColorStop(0.45, '#858585');
  g.addColorStop(1, '#252525');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2800; i++) {
    const r = i < 200 ? 16 : 2;
    c.fillStyle = rand() < 0.5 ? '#fff2' : '#0003';
    c.fillRect(rand() * 256, rand() * 256, r * rand(), r * rand());
  }
  for (let j = 0; j < 4; j++) {
    c.translate(256, 0);
    c.rotate(Math.PI / 2);
    c.fillStyle = '#eeeeee80';
    c.fillRect(0, 0, 256, 2);
    for (let i = 0; i < 62; i++) {
      c.fillStyle = rand() < 0.25 ? '#121212' : '#ffffff99';
      c.fillRect(rand() * 256, rand() ** 4 * 20, rand() * 17, rand() * 7);
    }
    let x = rand() * 256;
    c.beginPath();
    c.moveTo(x, 0);
    for (let y = 0; y < 89; y += 12) c.lineTo((x += rand() * 25 - 12), y);
    c.strokeStyle = '#161616af';
    c.lineWidth = 3;
    c.stroke();
  }
  const map = new T.CanvasTexture(canvas);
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
        float wear=texture2D(tile,st).r;
        float key=max(0., dot(n,vec3(-.47,.66,.58)));
        float rim=max(0.,dot(n,vec3(.67,.74,-.02)));
        vec3 light=vec3(.36,.4,.56)+key*key*vec3(1.4,1.72,2.);
        vec3 rgb=paint*light*(.15+1.74*wear*wear);
        rgb+=vec3(1.,.37,.12)*pow(rim,6.)*(.045+wear*.36);
        rgb+=max(wear-.69,0.)*vec3(.38,.48,.6)*(.25+key);
        vec3 r=reflect(-normalize(eye),n);
        float shine=pow(max(0.,dot(r,vec3(-.58,.43,.69))),8.);
        rgb+=shine*paint*(.29+wear*1.65);
        rgb+=vec3(.06,.1,.19)*pow(max(0.,dot(r,vec3(-.4,-.91,.05))),5.)*wear;
        if(paint.b>0.9){
          float core=smoothstep(0.,.48,min(st.y,1.-st.y));
          rgb=mix(vec3(0.,.31,1.),vec3(.4,1.25,1.6),core)*(.52+wear*1.04);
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

// Emit clipped corners and bevels directly into one buffer per joint.
export function plates(joint: T.Object3D, material: T.Material) {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [];
  function plate(paint: number, center: Point, size: Point, cut = 6, rz = 0, rx = 0, ry = 0) {
    const [w, h, d] = size.map((n) => n / 2) as Point;
    const k = Math.min(cut, w * 0.65, d * 0.65);
    const bevel = Math.min(k * 0.55, 3, h * 0.45);
    const rotation = new T.Euler(rx, ry, rz);
    const inverse = new T.Quaternion().setFromEuler(rotation).invert();
    const offset = new T.Vector3(...center);
    function ring(y: number, inset: number) {
      const x = w - inset,
        z = d - inset,
        b = k - inset * 0.5;
      return [
        [-x + b, z],
        [x - b, z],
        [x, z - b],
        [x, -z + b],
        [x - b, -z],
        [-x + b, -z],
        [-x, -z + b],
        [-x, z - b],
      ].map(([u, v]) => new T.Vector3(u, y, v).applyEuler(rotation).add(offset));
    }
    const rings = [ring(-h, bevel), ring(-h + bevel, 0), ring(h - bevel, 0), ring(h, bevel)];
    const base = new T.Color(paint);
    const trim = base.clone().lerp(new T.Color(silver), paint === cyan ? 0 : paint === rubber ? 0.029 : 0.43);
    const vertex = (p: T.Vector3, col: T.Color, u: number, v: number) => {
      positions.push(p.x * 0.002, p.y * 0.002, p.z * 0.002);
      colors.push(col.r, col.g, col.b);
      uv.push(u, v);
    };
    for (let j = 0; j < 3; j++) {
      const a = rings[j]!,
        b = rings[j + 1]!;
      for (let i = 0; i < 8; i++) {
        const next = (i + 1) % 8;
        const col = j === 1 ? base : trim;
        vertex(a[i]!, col, 0, 0);
        vertex(a[next]!, col, 1, 0);
        vertex(b[next]!, col, 1, 1);
        vertex(a[i]!, col, 0, 0);
        vertex(b[next]!, col, 1, 1);
        vertex(b[i]!, col, 0, 1);
      }
    }
    for (const j of [0, 3]) {
      const top = rings[j]!;
      for (let i = 1; i < 7; i++) {
        for (const index of j ? [0, i, i + 1] : [0, i + 1, i]) {
          const p = top[index]!;
          const local = p.clone().sub(offset).applyQuaternion(inverse);
          vertex(p, base, 0.5 + local.x / (w * 2), 0.5 + local.z / (d * 2));
        }
      }
    }
  }
  function finish() {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    joint.add(new T.Mesh(geo, material));
  }
  return { plate, finish };
}
