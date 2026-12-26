import { cp, mkdir, rm } from 'node:fs/promises';
await import('./validate-media.mjs');

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'style.css', 'app.js', 'turn.js', 'favicon.svg']) {
  await cp('public/' + file, 'dist/' + file);
}
await cp('public/assets', 'dist/assets', { recursive: true });
await cp('public/portrait', 'dist/portrait', { recursive: true });
console.log('Built static site in dist/');
