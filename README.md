# aidan-daly.com

The [homepage](https://aidan-daly.com/) is a static, interactive coming-soon poster. Its hand-drawn SVG headline, portrait, monogram, and GitHub link render without JavaScript. No runtime packages, external fonts, tracking, or WebGL are required.

## Development

With Node 20 or newer, run `npm test` and `npm run build`. Serve `dist/` at the domain root. Vercel uses the build and output directory in `vercel.json`. The older bookshelf experiment stays in the repository and is no longer copied over the public homepage during the build.

## Interaction

- Drag or flick to turn. Tap the figure or center label to spin, and tap again to stop.
- With keyboard focus on the portrait, use the arrow keys to rotate, Space or Enter to spin, and Home to face forward.
- The glasses button switches looks. The three swatches change the headline and clock accent. Only this color preference is stored locally.
- The [portrait viewer](https://aidan-daly.com/portrait/) opens a larger view with front, three-quarter, side and back presets. Both pages start without glasses.
- Touch or move the pointer over the lettering for a halftone effect. Turning the figure or changing colors also sends a wave across the headline.
- With reduced motion, tapping advances 45 degrees, a released drag stops immediately and the headline stays still. Data saver skips pointer hover preloading.

## Assets

The browser selects a 1024 or 2048 pixel opening portrait. The first turn or mouse hover over the figure loads a small WebGL module and the compressed geometry with baked occlusion. The GPU draws only when the pose, angle or viewport changes. A 36-view WebP sheet supports browsers without WebGL 2 or gzip streams. Frames are never blended together.

See [portrait source](scripts/studio/README.md) for regeneration steps. The 1200×630 share card and touch icon are static. Earlier media paths remain available for cached links.
