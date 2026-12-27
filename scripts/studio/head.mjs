// All dimensions are in the local millimetre space of the character's head.
// The turntable uses the same indexed surfaces for the poster and both looks.
import * as T from 'three';

const { sin, cos, PI, abs, sqrt, exp, max, min, hypot } = Math;
const mix = (a, b, t) => a + t * (b - a);
const clamp = (x) => min(1, max(0, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bell = (x, w) => exp(-((x / w) ** 2));
const oval = (x, y, w, h) => bell(x, w) * bell(y, h);
const vec = (...p) => new T.Vector3(...p);
const color = (hex) => new T.Color(hex);

const pose = new T.Quaternion().setFromEuler(new T.Euler(0.02, 0.105, 0.041, 'YZX'));
function place(x, y, z) {
  return vec(x * 0.000742, (y - 921) * 0.000775, z * 0.000771)
    .applyQuaternion(pose)
    .add(vec(-0.013, 0.951, 0));
}

// A regular patch with optionally joined normals along the cylindrical seam.
function painter(emit) {
  return (cols, rows, id, sample, loop = false) => {
    const g = new T.PlaneGeometry(2, 1, cols, rows);
    const pos = g.attributes.position,
      pts = [],
      colors = [];
    for (let i = 0; i < pos.count; i++) {
      const [x, y, z, tint] = sample(pos.getX(i), pos.getY(i) + 0.5);
      const p = place(x, y, z);
      pos.setXYZ(i, p.x, p.y, p.z);
      pts.push(p);
      colors.push(typeof tint === 'string' ? color(tint) : tint);
    }
    g.computeVertexNormals();
    const normals = g.attributes.normal;
    const n = (i) => vec().fromBufferAttribute(normals, i);
    if (loop) {
      for (let i = 0; i < pos.count; i += cols + 1) {
        const a = n(i)
          .add(n(i + cols))
          .normalize();
        normals.setXYZ(i, a.x, a.y, a.z);
        normals.setXYZ(i + cols, a.x, a.y, a.z);
      }
    }
    if (id === 5 || id === 4) {
      const stride = cols + 1;
      g.userData.flow = pts.map((point, i) => {
        const below = pts[i + stride] || point;
        const direction = (pts[i - stride] || point).clone().sub(below).normalize();
        const azimuth = Math.atan2(direction.z, direction.x);
        return [azimuth / (2 * PI) + 0.5, Math.asin(direction.y) / PI + 0.5];
      });
    }
    emit(g, pts, n, (i) => colors[i], id);
  };
}

function profile(rows, y, key) {
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1][0] < y) i++;
  const a = rows[max(0, i - 1)],
    b = rows[i],
    c = rows[i + 1],
    d = rows[min(rows.length - 1, i + 2)];
  const h = c[0] - b[0],
    t = clamp((y - b[0]) / h);
  const m = (h * (c[key] - a[key])) / (c[0] - a[0]);
  const n = (h * (d[key] - b[key])) / (d[0] - b[0]);
  return mix(b[key], c[key], t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * m - t * n);
}

// Jaw, cheekbones, temple, forehead and cranium. Each section gives height,
// half-width, front and back. The lowest section is under the chin.
const skull = [
  [751, 1, 61, 60],
  [755, 34, 87, 19],
  [765, 62, 104, -18],
  [784, 98, 111, -84],
  [806, 112, 112, -111],
  [817, 118, 115, -116],
  [832, 124, 119, -119],
  [865, 136, 121, -139],
  [888, 142, 122, -147],
  [914, 146, 121, -153],
  [948, 145, 121, -153],
  [977, 144, 126, -147],
  [1015, 139, 124, -137],
  [1056, 124, 106, -119],
  [1098, 80, 67, -78],
  [1117, 1, 0, -1],
];
// The chin rolls into the throat. Non-level loops climb from the underside
// of the jaw to the nape so the neck meets the head without a cut line.
// Heights at front, side and back, half-width, depths at front, side and back.
const jaw = [
  [687, 687, 687, 60, 54, -7, -65],
  [718, 719, 720, 60, 50, -9, -68],
  [742, 745, 751, 60, 48, -11, -73],
  [755, 760, 775, 62, 49, -12, -82],
  [757, 768, 788, 68, 55, -13, -92],
  [754, 772, 796, 76, 69, -12, -101],
  [757, 778, 802, 87, 89, -10, -107],
  [767, 786, 807, 97, 104, -8, -111],
  [784, 798, 811, 107, 111, -4, -113],
  [801, 806, 815, 112, 112, -2, -114],
  [817, 817, 820, 118, 115, 0, -116],
  [832, 832, 832, 124, 119, 0, -119],
];
const mouthY = (x) => 830 + 11.2 * (x / 54) ** 2 - (2.95 * x) / 54 - 0.41 * bell(x, 8) + 0.64 * sin(x / 19);
const bridge = [
  [852, 0, 20],
  [859, 3, 21],
  [864, 13, 21],
  [869, 24, 23],
  [876, 30, 24],
  [883, 29, 23],
  [894, 23, 19],
  [913, 15, 16],
  [937, 9, 15],
  [957, 3, 17],
  [975, 0, 18],
];
const eyeX = 60.5,
  eyeY = 922,
  eyeW = 35.75;
const globe = (dx, dy) => 118 - 0.276 * dx - (dx * dx + dy * dy) / 93;

function relief(x, y) {
  const a = abs(x);
  const lip = y - mouthY(x),
    eye = a - eyeX;
  // Round the cheeks into the mouth corners. Keep one side a little higher.
  let z = (9 - (0.9 * x) / 85) * oval(a - 82, y - 887 + x * 0.04, 43, 32) + 5 * oval(a - 41, y - 855, 39, 27);
  z += 4.1 * oval(x, y - 783, 41, 24) - 2.9 * oval(x, y - 808, 29, 9);
  z += 4.4 * oval(eye, y - 971, 57, 14) + 3.75 * oval(eye - 4, y - 903, 34, 15);
  z -= 8.5 * oval(eye, y - 929, 43, 30);
  z -= 4.4 * oval(a - 55, lip, 8, 7);
  z += 0.33 * oval(a - 7, y - 849, 7, 8);
  z += bell(x, 38) * (4.4 * bell(lip - 4, 6) + 5.7 * bell(lip + 6.7, 7) - 0.88 * bell(lip, 2.8));
  // Long bridge, rounded tip, soft wings and a tucked underside.
  z += profile(bridge, y, 1) * bell(x, profile(bridge, y, 2));
  z += 10 * oval(a - 21, y - 874, 10, 10) - 3.6 * oval(a - 15, y - 867.5, 6.8, 4);
  return z;
}

function front(x, y, recess = true) {
  const c = sqrt(max(0, 1 - (x / profile(skull, y, 1)) ** 2));
  const depth = profile(skull, y, 2) * c ** 0.81 + relief(x, y) * smooth(0, 0.42, c);
  if (!recess) return depth;
  const eye = abs(x) - eyeX;
  // Recess the sockets under the eyeballs. The lids blend this cut into skin.
  const edge = hypot(eye / eyeW, (y - eyeY - eye * 0.04) / (y > eyeY ? 22 : 15.5));
  return mix(depth, min(depth, globe(eye, y - eyeY) - 2.1), smooth(1.24, 1.03, edge));
}

function complexion(x, y) {
  const a = abs(x),
    lip = y - mouthY(x);
  const skin = color('#e6a47e');
  skin.lerp(color('#f1796a'), 0.42 * oval(a - 88, y - 885, 44, 26));
  skin.lerp(color('#ee7965'), 0.51 * oval(x, y - 879, 31, 18));
  skin.lerp(color('#b55e50'), 0.53 * oval(a - eyeX, y - 935, 50, 27));
  skin.lerp(color('#b4553d'), 0.44 * oval(a - 54, lip, 9, 6));
  skin.lerp(color('#ad4b3d'), 0.82 * bell(lip - 3, 6) * bell(x, 42));
  skin.lerp(color('#e9705a'), 0.79 * bell(lip + 6, 6.5) * bell(x, 35));
  skin.lerp(color('#ab7c6b'), 0.12 * smooth(830, 786, y));
  return skin;
}

function sculpt(patch) {
  patch(
    118,
    119,
    3,
    (u, v) => {
      const t = PI * u * (0.345 + 0.655 * u * u);
      const h = (v * 119 - 29) / 90;
      if (h < 0) {
        const [chin, side, nape, width, face, mid, back] = sweep(jaw, (v * 119) / 29);
        const c = cos(t),
          x = width * sin(t);
        const y = mix(side, c > 0 ? chin : nape, c > 0 ? c ** 2.25 : c * c);
        let z = mix(mid, c > 0 ? face : back, abs(c) ** (c > 0 ? 0.81 : 1));
        z += relief(x, y) * smooth(0, 0.42, c) * smooth(758, 793, y);
        return [x, y, z, complexion(x, y).lerp(color('#e6a47e'), smooth(50, 0, z))];
      }
      const y = 832 + 285 * h - 43 * sin(PI * h);
      const x = profile(skull, y, 1) * sin(t);
      const z = cos(t) > 0 ? front(x, y) : -cos(t) * profile(skull, y, 3);
      return [x, y, z, z > 0 ? complexion(x, y) : '#e6a47e'];
    },
    true,
  );
  // Soft, closed smile with tapered corners.
  patch(52, 5, 11, (u, v) => {
    const x = u * 56,
      k = max(0, 1 - u * u);
    const y = mouthY(x) + (v - 0.5) * (4.55 - 0.75 * u + 0.59 * sin(PI * u)) * k ** 0.49;
    const tint = color('#5e211c').lerp(color('#b9523f'), 0.75 * u ** 8 + 0.55 * (2 * v - 1) ** 4);
    return [x, y, front(x, y) + 1.37, tint];
  });
  for (const side of [-1, 1]) {
    patch(16, 4, 11, (u, v) => {
      const x = side * 15 + 5 * u;
      const y = 867.7 + 0.44 * side * u - 1.2 * u * u + (v - 0.5) * 2.9 * sqrt(1 - u * u);
      const tint = color('#8f4032').lerp(color('#c45642'), 0.7 * u * u + 0.5 * v * v);
      return [x, y, front(x, y) + 1, tint];
    });
  }
}

function ear(patch, side) {
  patch(
    34,
    21,
    16,
    (u, v) => {
      const t = u * PI * side,
        d = -cos(PI * v),
        r = sin(PI * v);
      const a = r * cos(t),
        b = r * sin(t),
        w = a * (28 + 4 * b);
      const bowl = oval(a, b - 0.06, 0.55, 0.63);
      const helix = 5 * bell(r - 0.76, 0.14) - 7 * bowl;
      const fold =
        4 * oval(a + 0.27, b - 0.12, 0.21, 0.4) +
        3 * oval(a - 0.08, b - 0.43, 0.39, 0.21) -
        4 * oval(a - 0.07, b + 0.1, 0.3, 0.35);
      const h = 15 * d + (helix + fold) * smooth(0, 0.4, d);
      const x = side * (144 + 0.74 * w + 0.68 * h + 6 * b);
      const z = -15 - 0.68 * w + 0.74 * h - 7 * b;
      const c = color('#e58b68').lerp(color('#ab493d'), d > 0 ? 0.66 * bowl : 0);
      return [x, 894 + 40 * b, z, c];
    },
    true,
  );
}

function eye(patch, side) {
  const cx = side * eyeX;
  const cy = eyeY + (side === -1 ? 0.3 : 0);
  const upper = side === 1 ? 22.3 : 20.1,
    lower = 14.75;
  function bounds(x) {
    const u = (side * (x - cx)) / eyeW;
    const v = sqrt(max(0, 1 - u * u)) * (1 - 0.18 * u * u);
    return [cy + 1.9 * u - lower * v, cy + 1.9 * u + upper * v * (1 - 0.11 * u)];
  }
  const cornea = (x, y) => globe((x - cx) * side, y - cy);
  patch(32, 12, 17, (u, v) => {
    const x = cx + eyeW * u,
      y = mix(...bounds(x), v);
    const white = color('#fff9f1').lerp(color('#c1816a'), 0.7 * u ** 6 + 0.22 * (1 - v) ** 4);
    white.lerp(color('#76515a'), 0.54 * v ** 5);
    return [x, y, cornea(x, y), white];
  });

  const px = cx - 2.88 - side * 0.75,
    py = cy + 3.35,
    r = 21.5;
  patch(34, 16, 12, (u, v) => {
    const x = px + r * u,
      h = r * sqrt(max(0, 1 - u * u));
    const [lo, hi] = bounds(x);
    const y = mix(max(lo, py - h), min(hi, py + h), v);
    // Iris UVs and proximity to the upper lid occupy the three paint channels.
    const uv = new T.Color(((u + 1) / 2) ** 2, (((y - py) / r) * 0.5 + 0.5) ** 2, clamp((hi - y) / 16) ** 2);
    return [x, y, cornea(x, y) + 0.29, uv];
  });

  // The rolled edge meets the cornea all the way around the opening, then
  // feathers outward into the brow and cheek. Avoid detached eyelid ribbons.
  patch(
    64,
    10,
    3,
    (u, v) => {
      const theta = -u * PI,
        up = sin(theta),
        dx = cos(theta);
      const left = cx + eyeW * dx,
        [lo, hi] = bounds(left);
      const y0 = up > 0 ? hi : lo;
      const x = left + dx * v * 17,
        y = y0 + up * v * (up > 0 ? 25 : 21);
      const roll = smooth(0, 0.15, v) * smooth(0.54, 0.12, v);
      const edge = abs(up) ** 0.65;
      let z =
        up > 0
          ? cornea(x, y) + 1.2 + 1.76 * roll * edge
          : cornea(left, y0) + 0.86 - 1.9 * v + 0.33 * roll * edge;
      z = mix(z, front(x, y, false), smooth(0, 0.82, v)) - 0.45 * smooth(0.78, 1, v);
      const c = complexion(x, y);
      c.lerp(color(up > 0 ? '#a44a33' : '#df9470'), (up > 0 ? 0.58 : 0.12) * (1 - v) ** 4);
      c.lerp(color('#a65848'), (up > 0 ? 0.32 : 0.025) * bell(v - 0.38, 0.079) * edge);
      c.lerp(color('#ffb68a'), 0.16 * roll);
      return [x, y, z, c];
    },
    true,
  );
  patch(40, 4, 15, (u, v) => {
    const x = cx + eyeW * u,
      y0 = bounds(x)[1];
    const y = y0 + (v - 0.27) * (4.55 + side * u * 1.4) * (1 - u * u) ** 0.43;
    const c = color('#341c1b').lerp(color('#9c4735'), v ** 6 * 0.53 + 0.4 * u ** 6);
    return [x, y, cornea(x, y) + 2.25 + sin(PI * v) * 1.2, c];
  });

  // One lifted brow gives the face a little curiosity.
  patch(38, 7, 14, (u, v) => {
    const t = (1 + side * u) / 2;
    const x = side * (23 + 79 * t);
    const center =
      970 + (side > 0 ? 7.5 : 0) + 6.25 * sin(PI * t) - 4.2 * t * t + 1.0 * sin(2.7 * PI * t - 2);
    const width = (16.2 - 2 * t) * smooth(0, 0.12, t) ** 0.35 * smooth(1, 0.58, t) ** 0.45;
    const y = center + width * (v - 0.5) + 0.1 * sin(t * 44 + v * 5);
    const c = color('#2c1712').lerp(color('#70432d'), 0.25 * v + 0.19 * t + 0.105 * sin(v * 28 + t * 14));
    return [x, y, front(x, y) + 0.37 + (3.25 * sin(v * PI) * width) / 17, c];
  });
}

export function buildHead(emit) {
  const patch = painter(emit);
  sculpt(patch);
  for (const s of [-1, 1]) {
    ear(patch, s);
    eye(patch, s);
  }
  hair(patch);
}

// Uniform Catmull–Rom interpolation keeps radii in step with the curve.
function sweep(stations, v) {
  const time = clamp(v) * (stations.length - 1);
  const i = min(Math.floor(time), stations.length - 2);
  const t = time - i;
  const a = stations[max(0, i - 1)],
    b = stations[i],
    c = stations[i + 1],
    d = stations[min(stations.length - 1, i + 2)];
  return b.map(
    (y, j) =>
      mix(y, c[j], t * t * (3 - 2 * t)) + t * (1 - t) * 0.5 * ((1 - t) * (c[j] - a[j]) - t * (d[j] - y)),
  );
}

function hair(patch) {
  // A continuous undercut with a dipped neckline, short sideburns and ear cutouts.
  const cap = [
    [776, 76, 93, 90],
    [807, 115, 122, 115],
    [834, 133, 126, 139],
    [883, 151, 125, 162],
    [933, 158, 131, 178],
    [973, 163, 136, 185],
    [1020, 167, 142, 178],
    [1065, 154, 136, 159],
    [1100, 129, 104, 131],
    [1126, 89, 77, 100],
    [1143, 49, 46, 60],
    [1149, 0, 0, 0],
  ];
  patch(
    122,
    38,
    4,
    (u, v) => {
      const theta = u * PI,
        a = abs(theta);
      const line =
        1043 -
        14 * bell(theta - 0.15, 0.13) -
        61 * smooth(0.34, 1.01, a) -
        47 * smooth(0.96, 1.36, a) -
        32 * bell(a - 1.28, 0.165) +
        2 * bell(a - 1.63, 0.2) -
        122 * smooth(1.75, 2.41, a) -
        20 * smooth(2.4, 3.12, a) +
        2.9 * sin(22 * a) +
        1.6 * cos(31 * a);
      const y = line + (1149 - line) * sin((PI * v) / 2);
      const phase = 23 * a + 0.018 * (y - 1010) + 2.3 * sin((y - 963) * 0.026 + 2 * a);
      const loft = smooth(0, 0.1, v) * smooth(1, 0.55, v);
      const tuck = 17 * smooth(0.06, 0, v) + 4 * smooth(0.2, 0, v);
      const w = loft * (2.2 * cos(phase) + 0.8 * sin(phase * 2 + 0.9)) - tuck;
      const x = (profile(cap, y, 1) + w) * sin(theta);
      const z = (profile(cap, y, cos(theta) > 0 ? 2 : 3) + w) * cos(theta);
      const shade = 0.4 + (0.2 + 0.15 * cos(phase)) * loft;
      const flow = (u + 1) / 2 + 0.014 * sin((y - 963) * 0.026 + 2 * a) * Math.sign(u);
      return [x, y, z, new T.Color(flow ** 2, v ** 2, shade ** 2)];
    },
    true,
  );

  // Swept locks. The two radii are the width across the flow and the height
  // above the scalp. A broad, rolled silhouette carries finer directional sheen.
  function lock(points, shade, segments = 23, sides = 16) {
    patch(
      sides,
      segments,
      5,
      (u, v) => {
        const [x, y, z, w, h] = sweep(points, v);
        const tangent = vec(...sweep(points, v + 0.001))
          .sub(vec(...sweep(points, v - 0.001)))
          .normalize();
        const across = tangent
          .clone()
          .cross(vec(x, y - 965, z))
          .normalize();
        const up = across.clone().cross(tangent);
        const a = PI * u;
        const groove = 1 + 0.061 * cos(5 * a + sin(v * PI * 2)) + 0.04 * cos(7 * a + v * 4 + 1.2);
        const p = vec(x, y, z)
          .addScaledVector(across, w * sin(a))
          .addScaledVector(up, h * cos(a) * groove);
        // The shader uses local coordinates to carry fine highlights with each wave.
        return [p.x, p.y, p.z, new T.Color(((u + 1) / 2) ** 2, v ** 2, shade ** 2)];
      },
      true,
    );
  }

  // The longer side sweeps across the front. Short broken waves on the
  // opposite side leave the brow open. Stagger the ends around the temple.
  lock(
    [
      [34, 1054, 88, 9, 3],
      [8, 1110, 84, 53, 35],
      [-48, 1128, 59, 64, 37],
      [-110, 1106, 18, 58, 34],
      [-141, 1064, -32, 48, 28],
      [-137, 1010, -77, 29, 16],
      [-118, 979, -90, 2, 1],
    ],
    0.5,
  );
  lock(
    [
      [25, 1043, 101, 14, 9],
      [-2, 1095, 112, 43, 28],
      [-49, 1116, 105, 56, 36],
      [-104, 1090, 85, 46, 33],
      [-148, 1055, 33, 42, 25],
      [-157, 1006, -16, 21, 15],
      [-142, 967, -46, 1, 1],
    ],
    0.64,
  );
  lock(
    [
      [22, 1033, 111, 4, 4],
      [6, 1082, 149, 23, 19],
      [-36, 1096, 160, 37, 23],
      [-85, 1079, 146, 37, 24],
      [-130, 1040, 110, 30, 18],
      [-153, 1024, 74, 22, 12],
      [-163, 1031, 30, 1, 1],
    ],
    0.74,
  );
  lock(
    [
      [20, 1029, 113, 2, 2],
      [-8, 1057, 144, 16, 15],
      [-47, 1052, 159, 21, 16],
      [-83, 1024, 154, 21, 14],
      [-112, 1002, 130, 17, 10],
      [-141, 999, 93, 11, 7],
      [-154, 1012, 73, 1, 1],
    ],
    0.59,
  );
  lock(
    [
      [-26, 1068, 149, 2, 2],
      [-63, 1055, 165, 14, 10],
      [-94, 1024, 151, 15, 10],
      [-119, 1008, 128, 11, 6],
      [-145, 1014, 105, 1, 1],
    ],
    0.88,
    21,
    12,
  );
  lock(
    [
      [-60, 1070, 140, 2, 3],
      [-85, 1057, 162, 9, 7],
      [-111, 1027, 141, 10, 8],
      [-135, 1015, 116, 8, 5],
      [-155, 1023, 99, 1, 1],
    ],
    0.78,
    18,
    12,
  );
  lock(
    [
      [-7, 1045, 131, 2, 2],
      [-34, 1041, 155, 11, 8],
      [-65, 1017, 162, 10, 8],
      [-79, 1002, 157, 6, 4],
      [-98, 995, 143, 0.5, 0.5],
    ],
    0.61,
    19,
    12,
  );
  lock(
    [
      [-84, 1054, 108, 5, 3],
      [-125, 1012, 98, 29, 21],
      [-149, 989, 67, 26, 17],
      [-158, 980, 18, 16, 12],
      [-148, 988, -41, 1, 1],
    ],
    0.49,
    21,
    14,
  );

  // Volume on the shorter side of the part.
  lock(
    [
      [16, 1042, 92, 5, 6],
      [46, 1090, 78, 45, 37],
      [90, 1093, 53, 59, 38],
      [126, 1068, 3, 49, 33],
      [145, 1024, -37, 36, 25],
      [135, 989, -78, 2, 2],
    ],
    0.56,
  );
  lock(
    [
      [26, 1040, 102, 8, 6],
      [54, 1080, 123, 37, 25],
      [96, 1075, 106, 41, 27],
      [134, 1045, 74, 33, 26],
      [149, 1019, 25, 21, 18],
      [151, 1019, -25, 1, 1],
    ],
    0.71,
  );
  lock(
    [
      [23, 1031, 107, 5, 4],
      [45, 1062, 146, 19, 15],
      [78, 1055, 151, 22, 16],
      [112, 1032, 128, 24, 16],
      [142, 1018, 94, 20, 13],
      [160, 1027, 64, 12, 8],
      [163, 1046, 52, 1, 1],
    ],
    0.8,
  );
  lock(
    [
      [25, 1030, 110, 2, 2],
      [51, 1039, 134, 12, 11],
      [85, 1027, 135, 13, 10],
      [117, 1001, 117, 14, 9],
      [143, 997, 85, 11, 7],
      [160, 1010, 68, 1, 1],
    ],
    0.59,
    19,
    14,
  );
  lock(
    [
      [41, 1043, 119, 1, 1],
      [74, 1039, 150, 11, 7],
      [108, 1013, 140, 8, 6],
      [132, 1004, 119, 7, 4],
      [148, 1008, 102, 1, 1],
    ],
    0.82,
    19,
    12,
  );
  lock(
    [
      [100, 1038, 80, 5, 4],
      [126, 1008, 85, 26, 20],
      [150, 988, 53, 23, 15],
      [158, 977, 6, 17, 11],
      [146, 983, -32, 1, 1],
    ],
    0.51,
    21,
    14,
  );

  // At the crown the part dissolves into waves reaching down the back.
  for (const s of [-1, 1]) {
    lock(
      [
        [s * 7, 1087, 56, 2, 2],
        [s * 36, 1125, 16, 42, 26],
        [s * 70, 1124, -35, 47, 24],
        [s * 94, 1093, -92, 45, 23],
        [s * 107, 1038, -122, 34, 17],
        [s * 101, 986, -132, 14, 9],
        [s * 81, 940, -135, 1, 1],
      ],
      0.54,
      24,
      16,
    );
    lock(
      [
        [s * 23, 1120, -7, 2, 2],
        [s * 23, 1133, -49, 35, 21],
        [s * 37, 1112, -101, 35, 16],
        [s * 56, 1075, -132, 35, 14],
        [s * 49, 1017, -156, 22, 11],
        [s * 23, 955, -165, 1, 1],
      ],
      0.52,
      21,
      14,
    );
    lock(
      [
        [s * 85, 1075, 19, 1, 1],
        [s * 130, 1062, 28, 35, 21],
        [s * 152, 1036, -6, 34, 19],
        [s * 154, 1007, -56, 28, 16],
        [s * 134, 967, -98, 13, 6],
        [s * 100, 962, -118, 2, 1],
      ],
      0.59,
      21,
      14,
    );
    lock(
      [
        [s * 117, 1036, 50, 2, 2],
        [s * 151, 1019, 24, 23, 14],
        [s * 158, 994, -17, 18, 13],
        [s * 147, 964, -54, 10, 7],
        [s * 134, 957, -74, 1, 1],
      ],
      0.56,
      19,
      12,
    );
  }
  // Small changes in the silhouette keep the part from looking painted on.
  lock(
    [
      [12, 1070, 119, 2, 2],
      [-7, 1115, 142, 7, 7],
      [-42, 1135, 137, 9, 6],
      [-83, 1123, 124, 7, 6],
      [-103, 1099, 108, 0.5, 0.5],
    ],
    0.83,
    20,
    10,
  );
  lock(
    [
      [-9, 1121, 75, 2, 2],
      [-60, 1163, 64, 5, 4],
      [-109, 1141, 22, 6, 5],
      [-133, 1095, -11, 1, 1],
    ],
    0.57,
    21,
    10,
  );
  lock(
    [
      [36, 1078, 101, 2, 2],
      [68, 1118, 92, 7, 7],
      [103, 1117, 65, 8, 7],
      [131, 1080, 37, 1, 1],
    ],
    0.78,
    18,
    10,
  );
  lock(
    [
      [73, 1051, 135, 1, 1],
      [101, 1050, 145, 6, 4],
      [132, 1031, 118, 6, 4],
      [164, 1038, 92, 0.5, 0.5],
    ],
    0.83,
    16,
    10,
  );
  lock(
    [
      [-50, 1094, 128, 1, 1],
      [-105, 1080, 149, 6, 6],
      [-142, 1044, 119, 6, 5],
      [-166, 1047, 82, 0.5, 0.5],
    ],
    0.71,
    19,
    10,
  );
}

// Percey Medium. Draw the outline and the lens openings separately in frame
// millimetres, then scale the whole front to the character's wider head.
export function buildGlasses(emit) {
  const patch = painter(emit);
  const outline = new T.Path();
  outline.moveTo(0, 15.5);
  outline.bezierCurveTo(5.3, 15.5, 7.0, 13.2, 9.7, 14.7);
  outline.bezierCurveTo(15.3, 18.0, 22.1, 21.5, 35.6, 21.5);
  outline.bezierCurveTo(48.3, 21.5, 55.7, 19.15, 64.7, 17.85);
  outline.quadraticCurveTo(66, 17.6, 66, 16.35);
  outline.lineTo(65.85, 10.8);
  outline.quadraticCurveTo(65.82, 9.5, 64.65, 8.9);
  outline.bezierCurveTo(61.6, 7.15, 60.8, 3.55, 59.65, -1.35);
  outline.bezierCurveTo(56.25, -15.65, 46.85, -22.4, 33.6, -22.4);
  outline.bezierCurveTo(18.95, -22.4, 11.25, -14.9, 7.25, -0.1);
  outline.bezierCurveTo(6.2, 3.9, 7.45, 4.3, 7.45, 6.45);
  outline.bezierCurveTo(7.45, 9.6, 3.55, 10.65, 0, 10.65);

  const opening = new T.Path();
  opening.moveTo(10, 3.85);
  opening.bezierCurveTo(10, 15.05, 17.65, 19.1, 34.95, 19.1);
  opening.bezierCurveTo(50.55, 19.1, 58, 15.55, 58, 5.35);
  opening.bezierCurveTo(58, -10.0, 49.2, -20.65, 33.75, -20.65);
  opening.bezierCurveTo(18.75, -20.65, 10, -12.0, 10, 3.85);

  const scaleX = 2.15,
    scaleY = 1.99,
    centerY = 920.3;
  // The stylized eyes are wider than the wearer's. Move each lens slightly
  // towards the nose, preserving the width and profile of each opening.
  const widthAt = (x) => scaleX * x - 4.85 * Math.tanh(x / 6.3);
  const depth = (x, y) => 136.9 - 0.00147 * x * x + 0.148 * (y - 925);
  const mirror = (p) => new T.Vector2(-p.x, p.y);
  const half = outline.getPoints(10);
  const outer = half.concat(half.slice(1, -1).reverse().map(mirror));
  const lens = opening.getPoints(19).slice(0, -1);
  const loops = [outer, lens.map(mirror), lens.slice().reverse()];
  // Encode local coordinates in the paint channels so the amber flecks
  // stay attached to the acetate through the full turn.
  const acetate = (x, y, z) =>
    new T.Color(((x + 165) / 330) ** 2, ((y - 870) / 100) ** 2, ((z + 80) / 240) ** 2);

  // A single piece of polished acetate around two cutouts. Bevels roll the
  // highlights continuously around the keyhole bridge and squared end pieces.
  const points = [],
    normals = [],
    colors = [],
    faces = [];
  const sections = [
    [1.08, 4.25, 0],
    [0.46, 4.06, 0.54],
    [0.12, 3.66, 1.08],
    [0, 3.03, PI / 2],
    [0, -3.03, PI / 2],
    [0.12, -3.66, PI - 1.08],
    [0.46, -4.06, PI - 0.54],
    [1.08, -4.25, PI],
  ];
  const contours = loops.map((loop) =>
    loop.map((p, i) => {
      const prev = loop[(i + loop.length - 1) % loop.length],
        next = loop[(i + 1) % loop.length];
      const t = p.clone().sub(prev).normalize().add(next.clone().sub(p).normalize()).normalize();
      const nx = -t.y,
        ny = t.x;
      for (const [inset, d, angle] of sections) {
        const x = widthAt(p.x) - inset * nx,
          y = centerY + scaleY * p.y - inset * ny;
        const pad = smooth(13, 7, abs(p.x)) * smooth(6, -1, p.y) * smooth(-14, -4, p.y);
        const z = depth(x, y) + d - 5.8 * pad * smooth(2, -4.25, d);
        points.push(place(x, y, z));
        const frontNormal = vec(0.00224 * x, -0.146, 1).normalize();
        const normal = frontNormal.multiplyScalar(cos(angle)).addScaledVector(vec(nx, ny, 0), sin(angle));
        normals.push(normal.applyQuaternion(pose));
        colors.push(acetate(x, y, z));
      }
      return new T.Vector2(widthAt(p.x) - 1.08 * nx, centerY + scaleY * p.y - 1.08 * ny);
    }),
  );
  const stride = sections.length;
  let base = 0;
  for (const loop of contours) {
    for (let i = 0; i < loop.length; ++i)
      for (let j = 0; j < stride - 1; ++j) {
        const a = base + i * stride + j,
          b = base + ((i + 1) % loop.length) * stride + j;
        faces.push(a, b, b + 1, a, b + 1, a + 1);
      }
    base += loop.length * stride;
  }
  for (const tri of T.ShapeUtils.triangulateShape(contours[0], contours.slice(1))) {
    const [a, b, c] = tri.map((i) => i * stride),
      back = stride - 1;
    faces.push(a, b, c, c + back, b + back, a + back);
  }
  const frame = new T.BufferGeometry().setFromPoints(points);
  frame.setIndex(faces);
  emit(
    frame,
    points,
    (i) => normals[i],
    (i) => colors[i],
    60,
  );

  // Broad flat temples taper above the ears, then bend behind them.
  const arm = [
    [132.0, 946.8, 114.4, 7.35, 4.0],
    [133.6, 946.7, 108.5, 7.4, 3.85],
    [137.9, 946.5, 93, 6.85, 3.7],
    [148, 944, 57, 5.9, 3.1],
    [154, 940, 21, 4.1, 2.65],
    [153, 936, -7, 3.85, 2.5],
    [149, 932, -20, 4.1, 2.65],
    [141, 921, -28, 4.65, 3.0],
    [136, 911, -34, 4.4, 3.1],
    [133, 908, -35, 0, 0],
  ];
  const square = (t) => Math.sign(t) * abs(t) ** 0.41;
  for (const side of [-1, 1]) {
    patch(
      16,
      36,
      60,
      (u, v) => {
        const [x, y, z, w, d] = sweep(arm, v);
        const dir = vec(...sweep(arm, v + 0.001))
          .sub(vec(...sweep(arm, v - 0.001)))
          .normalize();
        const across = dir
          .clone()
          .cross(vec(0, 1, 0))
          .normalize();
        const up = across.clone().cross(dir);
        const p = vec(x, y, z)
          .addScaledVector(up, w * square(cos(PI * u)))
          .addScaledVector(across, d * square(sin(PI * u)));
        p.x *= side;
        return [p.x, p.y, p.z, acetate(p.x, p.y, p.z)];
      },
      true,
    );
  }
  // Lenses follow the cutouts, including the flatter top and rounder bottom.
  for (const side of [-1, 1]) {
    patch(
      lens.length,
      5,
      63,
      (u, v) => {
        const edge = lens[Math.round(((1 - side * u) * lens.length) / 2) % lens.length];
        const px = mix(34, edge.x, v * 1.01),
          py = mix(0, edge.y, v * 1.01);
        const x = side * widthAt(px),
          y = centerY + py * scaleY;
        return [
          x,
          y,
          depth(x, y) + 2.8 * (1 - v * v),
          new T.Color((((px - 34) * side) / 50 + 0.5) ** 2, (py / 43 + 0.5) ** 2, v ** 2),
        ];
      },
      true,
    );
  }
}
