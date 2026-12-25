// Optional asset preparation, using sharp 0.34.3. No production dependencies.
import sharp from 'sharp';
for (const name of ['no-glasses', 'glasses-hd']) {
  const path = 'public/assets/portrait-v2/' + name;
  // Preserve the entire 72-view sheet and its alpha channel.
  await sharp(path + '/base.webp')
    .webp({ quality: 56, alphaQuality: 50, effort: 5 })
    .toFile(path + '/spin.webp');
}
