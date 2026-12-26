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
  let g = new T.SphereGeometry(1, 32, 20);
  g.scale(...r).translate(...p);
  add(g, c, fn, id, true);
}
function line(list, rad, hex, id = 40, fn = identity, closed = false) {
  const curve = new T.CatmullRomCurve3(
    list.map((t) => fn(xyz(...t))),
    closed,
  );
  add(new T.TubeGeometry(curve, Math.max(18, list.length * 3), rad, 9, closed), hex, identity, id, true);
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
const tilt = -0.046,
  headYaw = 0.105,
  torsoYaw = -0.32;
const hatOffset = xyz(-0.012, 0.832, -0.005);
function face(p) {
  let { x, y, z } = p;
  let fx = Math.abs(x),
    front = smooth(0.0, 0.08, z);
  // Pull in the temple and lower the brows. Warp lids, pupils and skin together.
  const eye = front * Math.exp(-(((fx - 0.064) / 0.05) ** 4 + ((y - 0.933) / 0.053) ** 4));
  x =
    x * (1 - 0.082 * smooth(0.105, 0.19, fx) + 0.061 * smooth(0.9, 0.832, y) * smooth(0.765, 0.837, y)) -
    0.13 * eye * (x - Math.sign(x) * 0.064);
  y =
    y -
    0.35 * eye * (y - 0.933) -
    0.019 * front * Math.exp(-(((y - 1.005) / 0.033) ** 4)) * smooth(0.146, 0.08, fx);
  if (z > 0.08) {
    const smile = Math.exp(-(((y - 0.841) / 0.035) ** 2 + ((fx - 0.041) / 0.022) ** 2));
    y += smile * (x > 0 ? 0.006 : 0.002);
    z -= 0.012 * smooth(0.115, 0.159, z) * smooth(0.978, 0.91, y) * smooth(0.85, 0.89, y);
  }
  if (y > 1.01) {
    const l = smooth(1.01, 1.16, y);
    x = x * (1 - 0.06 * smooth(0.14, 0.21, fx)) + 0.014 * l;
    y += l * (0.013 + sin(x * 25) * 0.01);
    z += l * 0.008;
  }
  if (z < 0 && y < 0.94) y += 0.024 * smooth(0, -0.07, z) * smooth(0.94, 0.84, y);
  let a = xyz(x * 0.755, (y - 0.79) * 0.788, z * 0.79);
  return a.applyAxisAngle(X, -0.018).applyAxisAngle(Z, tilt).applyAxisAngle(Y, headYaw).add(hatOffset);
}
const fnorm = (n) => n.applyAxisAngle(X, -0.018).applyAxisAngle(Z, tilt).applyAxisAngle(Y, headYaw);
function head(glasses = false) {
  for (const { m, mat, geo } of meshes) {
    if (mat < 1 || mat > 18) continue;
    const isHair = mat >= 4 && mat <= 10;
    const brow = [1, 2, 14].includes(mat);
    const skin = (c, p) => {
      if (isHair) return c.multiply(xyzColor(3.3, 2.3, 1.7));
      if (brow) return c.multiplyScalar(0.69);
      if (mat === 3 || mat === 16) {
        const blush =
          Math.exp(-(((p.y - 0.899) / 0.028) ** 2 + ((Math.abs(p.x) - 0.097) / 0.031) ** 2)) *
          smooth(0.02, 0.09, p.z);
        c.multiply(xyzColor(1.24, 1.4, 1.54)).lerp(rgb('#ee9074'), 0.24 * blush);
      }
      return c;
    };
    function hair(p) {
      const t = smooth(-0.006, -0.04, p.z) * smooth(0.924, 0.805, p.y);
      const wave = sin(p.x * 78 + p.y * 28) * 0.014;
      p.z *= 1 - (0.263 + wave) * t;
      p.z += 0.039 * smooth(0.866, 0.78, p.y) * smooth(-0.045, -0.09, p.z);
      p.x *= 1 - 0.236 * t;
      p.y -= t * (0.004 + 0.006 * cos(p.x * 69));
      const curl = smooth(0.99, 1.06, p.y) * smooth(0.08, 0.16, p.z);
      p.z -= curl * 0.012;
      p.y -= curl * 0.014;
      return face(p);
    }
    native(m, mat, geo, isHair ? hair : face, skin, fnorm);
  }
  for (const s of [-1, 1]) {
    const x = s * 0.056 - 0.001;
    ball([x - 0.006, 0.941, 0.1165], [0.0049, 0.0069, 0.0024], '#fff6db', 62, face);
    ball([x + 0.005, 0.927, 0.1155], [0.0018, 0.0022, 0.0013], '#fff3e3', 62, face);
  }
  // Blend the part into a continuous crown.
  ball([0, 0.909, -0.055], [0.142, 0.103, 0.082], '#2d1d17', 4, face);
  ball([0, 1.09, 0.004], [0.127, 0.049, 0.102], '#322118', 4, face);
  for (const s of [-1, 1]) {
    ball([s * 0.109, 1.048, 0.049], [0.056, 0.069, 0.048], '#362318', 4, face);
  }
  if (glasses) addGlasses();
}
function xyzColor(r, g, b) {
  return new T.Color().setRGB(r, g, b);
}
function addGlasses() {
  const frame = (p) => fnorm(xyz(p.x * 0.76, (p.y - 0.79) * 0.788, p.z * 0.79)).add(hatOffset);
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
      [0.843, 0, 0, 0.044, 0.04],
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

// Everything below runs offline. No renderer or geometry goes into the browser.
const prefix = join(root, 'public/assets/portrait-v3');
function save(dir, file, data) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(dir + '/' + file, data);
  console.log(file, data.length);
}
const fmt = (i) => String(i).padStart(2, '0');
async function pack(name) {
  const dir = prefix + '/' + name;
  const manifest = {
    type: 'rendered-turntable',
    sourceSize: 1024,
    frames: 144,
    crop: [0.3125, 0.0625, 0.375, 0.90625],
    hd: { framesPerPage: 12, pages: [] },
  };
  writeMesh();
  const all = Array.from({ length: 144 }, (_, i) => i);
  exec([216, 2, 0.05, 752, 881, ...all]);
  const clips = [];
  for (let page = 0; page < 12; page++) {
    const parts = [];
    for (let k = 0; k < 12; k++) {
      let i = page * 12 + k;
      const rgba = await sheet(i, 2).resize(384, 928).raw().toBuffer();
      const raw = { width: 384, height: 928, channels: 4 };
      parts.push({ input: rgba, raw, top: 928 * Math.floor(k / 4), left: 384 * (k % 4) });
      if (i === 0) {
        const poster = await sharp(rgba, { raw })
          .extend({ left: 320, right: 320, top: 64, bottom: 32, background: '#00000000' })
          .webp({ quality: 88, alphaQuality: 82, effort: 5 })
          .toBuffer();
        save(dir, 'poster.webp', poster);
      }
      if (!(i % 2)) {
        const preview = await sharp(rgba, { raw }).resize(192, 464).raw().toBuffer();
        clips.push({
          input: preview,
          raw: { width: 192, height: 464, channels: 4 },
          top: 464 * Math.floor(i / 24),
          left: 192 * ((i / 2) % 12),
        });
      }
      fs.unlinkSync('view' + i + '.rgba');
    }
    const url = 'hd-' + fmt(page) + '.webp';
    const atlas = await sharp({
      create: { width: 1536, height: 2784, channels: 4, background: '#00000000' },
    })
      .composite(parts)
      .webp({ quality: 78, alphaQuality: 64, effort: 4 })
      .toBuffer();
    save(dir, url, atlas);
    manifest.hd.pages.push({
      url,
      columns: 4,
      tileWidth: 384,
      tileHeight: 928,
      bytes: atlas.length,
      start: page * 12,
      frames: 12,
    });
  }
  const spin = await sharp({
    create: { width: 2304, height: 2784, channels: 4, background: '#00000000' },
  })
    .composite(clips)
    .webp({ quality: 50, alphaQuality: 42, effort: 5 })
    .toBuffer();
  save(dir, 'spin.webp', spin);
  save(dir, 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
}
legs();
jacket();
details();
head(false);
await pack('no-glasses');
addGlasses();
await pack('glasses-hd');
