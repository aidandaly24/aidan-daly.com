import { execFileSync as run } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import fs from 'node:fs';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const scratch = fs.mkdtempSync(join(tmpdir(), 'ad-studio-'));
process.chdir(scratch);
process.on('exit', () => {
  process.chdir(root);
  fs.rmSync(scratch, { recursive: true, force: true });
});
fs.copyFileSync(join(here, 'bake.cpp'), 'bake.cpp');
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const data = fs.readFileSync(join(root, '.bookshelf-city-live/actor/aidan.glb'));
const gltf = await new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
const actor = gltf.scene;
actor.updateMatrixWorld(true);
const meshes = [];

const xyz = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
actor.traverse((m) => {
  if (m.isMesh) {
    if (m.skeleton) m.skeleton.update();
    const mat = gltf.parser.associations.get(m.material)?.materials;
    meshes.push({ m, mat, geo: m.geometry });
  }
});
function points(m) {
  const buf = m.geometry.attributes.position;
  const pts = Array.from({ length: buf.count }, (_, i) =>
    m.getVertexPosition(i, xyz()).applyMatrix4(m.matrixWorld),
  );
  return pts;
}

const vertices = [],
  triangles = [];
const rgb = (hex) => new T.Color(hex),
  X = xyz(1),
  Y = xyz(0, 1),
  Z = xyz(0, 0, 1);
const clamp = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  let t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const identity = (p) => p;
function pushGeo(geo, positions, normal, paint, mat) {
  const base = vertices.length / 10;
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i],
      n = normal(i).normalize(),
      c = paint(i);
    vertices.push(p.x, p.y, p.z, n.x, n.y, n.z, c.r, c.g, c.b, mat);
  }
  if (geo.index) {
    for (const i of geo.index.array) triangles.push(i + base);
  } else for (let i = 0; i < positions.length; i++) triangles.push(i + base);
}
function add(g, hex, fn = identity, id = 40, soft = false) {
  const paint = rgb(hex);
  const pp = [];
  for (let i = 0; i < g.attributes.position.count; i++) {
    const p = fn(xyz().fromBufferAttribute(g.attributes.position, i));
    pp.push(p);
    g.attributes.position.setXYZ(i, ...p.toArray());
  }
  if (!soft) g.computeVertexNormals();
  pushGeo(
    g,
    pp,
    (i) => xyz().fromBufferAttribute(g.attributes.normal, i),
    () => paint,
    id,
  );
}
function ball(p, r, c, id = 40, fn = identity) {
  const size = Math.max(...r);
  let g = size < 0.003 ? new T.SphereGeometry(1, 6, 4) :
    size < 0.018 ? new T.SphereGeometry(1, 12, 8) : new T.SphereGeometry(1, 28, 18);
  g.scale(...r).translate(...p);
  add(g, c, fn, id, true);
}
function line(list, rad, hex, id = 40, fn = identity, closed = false) {
  const curve = new T.CatmullRomCurve3(
    list.map((t) => fn(xyz(...t))),
    closed,
  );
  add(new T.TubeGeometry(curve, list.length === 2 ? 1 : Math.max(10, list.length * 2), rad, rad < 0.002 ? 5 : 8, closed), hex, identity, id, true);
}
function native(m, mat, geo, shape, tint, normalAdjust = identity) {
  const pp = points(m);
  const vc = geo.attributes.color;
  let paint = typeof tint === 'string' ? rgb(tint) : null;
  const matrix = new T.Matrix3().getNormalMatrix(m.matrixWorld);
  const normals = geo.attributes.normal;
  pushGeo(
    geo,
    pp.map((p) => shape(p.clone())),
    (i) => {
      const norm = xyz().fromBufferAttribute(normals, i);
      if (m.isSkinnedMesh) {
        const x = xyz().fromBufferAttribute(geo.attributes.position, i);
        norm.copy(m.applyBoneTransform(i, x.clone().add(norm)).sub(m.applyBoneTransform(i, x)));
      }
      return normalAdjust(norm.applyMatrix3(matrix).normalize(), pp[i]);
    },
    (i) => {
      if (paint) return paint;
      let c = m.material.color.clone();
      if (vc) c.multiply(new T.Color().fromBufferAttribute(vc, i));
      return tint ? tint(c, pp[i]) : c;
    },
    mat,
  );
}
function writeMesh() {
  const head = new Uint32Array([vertices.length / 10, triangles.length / 3]);
  console.log('stats', head[0], head[1]);
  fs.writeFileSync(
    'figure.bin',
    Buffer.concat([
      Buffer.from(head.buffer),
      Buffer.from(new Float32Array(vertices).buffer),
      Buffer.from(new Uint32Array(triangles).buffer),
    ]),
  );
}

const exec = (args) =>
  run('./bake', args.map(String), { stdio: 'inherit', env: { ...process.env, OMP_NUM_THREADS: '4' } });
run('g++', ['-std=c++17', '-O3', '-march=native', '-ffast-math', '-fopenmp', 'bake.cpp', '-o', 'bake'], {
  stdio: 'inherit',
});
const sheet = (i, sc = 2) =>
  sharp(fs.readFileSync('view' + i + '.rgba'), {
    raw: { width: 384 * sc, height: 928 * sc, channels: 4 },
  });

const PI = Math.PI,
  cos = Math.cos,
  sin = Math.sin;
const tilt = 0.022,
  headYaw = 0.042,
  torsoYaw = -0.32;
const hatOffset = xyz(-0.012, 0.832, 0.000);
const fnorm = (n) => n.applyAxisAngle(X, 0.038).applyAxisAngle(Z, tilt).applyAxisAngle(Y, headYaw);
function face(p) {
  return fnorm(xyz(p.x * 0.717, (p.y - 0.79) * 0.778 + 0.017, p.z * 0.766)).add(hatOffset);
}

// Horizontal oval sections of the head, in millimeters. Interpolate the jaw,
// cheek and brow profiles with continuous slopes.
const sections = [
  [757,   1,  54,  53],
  [761,  34,  75,  20],
  [770,  65,  91, -20],
  [790, 100, 99, -67],
  [813, 117, 102,-100],
  [845, 126, 114,-128],
  [887, 137, 118,-141],
  [934, 139, 119,-147],
  [976, 138, 125,-145],
  [1024,131, 120,-135],
  [1060,116, 101,-111],
  [1095, 79,  67, -74],
  [1115,  1,   0,  -1],
];
function profile(y, column, rows = sections) {
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1][0] < y) i++;
  const a = rows[Math.max(0, i-1)], b = rows[i], c = rows[i+1];
  const d = rows[Math.min(rows.length-1, i+2)];
  const h = c[0] - b[0], t = clamp((y - b[0])/h);
  const m = h * (c[column] - a[column])/(c[0]-a[0]);
  const n = h * (d[column] - b[column])/(d[0]-b[0]);
  return mix(b[column], c[column], t*t*(3-2*t)) + t*(1-t)*((1-t)*m-t*n);
}
const bell = (x, w) => Math.exp(-((x/w)**2));
const oval = (x, y, w, h) => bell(x,w)*bell(y,h);
const smileLine = x => 841 + 3.9 * (x/46)**2 - 0.55 * x/46 - 0.8*bell(x, 7);
function relief(x, y) {
  const a = Math.abs(x), lip = y - smileLine(x);
  // Orbital rim, cheeks, philtrum, lips and chin.
  let z = -5.6*oval(a-62,y-933,39,20) + 6.0*oval(a-60,y-964,45,14);
  z += 9.2*oval(a-82,y-900,36,25) - 1.65*oval(a-45,lip,8,8);
  z += 1.35*oval(a-7,y-860,4,9);
  z += bell(x,34) * (4.0*bell(lip-4,5.2) + 5.4*bell(lip+6,7) - 0.9*bell(lip+15,8));
  z += 2.2*oval(x,y-794,45,17);
  // One continuous bridge, rounded tip and nostril wings.
  z += 12.5*oval(x,y-912,16,46) + 14.1*oval(x,y-886,20,22) + 4.8*oval(x,y-878,15,12);
  z += 9*oval(a-20,y-882,9,10) - 2.7*oval(a-14,y-877,6,4);
  return z;
}
function front(x, y) {
  const t = x/profile(y,1);
  const bend = Math.sqrt(Math.max(0,1-t*t));
  return profile(y,2)*bend**0.79 + relief(x,y)*smooth(0,0.45,bend);
}
const place = (x,y,z=front(x,y)) => face(xyz(x*.001,y*.001,z*.001));

// Sample the sculpt into indexed patches. Variable spacing concentrates the
// tessellation around the center of the face and along the eyelids.
function patch(cols, rows, id, sample) {
  const g = new T.PlaneGeometry(2, 1, cols, rows);
  const pos = g.attributes.position, pts = [], paints = [];
  for (let i = 0; i < pos.count; i++) {
    const [p, c] = sample(pos.getX(i),pos.getY(i)+0.5);
    pos.setXYZ(i,p.x,p.y,p.z);
    pts.push(p);
    paints.push(typeof c === 'string' ? rgb(c) : c);
  }
  g.computeVertexNormals();
  pushGeo(g,pts,i=>xyz().fromBufferAttribute(g.attributes.normal,i),i=>paints[i],id);
}

function sculpt() {
  patch(100, 91, 3, (u,v) => {
    const y = 757 + 358*v + 7*sin(2*PI*v);
    const angle = u*PI*(0.49 + 0.51*u*u);
    const x = profile(y,1)*sin(angle), a = Math.abs(x);
    const z = cos(angle) >= 0 ? front(x,y) : -cos(angle)*profile(y,3);
    const c = rgb('#de966e');
    if (z > 0) {
      const lip = y - smileLine(x);
      c.lerp(rgb('#ef765b'),0.31*oval(a-86,y-893,34,25));
      c.lerp(rgb('#c95243'),0.26*oval(x,y-885,25,13));
      c.lerp(rgb('#763e32'),0.79*oval(a-15,y-876,6.0,3.2));
      c.lerp(rgb('#a54f42'),0.45*oval(a-60,y-938,40,18));
      c.lerp(rgb('#b56250'),0.27*oval(a-45,lip,6,7));
      c.lerp(rgb('#b45242'),0.80*bell(lip-3,5.7)*bell(x,37));
      c.lerp(rgb('#d26053'),0.77*bell(lip+5,6.8)*bell(x,33));
      c.lerp(rgb('#7b645c'),0.23*smooth(845,798,y));
    }
    return [place(x,y,z),c];
  });
}
function expression() {
  patch(48,4,11,(u,v)=>{
    const x = u * 46;
    const y = smileLine(x) + (v-0.5) * 2.9 * (1-u*u)**0.55;
    const color = rgb('#773b34').lerp(rgb('#b66a54'), u**4 + 0.2*(2*v-1)**2);
    return [place(x,y,front(x,y)+0.72), color];
  });
}
function eyes(s) {
  const cx = 60*s, cy = 933;
  const lids = x => {
    const t = (x-cx)*s/30, f = Math.max(0,1-t*t)**0.68;
    return [cy+1.75*t-9*f,cy+1.75*t+11.6*f];
  };
  const cornea = (x,y) => {
    const [lo,hi] = lids(x);
    return front(x,y)+0.8+0.042*(hi-y)*(y-lo);
  };
  patch(32,10,17,(u,v)=>{
    const x = cx+30*u, y = mix(...lids(x),v);
    const c = rgb('#fff5e6').lerp(rgb('#ad877d'),0.67*u**4+0.58*v**6);
    return [place(x,y,cornea(x,y)),c];
  });
  // Both irises use the same gaze direction. Clip them to the eyelid arcs.
  const px = cx-1.1, py = cy+1.9, r = 13.2;
  patch(32,16,12,(u,v)=>{
    const x = px+u*r, h = r*Math.sqrt(Math.max(0,1-u*u));
    const [lo,hi] = lids(x);
    const y = mix(Math.max(lo,py-h),Math.min(hi,py+h),v);
    const d = Math.hypot(x-px,y-py)/r;
    const iris = rgb('#321b12').lerp(rgb('#724025'),smooth(3,-12,y-py));
    iris.lerp(rgb('#201614'),smooth(0.75,0.96,d));
    iris.lerp(rgb('#100d0f'),smooth(0.66,0.54,d));
    return [place(x,y,cornea(x,y)+0.48),iris];
  });
  for (const [dx,dy,size] of [[-4.1,4.0,3.25],[4,-4,1.15]]) {
    const x = px+dx, y = py+dy;
    ball([x*.001,y*.001,(cornea(x,y)+1.1)*.001],[size*.001,size*.00092,.0012],'#fff9e9',62,face);
  }
  for (const upper of [false,true]) {
    patch(32,5,3,(u,v)=>{
      const x = cx+30*u, [lo,hi] = lids(x);
      const f = Math.max(0,1-u*u)**0.56;
      const y = upper ? hi + 8*f*v : lo - 6*f*(1-v);
      const z = front(x,y)+0.45+f*(2.2*sin(PI*v)+1.2*(upper ? 1-v : v));
      const c = rgb('#df9875').lerp(rgb('#ae6350'),upper ? 0.6*(1-v) : 0.25*v);
      return [place(x,y,z),c];
    });
  }
  patch(32,2,15,(u,v)=>{
    const x = cx+30*u, hi = lids(x)[1];
    const y = hi+(v-.44)*(3.1+1.4*s*u)*(1-u*u)**0.5;
    return [place(x,y,front(x,y)+3.1),'#4a2820'];
  });
  patch(36,5,14,(u,v)=>{
    const t = (u*s+1)/2, x = s*(25+79*t);
    const arc = 959.5 + 5.7*sin(PI*t) - 6*t*t + (s>0 ? 1.7 : 0);
    const thickness = (13.7-3.7*t)*smooth(0,0.095,t)**0.35*smooth(1,0.64,t)**0.53;
    const y = arc + thickness*(v-0.5);
    const c = rgb('#40261d').lerp(rgb('#81503a'),0.32*v+0.24*t);
    return [place(x,y,front(x,y)+0.85+1.55*sin(PI*v)),c];
  });
}
// Continuous scalp, from the tapered neckline up to the crown. The front
// sweeps meet the volume beneath them, even from a true profile.
function scalp() {
  const outline = [
    [776,  70,  80,  84], [794, 93,  88, 100], [822, 121, 100, 130], [866, 140, 122, 155],
    [912, 145, 127, 173], [965, 153, 133, 177], [1002, 156, 137, 172],
    [1040,150, 137, 158], [1076,130, 114, 132], [1100,103,  91, 102],
    [1120, 65,  55,  65], [1130, 32,  29,  32], [1134, 0, 0, 0],
  ];
  patch(160, 42, 4, (u,v) => {
    const theta = PI*u, a = Math.abs(theta);
    const hairline = 1070 - 82*smooth(0.19,0.83,a) - 40*smooth(0.88,1.21,a)
      - 52*bell(a-1.395,.17) - 139*smooth(1.76,2.31,a) - 13*smooth(2.31,3.12,a);
    const low = hairline + 2.5*sin(12*theta) + 1.8*sin(24*theta);
    const y = low + (1134-low)*sin(PI*v/2);
    const t = (y-965)/167;
    const phase = a*21 + 1.6*sin(a*4 + 4*t) + 0.9*sin(7*t+a) - 2*t;
    const fade = smooth(0,.08,v) * smooth(.96,.55,v);
    const wave = fade*(1.8*sin(phase) + 0.62*sin(2*phase+0.7) + 0.38*cos(3*phase));
    const edge = (1-smooth(0,0.115,v));
    const tuck = (1 - smooth(0,.032,v)) * 16 + edge*4;
    const x = (profile(y,1,outline)+wave-tuck)*sin(theta);
    const fall = bell(a-0.64,0.46)*bell(y-1041,66);
    const z = (profile(y,cos(theta)>0?2:3,outline)+wave-tuck)*cos(theta)
      + 18*fall*smooth(0,0.115,v);
    const tint = rgb('#39251b').lerp(rgb('#67412d'),0.27+fade*(0.15*sin(phase)+0.08*sin(2*phase)));
    tint.lerp(rgb('#523628'),0.60*fall);
    tint.lerp(rgb('#2b1e18'),0.56*smooth(1010,840,y));
    return [place(x,y,z),tint];
  });
}
// Rounded ears, rotated toward the cheeks. The helix rolls into the bowl
// instead of leaving the back of the ear open in silhouette.
function ear(s) {
  patch(42, 23, 16, (u,v) => {
    const angle = u * PI*s, depth = -cos(PI*v), r = sin(PI*v);
    const a = r*cos(angle), b = r*sin(angle);
    const w = a*(26 + 4*b);
    const rim = depth > 0 ? 5*bell(r-0.78,0.12) - 6*oval(a,b-0.1,0.55,0.62) : 0;
    const fold = depth>0 ? 4*oval(a+.27,b-.12,.21,.40) + 2.8*oval(a-.08,b-.43,.39,.21)
      - 3.6*oval(a-.13,b+.06,.30,.35) : 0;
    const h = 14*depth + rim + fold;
    const x = s * (142 + 0.68*w + 0.73*h + 3*b);
    const z = -22 - 0.73*w + 0.68*h - 8*b;
    const c = rgb('#de946f').lerp(rgb('#a65444'),depth > 0 ? .68*oval(a,b-0.14,.55,.67) : 0);
    return [place(x,903+40*b,z),c];
  });
}
function head(glasses = false) {
  sculpt();
  scalp();
  expression();
  eyes(-1);
  eyes(1);
  ear(-1);
  ear(1);
  for (const { m, mat, geo } of meshes) {
    // Keep the two original front locks and their highlight strands.
    if (!/continuous_curtain_canopy|^mesh_(21|33)(_|$)/.test(m.name)) continue;
    function hair(p) {
      const height = smooth(0.994, 1.168, p.y);
      const end = smooth(0.116,0.203,Math.abs(p.x));
      const fringe = smooth(1.080, 0.998, p.y) * smooth(0.03, 0.105, p.z);
      p.x *= 1 - 0.153*end;
      p.x -= 0.008*height;
      p.z -= 0.018*smooth(0.035,0.14,p.z);
      p.z -= 0.030*end + 0.031*fringe*smooth(0.025,0.09,Math.abs(p.x));
      p.y -= 0.018*fringe + height*(0.018 + 0.008*sin(p.x*26));
      p.y -= 0.016*end;
      const seam = smooth(0.116,0,p.z);
      p.y -= seam*0.030;
      p.x *= 1 - 0.063*seam;
      p.x *= 1 - 0.046*end*smooth(0.107,0.041,p.z);
      p.y += 0.009*height;
      p.y -= 0.008 * height * smooth(0.106,0.025,p.z);
      p.y -= 0.004 * fringe * bell(p.x,0.06);
      return face(p);
    }
    native(m,mat,geo,hair,c=>c.multiply(xyzColor(5.8,3.75,2.2)).lerp(rgb('#4f3323'),0.13),fnorm);
  }
  if (glasses) addGlasses();
}
function xyzColor(r, g, b) {
  return new T.Color().setRGB(r, g, b);
}
function addGlasses() {
  const frame = (p) => fnorm(xyz(p.x * 0.719, (p.y - 0.79) * 0.778 + 0.017, p.z * 0.775)).add(hatOffset);
  const shell = '#392820',
    brass = '#dca758';
  for (const s of [-1, 1]) {
    let p = [];
    for (let i = 0; i < 56; i++) {
      const a = (i * PI) / 28;
      let x = 0.065 + 0.055 * Math.sign(cos(a)) * Math.pow(Math.abs(cos(a)), 0.84) * (1 + 0.08 * sin(a));
      let y = 0.933 + 0.047 * Math.sign(sin(a)) * Math.pow(Math.abs(sin(a)), 0.9);
      p.push([x * s, y, 0.145 - x * 0.129 + (y - 0.928) * 0.055]);
    }
    line(p, 0.0045, shell, 60, frame, true);
    line(
      [
        [0.11 * s, 0.96, 0.131],
        [0.131 * s, 0.96, 0.122],
        [0.15 * s, 0.953, 0.075],
        [0.16 * s, 0.943, -0.012],
        [0.158 * s, 0.928, -0.04],
      ],
      0.0051,
      shell,
      60,
      frame,
    );
    ball([0.116 * s, 0.957, 0.132], [0.004, 0.0026, 0.002], brass, 61, frame);
  }
  line(
    [
      [-0.017, 0.939, 0.142],
      [0, 0.945, 0.151],
      [0.017, 0.939, 0.142],
    ],
    0.0048,
    shell,
    60,
    frame,
  );
}

const body = (p) => p.applyAxisAngle(Y, torsoYaw).add(xyz((-0.012 * (p.y - 0.46)) / 0.36, 0, 0));
const rotate = (n) => n.applyAxisAngle(Y, torsoYaw);
function pants(p) {
  let { x, y, z } = p,
    s = x > 0 ? 1 : -1;
  let t = smooth(0.399, 0.08, y),
    norm = smooth(0.4, 0.27, y);
  let pivot = 0.061 + 0.012 * t;
  let cuff = smooth(0.21, 0.07, y);
  let widening =
    1 +
    0.32 * norm +
    0.035 * sin(114 * y + s * 1.5 + x * 20) * norm +
    0.035 * sin(205 * y + x * 52 + z * 51) * cuff;
  let dx = (x - s * pivot) * widening;
  let dz = z * (1 + 0.35 * norm + 0.04 * cos(96 * y + x * 33) * norm);

  let v = xyz(
    dx + s * pivot,
    y + 0.01 * t + 0.049 * clamp((y - 0.07) / 0.34),
    dz - 0.01 * t,
  ).applyAxisAngle(Y, torsoYaw * 0.66);
  v.x += s * t * (s > 0 ? 0.016 : 0.025);
  v.z += t * (s > 0 ? 0.009 : -0.016) + 0.016 * Math.sin(t * PI) * norm;
  return v;
}
function legs() {
  for (const { m, mat, geo } of meshes) {
    if ([26, 27, 29, 30, 31].includes(mat)) {
      const col = { 26: '#59718a', 27: '#677d97', 29: '#49627d', 30: '#334b61', 31: '#ba9368' }[mat];
      native(m, mat, geo, pants, col, (n) => n.applyAxisAngle(Y, torsoYaw * 0.66));
    }
  }
  for (const side of [-1, 1]) sneaker(side);
}
function loft(rows, c, id = 40, fn = body, arc = null) {
  const pts = [],
    faces = [],
    cols = 80,
    N = (rows.length - 1) * 4;
  const curves = rows[0].map(
    (_, k) =>
      new T.CatmullRomCurve3(
        rows.map((r, j) => xyz(j, r[k], 0)),
        false,
        'catmullrom',
        0.4,
      ),
  );
  for (let j = 0; j <= N; j++) {
    const [y, x, z, w, d, t = 0, slope = 0, open = 0, crease = 0] = curves.map(
      (cur) => cur.getPoint(j / N).y,
    );
    for (let i = 0; i <= cols; i++) {
      let angle = open + ((2 * PI - 2 * open) * i) / cols;
      let wrinkles =
        1 +
        crease *
          (0.55 * sin(7 * angle + y * 35) +
            0.28 * sin(13 * angle - y * 26) +
            0.6 * cos(3 * angle + y * 80));
      let v = xyz(w * sin(angle) * wrinkles, 0, d * cos(angle) * wrinkles);
      v.applyAxisAngle(Z, t)
        .applyAxisAngle(X, slope)
        .add(xyz(x, y, z));
      if (arc) arc(v, angle, j / N);
      pts.push(fn(v));
      if (j && i) {
        let k = j * (cols + 1) + i;
        faces.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1);
      }
    }
  }
  const g = new T.BufferGeometry().setFromPoints(pts);
  g.setIndex(faces);
  add(g, c, identity, id);
}
function folded(layers, c, id = 40) {
  const pts = [],
    idx = [];
  for (let j = 0; j < layers.length; j++)
    for (let i = 0; i < layers[j].length; i++) {
      pts.push(body(xyz(...layers[j][i])));
      if (j && i) {
        const k = pts.length - 1,
          n = layers[j].length;
        idx.push(k - n - 1, k - n, k, k - n - 1, k, k - 1);
      }
    }
  const g = new T.BufferGeometry().setFromPoints(pts);
  g.setIndex(idx);
  add(g, c, identity, id);
}

// Suede low-tops, warm white midsoles and a thin gum tread.
function sneaker(s) {
  const orient = (p) =>
    p
      .applyAxisAngle(Y, s > 0 ? 0.054 : -0.56)
      .add(xyz(s > 0 ? 0.09 : -0.096, 0.0005, s > 0 ? 0.01 : -0.035));
  function ring(rows, c, exponent) {
    const shape = (p, a, t) => {
      const u = Math.sign(sin(a)) * Math.abs(sin(a)) ** exponent;
      const v = Math.sign(cos(a)) * Math.abs(cos(a)) ** exponent;
      if (Math.abs(sin(a)) > 1e-6) p.x = (p.x / sin(a)) * u * (0.962 + 0.061 * v);
      const j = Math.min(rows.length - 2, Math.floor(t * (rows.length - 1)));
      const cz = mix(rows[j][2], rows[j + 1][2], t * (rows.length - 1) - j);
      if (Math.abs(cos(a)) > 1e-6) p.z = cz + ((p.z - cz) * v) / cos(a);
    };
    loft(rows, c, 40, orient, shape);
  }
  ring(
    [
      [0.0, 0, 0.022, 0.052, 0.091],
      [0.001, 0, 0.022, 0.061, 0.096],
      [0.007, 0, 0.022, 0.062, 0.097],
      [0.011, 0, 0.022, 0.061, 0.096],
    ],
    '#8e7251',
    0.669,
  );
  ring(
    [
      [0.007, 0, 0.022, 0.061, 0.096],
      [0.01, 0, 0.022, 0.064, 0.099],
      [0.022, 0, 0.022, 0.064, 0.099],
      [0.026, 0, 0.022, 0.062, 0.098],
      [0.027, 0, 0.022, 0.058, 0.094],
    ],
    '#e7dfd0',
    0.669,
  );
  ring(
    [
      [0.025, 0, 0.022, 0.061, 0.096],
      [0.038, 0, 0.022, 0.06, 0.095],
      [0.052, 0, 0.019, 0.058, 0.088],
      [0.058, 0, 0.012, 0.056, 0.076],
      [0.078, 0, -0.008, 0.053, 0.056],
      [0.091, 0, -0.018, 0.053, 0.05],
      [0.094, 0, -0.018, 0.049, 0.048],
    ],
    '#f3ede1',
    0.67,
  );
  ring(
    [
      [0.022, 0, 0.022, 0.062, 0.097],
      [0.031, 0, 0.022, 0.062, 0.097],
      [0.04, 0, 0.022, 0.06, 0.096],
    ],
    '#baafa1',
    0.669,
  );
  ring(
    [
      [0.084, 0, -0.016, 0.054, 0.054],
      [0.09, 0, -0.017, 0.055, 0.054],
      [0.095, 0, -0.017, 0.05, 0.051],
    ],
    '#b0a89c',
    0.72,
  );
  for (let side of [-1, 1]) {
    const tab = (x, y, z) => [side * x, y, z];
    for (let i = 0; i < 2; i++) {
      let z = 0.032 - i * 0.02;
      line(
        [tab(0.056, 0.041, z), tab(0.055, 0.052, z - 0.01), tab(0.052, 0.063, z - 0.019)],
        0.0049,
        '#253241',
        40,
        orient,
      );
    }
    line(
      [
        tab(0.031, 0.053, 0.09),
        tab(0.031, 0.063, 0.067),
        tab(0.031, 0.077, 0.044),
        tab(0.031, 0.083, 0.028),
      ],
      0.0052,
      '#c3b9aa',
      40,
      orient,
    );
  }
  for (let i = 0; i < 5; i++) {
    const z = 0.085 - 0.012 * i,
      y = 0.055 + 0.006 * i;
    line(
      [
        [-0.031, y, z],
        [0, y + 0.004, z + 0.003],
        [0.031, y, z],
      ],
      0.0033,
      '#fff9ea',
      40,
      orient,
    );
  }
}

function jacket(base = '#262b30', rib = '#171b20', seam = '#3f4548') {
  // Ribbed tee and the stand beneath the two folded collar leaves.
  loft(
    [
      [0.465, 0, 0, 0.04, 0.04],
      [0.467, 0, 0, 0.11, 0.073],
      [0.482, 0, 0, 0.115, 0.077],
      [0.625, 0, 0, 0.112, 0.075],
      [0.728, 0, 0, 0.13, 0.072],
      [0.765, 0, 0, 0.115, 0.068],
      [0.785, 0, 0, 0.058, 0.054],
      [0.805, 0, 0, 0.042, 0.037],
    ],
    '#f5efe2',
  );
  loft(
    [
      [0.753, 0, -0.004, 0.073, 0.063],
      [0.786, 0, -0.004, 0.064, 0.057],
      [0.805, 0, -0.004, 0.049, 0.043],
      [0.809, 0, -0.004, 0.041, 0.037],
    ],
    '#dfd8c8',
  );
  loft(
    [
      [0.755, 0, 0, 0.052, 0.048],
      [0.826, -0.005, -0.003, 0.046, 0.045],
      [0.844, -0.006, -0.006, 0.05, 0.054],
      [0.863, -0.008, -0.009, 0.056, 0.068],
    ],
    '#da9874',
    3,
  );
  const panels = [
    [0.49, 0, 0, 0.13, 0.091, 0, 0, 0.24, 0],
    [0.514, 0, 0, 0.135, 0.093, 0, 0, 0.22, 0.009],
    [0.535, 0, -0.001, 0.143, 0.101, 0, 0, 0.205, 0.032],
    [0.589, 0, -0.006, 0.139, 0.099, 0, 0, 0.21, 0.018],
    [0.689, 0, -0.006, 0.153, 0.096, 0, 0, 0.261, 0.011],
    [0.752, 0, -0.005, 0.16, 0.092, 0, 0, 0.3, 0.013],
    [0.776, 0, -0.004, 0.136, 0.086, 0, 0, 0.43, 0.003],
    [0.79, 0, -0.006, 0.105, 0.077, 0, 0, 0.49, 0.004],
    [0.8, 0, -0.008, 0.066, 0.066, 0, 0, 0.61, 0],
  ];
  function edge(row, s, f = 0) {
    const [y, x, z, w, d, , , o] = !row ? panels[0] : row;
    return [s * (sin(o) * w + f), y, z + cos(o) * d + 0.002];
  }
  loft(panels, base, 42);
  loft(
    [
      [0.482, 0, 0, 0.115, 0.079, 0, 0, 0.26],
      [0.485, 0, 0, 0.131, 0.093, 0, 0, 0.24],
      [0.508, 0, 0, 0.134, 0.095, 0, 0, 0.22],
      [0.512, 0, 0, 0.132, 0.093, 0, 0, 0.22],
    ],
    rib,
  );
  for (let s of [-1, 1]) {
    line(
      panels.map((r) => edge(r, s)),
      0.0028,
      rib,
      42,
      body,
    );
    line(
      panels.map((r) => edge(r, s, -0.002)),
      0.00148,
      '#baa388',
      61,
      body,
    );
    line(
      panels.map((r) => edge(r, s, 0.005)),
      0.00065,
      seam,
      42,
      body,
    );
    const tab = (x, y, z) => [s * x, y, z];
    folded(
      [
        [
          tab(0.034, 0.787, 0.07),
          tab(0.043, 0.805, 0.045),
          tab(0.06, 0.816, 0.002),
          tab(0.054, 0.815, -0.031),
        ],
        [
          tab(0.043, 0.756, 0.09),
          tab(0.061, 0.782, 0.068),
          tab(0.082, 0.798, 0.006),
          tab(0.077, 0.798, -0.038),
        ],
        [
          tab(0.062, 0.719, 0.084),
          tab(0.096, 0.764, 0.063),
          tab(0.116, 0.787, 0.001),
          tab(0.093, 0.786, -0.05),
        ],
      ],
      base,
      43,
    );
    line(
      [
        tab(0.034, 0.787, 0.071),
        tab(0.043, 0.756, 0.09),
        tab(0.062, 0.719, 0.084),
        tab(0.096, 0.764, 0.063),
        tab(0.116, 0.787, 0.001),
        tab(0.093, 0.786, -0.05),
      ],
      0.0017,
      seam,
      42,
      body,
    );
    line(
      [tab(0.067, 0.526, 0.094), tab(0.098, 0.565, 0.078), tab(0.124, 0.602, 0.054)],
      0.0072,
      rib,
      42,
      body,
    );
    line(
      [tab(0.06, 0.525, 0.092), tab(0.092, 0.56, 0.081), tab(0.12, 0.6, 0.057)],
      0.0024,
      seam,
      42,
      body,
    );
    // Dropped shoulders, elbow folds and cuffs.
    const pocket = s === 1;
    let arm = [
      [0.779, s * 0.121, -0.007, 0.011, 0.022, 0, 0, 0, 0],
      [0.76, s * 0.129, -0.007, 0.043, 0.058, s * -0.19, 0, 0, 0.015],
      [0.715, s * 0.142, -0.011, 0.055, 0.064, s * -0.25, 0, 0, 0.022],
      [0.65, s * 0.166, -0.012, 0.055, 0.063, s * -0.18, 0, 0, 0.026],
      [0.608, s * 0.174, -0.011, 0.057, 0.06, 0, 0, 0, 0.038],
    ];
    if (pocket)
      arm.push(
        [0.582, 0.172, 0.002, 0.055, 0.056, -0.24, -0.35, 0, 0.074],
        [0.553, 0.155, 0.032, 0.051, 0.054, -0.48, -0.57, 0, 0.055],
        [0.545, 0.141, 0.05, 0.051, 0.048, -0.7, -0.58, 0, 0.06],
        [0.541, 0.13, 0.062, 0.039, 0.039, -0.84, -0.63, 0, 0.02],
      );
    else
      arm.push(
        [0.566, -0.18, 0.004, 0.051, 0.059, 0, 0, 0, 0.025],
        [0.526, -0.177, 0.011, 0.054, 0.06, 0.025, -0.13, 0, 0.047],
        [0.506, -0.175, 0.014, 0.045, 0.053, 0.04, -0.15, 0, 0.05],
        [0.482, -0.176, 0.019, 0.045, 0.049, 0.06, -0.15, 0, 0.028],
        [0.471, -0.176, 0.02, 0.035, 0.038, 0.03, -0.09, 0, 0.02],
      );
    loft(arm, base, 42);
    if (pocket) {
      loft(
        [
          [0.548, 0.14, 0.055, 0.045, 0.048, -0.83, -0.63],
          [0.535, 0.122, 0.067, 0.04, 0.039, -0.99, -0.65],
          [0.531, 0.108, 0.074, 0.036, 0.033, -0.92, -0.67],
          [0.53, 0.105, 0.072, 0.012, 0.019, -0.92, -0.67],
        ],
        rib,
      );
      ball([0.102, 0.537, 0.071], [0.024, 0.019, 0.014], '#e19871', 3, body);
    } else {
      loft(
        [
          [0.48, -0.176, 0.02, 0.039, 0.042],
          [0.456, -0.176, 0.022, 0.038, 0.039],
          [0.451, -0.176, 0.022, 0.033, 0.035],
        ],
        rib,
      );
    }
  }
  // Wrist and a steel watch.
  for (const { m, mat, geo } of meshes)
    if (mat === 33) {
      const hand = (p) => {
        const y = Math.min(0.483, p.y + 0.02);
        const v = xyz((p.x + 0.14) * 0.94 - 0.175, y, p.z + 0.041);
        if (y >= 0.482) v.set(-0.176, 0.47, 0.02);
        return body(v);
      };
      native(m, mat, geo, hand, (c) => c.multiply(xyzColor(1.24, 1.36, 1.41)), rotate);
    }
  loft(
    [
      [0.45, -0.166, 0.029, 0.022, 0.025],
      [0.436, -0.167, 0.029, 0.021, 0.024],
    ],
    '#878685',
    61,
  );
  ball([-0.186, 0.443, 0.036], [0.005, 0.017, 0.017], '#aaa899', 61, body);
  ball([-0.192, 0.443, 0.036], [0.003, 0.014, 0.014], '#16191c', 61, body);
  ball([-0.169, 0.453, 0.028], [0.022, 0.032, 0.021], '#da9874', 3, body);
  loft(
    [
      [0.775, 0, -0.005, 0.084, 0.075, 0, 0, 0.81],
      [0.793, 0, -0.004, 0.073, 0.073, 0, 0, 0.79],
      [0.811, 0, -0.005, 0.064, 0.069, 0, 0, 0.78],
      [0.814, 0, -0.005, 0.061, 0.063, 0, 0, 0.78],
    ],
    base,
    42,
  );
  for (let i = 0; i < 2; i++)
    ball([-0.028, 0.491 + 0.007 * i, 0.099], [0.0039, 0.007, 0.0025], '#cbb395', 61, body);
}

function badge() {
  const fit = ([a, b]) => {
    const x = 0.057 + 0.00053 * a,
      y = 0.691 - 0.00053 * b;
    const z = 0.096 * Math.sqrt(1 - (x / 0.153) ** 2) - 0.002;
    return body(xyz(x, y, z));
  };
  for (const [shell, hole] of [
    [
      [
        [0, 43],
        [23, 1],
        [41, 1],
        [44, 43],
        [30, 43],
        [29.7, 36],
        [18, 36],
        [14.6, 43],
      ],
      [
        [23, 26],
        [29.4, 26],
        [29, 12],
      ],
    ],
    [
      [
        [43, 1],
        [59, 1],
        [69, 3],
        [74, 8],
        [77, 14],
        [77, 22],
        [74, 30],
        [69, 37],
        [61, 41],
        [50, 43],
        [46, 43],
      ],
      [
        [57, 12],
        [55.5, 32],
        [61, 30],
        [64, 25],
        [65, 18],
        [63, 14],
      ],
    ],
  ]) {
    const vec = (t) => t.map((a) => new T.Vector2(...a));
    const shape = new T.Shape(vec(shell));
    shape.holes.push(new T.Path(vec(hole)));
    add(new T.ShapeGeometry(shape), '#eee6d6', (p) => fit([p.x, p.y]), 50);
  }
}
function details() {
  badge();
  // Rolled crew neck, woven waistband and zip teeth.
  const loop = (w, d, y) =>
    Array.from({ length: 40 }, (_, i) => [
      w * sin((PI * i) / 20),
      y - 0.007 * cos((PI * i) / 20),
      d * cos((PI * i) / 20) - 0.004,
    ]);
  line(loop(0.053, 0.051, 0.799), 0.0041, '#e9ded1', 40, body, true);
  for (let i = 0; i < 126; i++) {
    let a = 0.26 + (i / 125) * (2 * PI - 0.52);
    line(
      [
        [0.132 * sin(a), 0.487, 0.0935 * cos(a)],
        [0.1347 * sin(a), 0.506, 0.095 * cos(a)],
      ],
      0.00064,
      '#262b30',
      42,
      body,
    );
  }
  for (let s of [-1, 1])
    for (let i = 0; i < 40; i++) {
      const y = 0.5 + 0.0059 * i;
      const f = smooth(0.58, 0.735, y);
      const x = 0.028 - 0.0015 * sin((y - 0.49) * 21) + 0.013 * f;
      const z = 0.0925 - 0.006 * smooth(0.55, 0.69, y);
      ball([x * s, y, z], [0.0017, 0.0013, 0.0016], '#b9b2a7', 61, body);
    }
}


// Store baked ambient occlusion with the geometry. Lighting turns with the camera.
import { MeshoptSimplifier } from 'meshoptimizer';
import { gzipSync } from 'node:zlib';
await MeshoptSimplifier.ready;
const prefix = join(root, 'public/assets/portrait-v6');
function save(file, data) {
  fs.mkdirSync(prefix, { recursive: true });
  fs.writeFileSync(join(prefix, file), data);
  console.log(file, data.length);
}
function compact(baseCount, baseOcclusion) {
  const total = vertices.length / 10;
  const ambient = fs.readFileSync('occ.bin');
  baseOcclusion.copy(ambient);
  const attr = new Float32Array(vertices);
  const remap = new Map(), idx = [];
  const vbuf = Buffer.alloc(14 * total);
  const groups = new Map();
  for (let i = 0; i < triangles.length; i += 3) {
    const id = i >= baseCount ? -1 : attr[triangles[i] * 10 + 9];
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(triangles[i], triangles[i + 1], triangles[i + 2]);
  }
  let without;
  for (const [id, group] of groups) {
    if (id === -1) without = idx.length;
    // Preserve the continuous scalp (4) and reduce only the fine strands (5–10).
    const strands = id > 4 && id <= 10;
    const ratio = strands ? 0.20 : [1, 2, 29, 40, 42].includes(id) ? 0.28 :
      [3, 4, 11, 12, 13, 14, 15, 16, 17, 18, 19, 33, 50, 62].includes(id) ? 1 : 0.55;
    const list = ratio === 1 ? group : MeshoptSimplifier.simplify(
      new Uint32Array(group), attr, 10, 3 * Math.floor(group.length / 3 * ratio), 0.0035
    )[0];

    for (const k of list) {
      if (!remap.has(k)) {
        const offset = 14 * remap.size;
        remap.set(k, remap.size);
        const a = k * 10;
        for (let j = 0; j < 3; j++) {
          const p = j === 1 ? attr[a + j] - 0.56 : attr[a + j];
          vbuf.writeInt16LE(Math.round(p * (j === 1 ? 50000 : 100000)), offset + 2 * j);
          vbuf.writeInt8(Math.round(127 * attr[a + 3 + j]), offset + 6 + j);
          vbuf[offset + 10 + j] = Math.round(255 * Math.sqrt(clamp(attr[a + 6 + j])));
        }
        vbuf[offset + 9] = attr[a + 9];
        vbuf[offset + 13] = Math.round(255 * ambient.readFloatLE(4 * k));
      }
      idx.push(remap.get(k));
    }
  }
  const count = remap.size;
  console.log('gpu vertices', count, 'triangles', idx.length / 3);
  // Byte planes and delta-coded indices keep the payload compact with ordinary gzip.
  const data = Buffer.alloc(12 + count * 14 + 2 * idx.length);
  data.writeUInt32LE(count, 0);
  data.writeUInt32LE(without, 4);
  data.writeUInt32LE(idx.length, 8);
  for (let j = 0; j < 14; j++) {
    for (let i = 0; i < count; i++) data[12 + j * count + i] = vbuf[i * 14 + j];
  }
  let at = 12 + count * 14;
  if (count > 65535) throw new Error('Too many vertices');
  let previous = 0;
  for (const i of idx) {
    const delta = (i - previous) & 65535;
    data.writeUInt16LE(delta, at);
    at += 2;
    previous = i;
  }
  save('model.bin', gzipSync(data, { level: 9 }));
}

// Keep a close-up of each look for checking the small features independently
// of the page's responsive sizing. The homepage never requests this file.
const portraits = [];
async function proof(i) {
  const input = await sheet(i,4)
    .extract({ left: 252, top: 0, width: 990, height: 1236 })
    .resize(400).png().toBuffer();
  portraits.push({input,left: portraits.length * 400, top:0});
}
async function portrait(name) {
  writeMesh();
  // A separate high-sample opening image, plus one optional turntable for non-GL browsers.
  exec([216, 4, 0.05, 752, 881, 0, 108, 36]);
  if (name === 'portrait') {
    await proof(0);
    await proof(108);
    await proof(36);
  } else {
    await proof(0);
    const strip = await sharp({
      create: {width:1600, height:502, channels:3, background:'#f8f7f2'},
    }).composite(portraits).jpeg({quality:94, mozjpeg:true}).toBuffer();
    save('close-up.jpg', strip);
  }
  for (const angle of [36, 108]) fs.unlinkSync('view'+angle+'.rgba');
  for (const size of [1, 2]) {
    const buffer = await sheet(0, 4)
      .resize(384 * size, 928 * size)
      .extend({ left: 320 * size, right: 320 * size, top: 64 * size, bottom: 32 * size, background: '#00000000' })
      .webp({ quality: 89, alphaQuality: 91, effort: 5 }).toBuffer();
    save(name + (size === 2 ? '@2x' : '') + '.webp', buffer);
  }
  const frames = Array.from({ length: 36 }, (_, i) => i * 4);
  exec([128, 2, 0.05, 752, 881, ...frames]);
  const parts = [];
  const raw = { width: 432, height: 1044, channels: 4 };
  for (const frame of frames) {
    const input = await sheet(frame).resize(raw.width, raw.height).raw().toBuffer();
    parts.push({ input, raw, left: raw.width * ((frame / 4) % 6), top: raw.height * Math.floor(frame / 24) });
    fs.unlinkSync('view' + frame + '.rgba');
  }
  const atlas = await sharp({
    create: { width: raw.width * 6, height: raw.height * 6, channels: 4, background: '#00000000' },
  }).composite(parts).webp({ quality: 80, alphaQuality: 75, effort: 4 }).toBuffer();
  save(name + '-turn.webp', atlas);
}

legs();
jacket();
details();
head(false);
await portrait('portrait');
const baseCount = triangles.length;
const baseOcclusion = fs.readFileSync('occ.bin');
addGlasses();
await portrait('glasses');
compact(baseCount, baseOcclusion);
