// Capture the exact compressed mesh in the website's shader. No site server
// or network access is needed. Playwright fulfills the three inputs in memory.
import fs from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

export async function renderArtwork({ root, prefix, model, draft }) {
  const executablePath = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
  const browser = await chromium.launch({
    executablePath,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const save = (name, buffer) => {
    console.log(name, buffer.length);
    fs.writeFileSync(join(prefix, name), buffer);
  };
  try {
    const page = await browser.newPage();
    await page.route('**/*', (route) => {
      const name = new URL(route.request().url()).pathname;
      if (name === '/turn.js')
        return route.fulfill({ path: join(root, 'public/turn.js'), contentType: 'text/javascript' });
      if (name === '/model.bin')
        return route.fulfill({ body: model, contentType: 'application/octet-stream' });
      if (name === '/')
        return route.fulfill({ body: '<!doctype html><body></body>', contentType: 'text/html' });
      return route.abort();
    });
    await page.goto('https://studio.invalid/');
    await page.evaluate(async () => {
      const { renderer } = await import('/turn.js');
      for (const key of ['head', 'body']) {
        const canvas = document.createElement('canvas');
        const draw = await renderer(canvas, '/model.bin', { closeUp: key === 'head', maxScale: 128 });
        window[key] = (angle, glasses, pixels) => {
          draw((angle * Math.PI) / 180, glasses, pixels);
          return canvas.toDataURL('image/png').split(',')[1];
        };
      }
    });
    async function capture(key, angle, glasses, pixels) {
      const bytes = await page.evaluate((args) => window[args.key](args.angle, args.glasses, args.pixels), {
        key,
        angle,
        glasses,
        pixels,
      });
      return sharp(Buffer.from(bytes, 'base64'));
    }
    const tile = draft ? 460 : 680;
    const views = draft ? [0, 35, 90, -45, -90, 155] : [0, 35, 90];
    const width = tile * 3,
      height = (tile * 2 * views.length) / 3;
    const images = [];
    for (const glasses of [false, true]) {
      for (const degree of views) {
        const view = await capture('head', degree, glasses, tile * 2);
        const input = await view.resize(tile).png().toBuffer();
        images.push({ input, left: tile * (images.length % 3), top: tile * Math.floor(images.length / 3) });
      }
    }
    save(
      'close-up.jpg',
      await sharp({ create: { width, height, channels: 3, background: '#f8f7f2' } })
        .composite(images)
        .jpeg({ quality: 96, chromaSubsampling: '4:4:4' })
        .toBuffer(),
    );
    if (draft) {
      for (const glasses of [false, true]) {
        const figure = await capture('body', 0, glasses, 2048);
        save(
          (glasses ? 'glasses' : 'portrait') + '.png',
          await figure.resize(360).flatten({ background: '#f8f7f2' }).png().toBuffer(),
        );
      }
      return;
    }
    // Only the close-up requests these individual views, on demand.
    const presets = new Set([0, 35, 90, 180]);
    const angles = new Set([...presets, ...Array.from({ length: 36 }, (_, i) => i * 10)]);
    fs.mkdirSync(join(prefix, 'frames'), { recursive: true });
    for (const angle of angles)
      for (const glasses of [false, true]) {
        const frame = await capture('head', angle, glasses, presets.has(angle) ? 1600 : 1000);
        const name = 'frames/' + (glasses ? 'glasses-' : 'face-') + angle + '.webp';
        save(name, await frame.resize(800).webp({ quality: 92, alphaQuality: 96 }).toBuffer());
      }
    for (const look of ['portrait', 'glasses']) {
      const glasses = look === 'glasses';
      const still = await capture('body', 0, glasses, 4096);
      for (const size of [1, 2]) {
        const portrait = await still
          .clone()
          .resize(384 * size, 928 * size)
          .extend({
            left: 320 * size,
            right: 320 * size,
            top: 64 * size,
            bottom: 32 * size,
            background: '#00000000',
          })
          .webp({ quality: 89, alphaQuality: 91, effort: 5 })
          .toBuffer();
        save(look + (size === 2 ? '@2x' : '') + '.webp', portrait);
      }
      const frames = [];
      for (let i = 0; i < 36; i++) {
        const view = await capture('body', i * 10, glasses, 2048);
        const input = await view.resize(432, 1044).png().toBuffer();
        frames.push({ input, left: 432 * (i % 6), top: 1044 * Math.floor(i / 6) });
      }
      const sheet = await sharp({
        create: { width: 2592, height: 6264, channels: 4, background: '#00000000' },
      })
        .composite(frames)
        .webp({ quality: glasses ? 78 : 80, alphaQuality: 75, effort: 4 })
        .toBuffer();
      save(look + '-turn.webp', sheet);
    }
  } finally {
    await browser.close();
  }
}
