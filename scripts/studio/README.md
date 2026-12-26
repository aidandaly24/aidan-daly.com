# Portrait artwork

The homepage uses the checked-in WebP files and compressed model under `public/assets/portrait-v6`. The website and its build do not run this renderer.

![Front and both profile views of the portrait, plus the glasses look](../../public/assets/portrait-v6/close-up.jpg)

The front locks rest on a continuous hair surface that wraps around the ears and tapers into the nape. The face uses a continuous surface for the brow, cheeks, nose, lips and chin. Both irises follow the same gaze and stop at the eyelids. Inspect the enlarged proof as well as the page at normal size after changing the model.

## Rebuilding the figure

This optional step requires Node 20 or later and GNU C++ with OpenMP. On Linux, from the repository root, run

```sh
npm install --no-save --package-lock=false --ignore-scripts three@0.180.0 sharp@0.34.3 meshoptimizer@0.23.0
node scripts/studio/render.mjs
npm test
npm run build
```

This overwrites the v6 artwork. The renderer uses a temporary directory, removed on exit. Regenerate the share card separately when the design changes.

- `render.mjs` reads the skinned Aidan GLB, poses the figure and builds the clothing, accessories, hair, face and curved smile. The material indices refer to this specific GLB.
- `bake.cpp` calculates per-vertex ambient occlusion, then renders a 4× supersampled front view and 36 fallback views per look. The 384×928 base crop starts at (320, 64) on a 1024px square. Positive angles turn the nose to screen right.
- `compact()` simplifies the mesh per material, preserving the small facial features. It reuses the bare face's occlusion for both looks to keep shadows from the frames off the bare face. The glasses are a separate index range.
- `model.bin` is gzip compressed. Three little-endian uint32s give the vertex count, index count without glasses and complete index count. Fourteen byte planes store quantized position, normal, material ID, color and ambient occlusion for each vertex. Delta-coded uint16 indices follow. The reader and matching camera and lights live in `public/turn.js`.
- Update both renderers when changing projection or lighting. Keep asset paths versioned to prevent mismatched cached images.
