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
  assert.match(html, /portrait-v3\/no-glasses\/poster.webp/);
  assert.doesNotMatch(html + css + js, /three\.module|bookshelf-live|\.glb\b|@import/);
  assert.doesNotMatch(html + css, /spin\.webp|hd-\d\d\.webp/);
});

test('initial source and portrait fit together in 80 KB before compression', async () => {
  const files = ['index.html', 'style.css', 'app.js', 'favicon.svg', 'assets/portrait-v3/no-glasses/poster.webp'];
  const sizes = await Promise.all(files.map(async name => (await stat('public/' + name)).size));
  assert.ok(sizes.reduce((sum, bytes) => sum + bytes, 0) < 80000);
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
  const image = 'https://aidan-daly.com/assets/aidan-daly-studio-v3.jpg';
  for (const name of ['og:image', 'twitter:image']) {
    assert.ok(html.includes(name + '" content="' + image + '"'));
  }
  assert.match(html, /og:image:width" content="1200"/);
  assert.match(html, /og:image:height" content="630"/);
  assert.ok((await stat('public/assets/aidan-daly-studio-v3.jpg')).size > 0);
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
