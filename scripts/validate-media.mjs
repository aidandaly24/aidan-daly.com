import { readFile, stat } from 'node:fs/promises';
import assert from 'node:assert/strict';

for (const look of ['no-glasses', 'glasses-hd']) {
  const dir = 'public/assets/portrait-v3/' + look + '/';
  const manifest = JSON.parse(await readFile(dir + 'manifest.json', 'utf8'));
  assert.equal(manifest.type, 'rendered-turntable');
  assert.deepEqual(manifest.crop, [0.3125, 0.0625, 0.375, 0.90625]);
  assert.equal(manifest.frames, 144);
  assert.equal(manifest.hd.pages.length, 12);
  for (const [index, page] of manifest.hd.pages.entries()) {
    assert.equal(page.url, 'hd-' + String(index).padStart(2, '0') + '.webp');
    assert.deepEqual([page.start, page.frames, page.tileWidth, page.tileHeight, page.columns],
      [index * 12, 12, 384, 928, 4]);
    assert.equal((await stat(dir + page.url)).size, page.bytes);
  }
  for (const [file, width, height, limit] of [
    ['poster.webp', 1024, 1024, 55000],
    ['spin.webp', 2304, 2784, 510000]
  ]) {
    const data = await readFile(dir + file);
    assert.ok(data.length < limit, file + ' exceeds the size budget');
    assert.equal(data.toString('ascii', 8, 16), 'WEBPVP8X');
    assert.equal(data.readUInt32LE(4) + 8, data.length);
    assert.equal(data.readUIntLE(24, 3) + 1, width);
    assert.equal(data.readUIntLE(27, 3) + 1, height);
  }
}
for (const file of ['aidan-daly-studio-v3.jpg', 'studio-touch.png']) {
  assert.ok((await stat('public/assets/' + file)).size > 0);
}
console.log('Validated portrait and preview assets.');
