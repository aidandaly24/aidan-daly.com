# Portrait artwork

The [homepage](https://aidan-daly.com/) and [close-up](https://aidan-daly.com/portrait/) share a single 3D model. The static site build uses the files checked into `public/assets/portrait-v9/`. No artwork tools run during deployment.

![Front, three-quarter and side views with and without glasses](../../public/assets/portrait-v9/close-up.jpg)

The [glasses view](https://aidan-daly.com/portrait/#glasses) starts with the frames on. Their outline follows the [Percey Medium in Rye Tortoise](https://www.warbyparker.com/eyeglasses/percey/rye-tortoise?w=medium). The two lens openings move slightly inward to clear the character’s inner eye corners. Material 60 stores frame-local coordinates in its paint channels so the shader can draw the tortoiseshell pattern at every angle.

## Regenerating the artwork

Use Node 20 or later, GNU C++ with OpenMP and a Chromium installation with SwiftShader. Set `CHROMIUM_PATH` if the executable is outside `/usr/bin/chromium`. From the repository root, run

```sh
npm install --no-save --package-lock=false --ignore-scripts three@0.180.0 sharp@0.34.3 meshoptimizer@0.23.0 playwright-core@1.57.0
node scripts/studio/render.mjs
node scripts/studio/share.mjs
npm test
npm run build
```

A full render overwrites the current model, proof, stills and fallback frames. Use `--draft` to work in the ignored `.openai/` directory with a faster occlusion pass, more inspection angles and two full-body images. Add `--mesh-only` to skip image generation. The renderer removes its working directory on exit.

## Editing the figure

- `render.mjs` poses the skinned Aidan GLB and builds the clothing and accessories. The material indices refer to that specific GLB.
- `head.mjs` defines the head in local millimetres. It joins the jaw to the neck, shapes the facial features, fits the eyes to the lids, sweeps locks over the scalp and builds the optional tortoiseshell frames.
- `bake.cpp` calculates ambient occlusion twice, once per look. Transparent lenses cast no solid shadow.
- `compact()` simplifies the mesh by material and preserves the small facial features. A separate index range adds the frames, hinges and then the lenses. The extra occlusion from the frames applies only with glasses on.
- `public/turn.js` handles both cameras, surface shading and lighting. `artwork.mjs` uses Chromium to render the compressed mesh with that same code, then resizes the results with Sharp. `share.mjs` captures the homepage artwork at twice the share card resolution.

After editing, check the front, three-quarter and profile views in both looks. Compare the opening image with the first frame of a turn. Positive angles turn the nose to the right. The homepage uses a 384 × 928 crop starting at (320, 64) in the 1024px square image. Its fallback sheet uses 36 views at 10° intervals. The close-up loads individual fallback views and has a dedicated 35° preset.

## Model format

`model.bin` uses gzip. Three little-endian uint32 values give the vertex count, bare index count and full index count. Sixteen byte planes encode each vertex's position (6 bytes), normal (3), material (1), paint (3), ambient occlusion (1) and two detail bytes. Hair uses the detail channels for tangent direction. Other surfaces use the first channel for the additional frame shadow. Delta-coded uint16 indices follow.

Version the assets and module URLs together when the format changes. The build checks the model, index order, image dimensions and file budgets. The tests also check gaze alignment and the fit of the glasses.
