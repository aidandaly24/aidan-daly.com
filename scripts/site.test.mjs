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
  assert.match(html, /portrait-v6\/portrait.webp/);
  assert.doesNotMatch(html + css + js, /three\.module|bookshelf-live|\.glb\b|@import/);
  assert.doesNotMatch(html + css, /-turn\.webp|model\.bin|turn\.js/);
});

test('initial source and portrait fit together in 80 KB before compression', async () => {
  const files = ['index.html', 'style.css', 'app.js', 'favicon.svg', 'assets/portrait-v6/portrait.webp'];
  const sizes = await Promise.all(files.map(async name => (await stat('public/' + name)).size));
  const initial = sizes.reduce((sum, bytes) => sum + bytes, 0);
  assert.ok(initial < 80000);
  const retina = await stat('public/assets/portrait-v6/portrait@2x.webp');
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
  const image = 'https://aidan-daly.com/assets/aidan-daly-studio-v6.jpg';
  for (const name of ['og:image', 'twitter:image']) {
    assert.ok(html.includes(name + '" content="' + image + '"'));
  }
  assert.match(html, /og:image:width" content="1200"/);
  assert.match(html, /og:image:height" content="630"/);
  assert.ok((await stat('public/assets/aidan-daly-studio-v6.jpg')).size > 0);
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
  assert.match(js, /import\('\.\/turn\.js'\)/);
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
  const mesh = gunzipSync(await readFile('public/assets/portrait-v6/model.bin'));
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
