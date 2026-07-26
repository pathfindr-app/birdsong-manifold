# QA Report — High-Resolution Animation Pass

Date: 2026-07-26

## Summary

Result: PASS for deploy candidate after user feedback on animation and resolution.

This pass specifically addressed:

- amateur/low-resolution particle rendering
- stationary numeric event boxes
- jumpy playhead beacon / torus movement
- lack of continuous animation as the main focus

## Animation changes verified locally

- WebGL renderer now uses high-DPI rendering up to 3x device pixel ratio.
- Spectrogram particles now use a custom shader with per-particle size, circular soft points, and time-driven shimmer.
- The acoustic field now deforms continuously every animation frame from its measured base positions.
- The MFCC/PCA beacon now interpolates smoothly along the path instead of snapping frame-to-frame.
- The torus rings rotate continuously around the beacon.
- Numeric syllable labels now bob/drift every frame and remain tethered to measured event anchors.
- HUD metrics now interpolate between frames, avoiding low-rate `timeupdate` stepping.
- The mini-spectrogram canvas now renders at high-DPI up to 3x.

## Commands run

```bash
npm run check:data
npm run build
```

Result:

- Data check passed: 4 birds, audio present, spectrograms, feature tracks, and MFCC/PCA manifolds present.
- Production build passed.

## Browser QA

Local URL tested:

```text
http://localhost:5173/?v=animation-final
```

Visual checks:

- Main 3D particle field visible.
- Network/lattice visible.
- Moving numeric label sprites visible in the scene.
- Overexposed white-blob issue reduced by switching the core particle field away from additive blending and lowering shader alpha/point size.
- Playhead/time/HUD values update during playback.

Notes:

- Local Vite dev console can show development-only HMR/React messages; final deployment must be checked separately after GitHub Pages deploy.
- The bundle still triggers a Vite chunk-size warning because Three.js is included in the main bundle. This is non-blocking for visual QA but a future performance/code-splitting pass would help.
