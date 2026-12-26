# Portrait artwork

The homepage uses the checked-in WebP files under `public/assets/portrait-v3`. The website and its build do not run this renderer.

## Rebuilding the figure

This optional step requires Node 20 or later and GNU C++ with OpenMP. On Linux, from the repository root, run

```sh
npm install --no-save --package-lock=false --ignore-scripts three@0.180.0 sharp@0.34.3
node scripts/studio/render.mjs
npm test
npm run build
```

This overwrites both v3 portrait sets. The renderer writes intermediate files to a fresh temporary directory. Allow about 1 GB of temporary storage. Regenerate the share card separately when the pose or outfit changes.

- `render.mjs` reads the existing skinned Aidan model, adjusts the proportions and pose, and builds the jacket, monogram, shoes, watch and glasses. The mesh material indices refer to the specific GLB in this repository.
- `bake.cpp` renders 144 camera directions per look with ambient occlusion, studio lighting and 2× supersampling. The frame buffer has a transparent background. Positive frame indices turn the nose toward screen right.
- Frame zero is centered in a 1024×1024 poster. The spin sheet holds every other view at half resolution. Pausing on a different angle requests one 12-frame HD sheet. All three sizes share the same framing.
- Keep the asset path versioned when changing the character so cached posters and turns stay in sync.
