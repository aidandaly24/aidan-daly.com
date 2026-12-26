import { readFile, stat } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const dir = 'public/assets/portrait-v5/';
for (const look of ['portrait', 'glasses']) {
  for (const [suffix, width, height, limit] of [
    ['.webp', 1024, 1024, 50000],
    ['@2x.webp', 2048, 2048, 105000],
    ['-turn.webp', 2592, 6264, 1050000]
  ]) {
    const file = look + suffix;
    const data = await readFile(dir + file);
    assert.ok(data.length < limit, file + ' exceeds its size budget');
    assert.equal(data.toString('ascii', 8, 16), 'WEBPVP8X');
    assert.equal(data.readUInt32LE(4) + 8, data.length);
    assert.equal(data.readUIntLE(24, 3) + 1, width);
    assert.equal(data.readUIntLE(27, 3) + 1, height);
  }
}
const packed = await readFile(dir + 'model.bin');
assert.ok(packed.length < 620000);
const model = gunzipSync(packed);
const count = model.readUInt32LE(0);
const plain = model.readUInt32LE(4);
const total = model.readUInt32LE(8);
assert.ok(count > 0 && count <= 65535);
assert.ok(plain > 0 && plain < total && plain % 3 === 0 && total % 3 === 0);
assert.equal(model.length, 12 + count * 14 + total * 2);
let vertex = 0;
for (let i = 12 + count * 14; i < model.length; i += 2) {
  vertex = (vertex + model.readUInt16LE(i)) & 65535;
  assert.ok(vertex < count, 'Mesh index outside vertex buffer');
}
for (const file of ['aidan-daly-studio-v5.jpg', 'studio-touch.png', 'portrait-v5/close-up.jpg']) {
  assert.ok((await stat('public/assets/' + file)).size > 0);
}
console.log('Validated the mesh, both portrait sizes, fallback sheets and share images.');
