import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const read = path => readFile(path, 'utf8');
const html = await read('public/index.html');
const css = await read('public/style.css');
const js = await read('public/app.js');

test('the identity, headline and portrait render without the module or WebGL', () => {
  assert.match(html, /Aidan Daly/);
  assert.match(html, /<h1>[\s\S]*Coming soon[\s\S]*<\/h1>/);
  assert.match(html, /<img id="portrait"[^>]+width="1024"[^>]+height="1024"[^>]+fetchpriority="high"/);
  assert.match(html, /portrait-v9\/portrait.webp/);
  assert.doesNotMatch(html + css + js, /three\.module|bookshelf-live|\.glb\b|@import/);
  assert.doesNotMatch(html + css, /-turn\.webp|model\.bin|turn\.js/);
});

test('initial source and portrait fit together in 80 KB before compression', async () => {
  const files = ['index.html', 'style.css', 'app.js', 'favicon.svg', 'assets/portrait-v9/portrait.webp'];
  const sizes = await Promise.all(files.map(async name => (await stat('public/' + name)).size));
  const initial = sizes.reduce((sum, bytes) => sum + bytes, 0);
  assert.ok(initial < 80000);
  const retina = await stat('public/assets/portrait-v9/portrait@2x.webp');
  assert.ok(initial - sizes.at(-1) + retina.size < 135000);
});

test('controls have names, keyboard help and motion preferences', () => {
  for (const label of ['Add glasses', 'Recenter figure', 'Spin Aidan', 'Lettering color']) {
    assert.ok(html.includes('aria-label="' + label + '"'));
  }
  assert.match(html, /id="spin-help"/);
  assert.match(js, /'aria-describedby', 'spin-help'/);
  assert.match(js, /'role', 'slider'/);
  assert.match(js, /prefers-reduced-motion/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /touch-action: pan-y/);
});

test('sharing metadata references the current static artwork', async () => {
  const image = 'https://aidan-daly.com/assets/aidan-daly-studio-v8.jpg';
  for (const name of ['og:image', 'twitter:image']) {
    assert.ok(html.includes(name + '" content="' + image + '"'));
  }
  assert.match(html, /og:image:width" content="1200"/);
  assert.match(html, /og:image:height" content="630"/);
  assert.ok((await stat('public/assets/aidan-daly-studio-v8.jpg')).size > 0);
  assert.ok((await stat('public/assets/studio-touch.png')).size > 0);
});

test('Vercel serves static output with the existing content security policy', async () => {
  const config = JSON.parse(await read('vercel.json'));
  assert.equal(config.outputDirectory, 'dist');
  assert.equal(config.framework, null);
  assert.ok(config.headers.some(rule => rule.headers.some(h => h.key === 'Content-Security-Policy')));
});

test('the character has a contact shadow without a floor ring', () => {
  assert.match(html, /class="floor"/);
  assert.doesNotMatch(html + js + css, /class="orbit"|id="marker"|#marker|\.orbit\b/);
});

test('a turn keeps its resolution and never blends neighboring angles', async () => {
  const renderer = await read('public/turn.js');
  assert.match(html, /portrait@2x\.webp 2x/);
  assert.match(js, /import\('\.\/turn\.js\?v=9'\)/);
  assert.match(js, /devicePixelRatio/);
  assert.match(renderer, /gl\.drawElements/);
  assert.doesNotMatch(js, /globalAlpha|globalCompositeOperation|hdTimer|settle\(/);
  assert.match(js, /webglcontextlost/);
});

test('the same ink effect handles mouse and touch and can be disabled', () => {
  assert.match(js, /pointermove', trace/);
  assert.match(js, /pointerdown', trace/);
  assert.match(js, /reduce\.matches \|\| !event\.isPrimary/);
  assert.match(js, /clipPath/);
});
test('the two irises look in the same direction in the opening pose', async () => {
  const { gunzipSync } = await import('node:zlib');
  const mesh = gunzipSync(await readFile('public/assets/portrait-v9/model.bin'));
  const count = mesh.readUInt32LE(0);
  // The turntable camera projects world X directly onto screen X at zero yaw.
  const xs = { iris: [], white: [] };
  for (let i = 0; i < count; i++) {
    const material = mesh[12 + 9 * count + i];
    if (material !== 12 && material !== 17) continue;
    const rawX = mesh[12 + i] + (mesh[12 + count + i] << 8);
    xs[material === 12 ? 'iris' : 'white'].push((rawX << 16) >> 16);
  }
  function bounds(points, side) {
    const eye = points.filter(x => Math.sign(x) === side);
    assert.ok(eye.length);
    const min = Math.min(...eye), max = Math.max(...eye);
    return { center: (min + max) / 2, width: max - min };
  }
  const gaze = [-1, 1].map(side => {
    const lid = bounds(xs.white, side);
    const iris = bounds(xs.iris, side);
    return (iris.center - lid.center) / lid.width;
  });
  assert.ok(gaze.every(shift => Math.abs(shift) < 0.05));
  assert.ok(Math.abs(gaze[0] - gaze[1]) < 0.04);
});

test('the frames sit below the brows and the lenses cover both eyes', async () => {
  const { gunzipSync } = await import('node:zlib');
  const mesh = gunzipSync(await readFile('public/assets/portrait-v9/model.bin'));
  const count = mesh.readUInt32LE(0);
  const word = (axis, i) => {
    const lo = 12 + 2 * axis * count + i;
    return ((mesh[lo] + (mesh[lo + count] << 8)) << 16) >> 16;
  };
  // Project the new model in millimetres, with the same tilt as the WebGL camera.
  const points = new Map([[14, []], [17, []], [60, []], [63, []]]);
  for (let i = 0; i < count; i++) {
    const set = points.get(mesh[12 + count * 9 + i]);
    if (!set) continue;
    const x = word(0, i) / 100;
    const y = (560 + word(1, i) / 50 - .05 * word(2, i) / 100) / Math.hypot(1, .05);
    set.push({ x, y });
  }
  const bounds = (material, side, axis) => {
    const values = points.get(material).filter(p => Math.sign(p.x) === side).map(p => p[axis]);
    assert.ok(values.length);
    return [Math.min(...values), Math.max(...values)];
  };
  for (const side of [-1, 1]) {
    const [brow] = bounds(14, side, 'y');
    const [, rim] = bounds(60, side, 'y');
    assert.ok(brow - rim > 1, 'The rim should leave a visible gap beneath the eyebrow');
    for (const axis of ['x', 'y']) {
      const [start, end] = bounds(17, side, axis);
      const [lo, hi] = bounds(63, side, axis);
      assert.ok(start - lo > 4 && hi - end > 4, 'Keep the eyes clear of the rim');
    }
  }
});

test('the close-up uses the same version of the face and starts with glasses off', async () => {
  const viewer = await read('public/portrait/index.html');
  const script = await read('public/portrait/studio.js');
  assert.match(viewer, /portrait-v9\/frames\/face-0\.webp/);
  assert.match(viewer, /class="glasses" aria-pressed="false"/);
  assert.match(script, /portrait-v9\/model\.bin/);
  assert.match(script, /turn\.js\?v=9/);
  assert.match(script, /webglcontextlost/);
  assert.match(script, /prefers-reduced-motion/);
});

test('the acetate front is one closed surface with two lens openings', async () => {
  const { gunzipSync } = await import('node:zlib');
  const mesh = gunzipSync(await readFile('public/assets/portrait-v9/model.bin'));
  const count = mesh.readUInt32LE(0);
  const plain = mesh.readUInt32LE(4);
  const total = mesh.readUInt32LE(8);
  const start = 12 + 16 * count;
  // Each undirected edge of a closed frame belongs to two triangles.
  const links = new Map(), triangle = [];
  let vertex = 0;
  for (let i = 0; i < total; i++) {
    vertex = (vertex + mesh.readUInt16LE(start + 2 * i)) & 65535;
    if (i < plain) continue;
    const material = mesh[12 + count * 9 + vertex];
    if (material === 63) break;
    assert.equal(material, 60, 'The rims, bridge and temples use the same acetate');
    if (!links.has(vertex)) links.set(vertex, new Map());
    triangle.push(vertex);
    if (triangle.length < 3) continue;
    for (const a of triangle) {
      const neighbors = links.get(a);
      for (const b of triangle) if (a !== b) neighbors.set(b, (neighbors.get(b) || 0) + 1);
    }
    triangle.length = 0;
  }
  // The front precedes the two separate arms in the optional index range.
  const front = new Set([links.keys().next().value]);
  let edges = 0;
  for (const a of front) {
    for (const [b, uses] of links.get(a)) {
      assert.equal(uses, 2, 'No open seams along the bevels or bridge');
      front.add(b);
      if (a < b) edges++;
    }
  }
  // For a closed triangle mesh, F = 2E/3. Two through holes give V-E+F = -2.
  assert.equal(front.size - edges / 3, -2);
});
