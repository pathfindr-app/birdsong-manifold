# Birdsong Manifold

A high-detail, data-grounded 3D birdsong visualization instrument. It turns real xeno-canto recordings into a unified spatiotemporal acoustic manifold: dense spectrogram particles, neural lattice lines, MFCC/PCA timbre trajectories, syllable callouts, live feature HUD, and synced audio playback.

Live demo: <https://pathfindr-app.github.io/birdsong-manifold/>

## What it does

- Uses real public xeno-canto bird recordings.
- Computes STFT spectrograms and frame-level spectral descriptors.
- Computes **40 MFCCs per frame** and reduces them to a 3D trajectory with PCA.
- Renders a unified Three.js acoustic field, not a separate chart dashboard.
- Keeps visual encodings documented and traceable to measured data.

## Run locally

```bash
npm install
npm run generate:data
npm run dev
```

## Build

```bash
npm run build
```

For GitHub Pages, the workflow sets `GITHUB_PAGES=true`, which makes Vite use `/birdsong-manifold/` as its base path.

## Documentation

- [`docs/visualization-spec.md`](docs/visualization-spec.md) — data pipeline and visual encoding map.
- [`docs/qa-plan.md`](docs/qa-plan.md) — build, UX, visual, and deployment QA checklist.
- [`ATTRIBUTION.md`](ATTRIBUTION.md) — source audio attribution and licenses.

## Audio attribution

Bundled recordings are from xeno-canto under CC BY-NC-SA 4.0 and this implementation is non-commercial. See [`ATTRIBUTION.md`](ATTRIBUTION.md).

## Scientific scope

This is an exploratory acoustic-visual analysis instrument, not a formal species classifier or peer-reviewed annotation authority. The next scientific upgrades are BirdNET classification, WhisperSeg/AVN-style segmentation, upload mode, and long-recording streaming analysis.
