# aidan-daly.com

The [homepage](https://aidan-daly.com/) is a static, interactive coming-soon poster. Its hand-drawn SVG headline, portrait, monogram, and GitHub link render without JavaScript. No runtime packages, external fonts, tracking, or WebGL are required.

## Development

With Node 20 or newer, run `npm test` and `npm run build`. Serve `dist/` at the domain root. Vercel uses the build and output directory in `vercel.json`. The older bookshelf experiment stays in the repository and is no longer copied over the public homepage during the build.

## Interaction

- Drag or flick the character. Tap the character or the center label for one turn. Tap again to stop.
- With keyboard focus on the portrait, use the arrow keys to rotate, Space or Enter to spin, and Home to face forward.
- The glasses button switches looks. The three swatches change the headline and turntable color. Only this color preference is stored locally.
- With reduced motion, tapping advances 45 degrees and releasing a drag stops immediately. Data saver skips high-resolution upgrades.

## Assets

The initial image is the original 1024px still. Each look has a 72-view WebP sheet that loads on the first turn. Once motion stops at an angle, one matching high-resolution sheet can sharpen the image. The 144-angle renders are from Aidan’s existing model.

The optimized sheets are checked in. To recreate them, make `sharp@0.34.3` available and run `node scripts/pack-spin.mjs`. Normal builds do not need Sharp. The 1200×630 JPEG share card and touch icon are static. Prior share media remains available at the old URLs for cached links.
