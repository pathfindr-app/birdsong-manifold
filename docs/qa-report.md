# QA Report — Unified Acoustic Manifold Pass

Date: 2026-07-26

## Summary

Result: PASS for current public iteration.

This pass replaced the earlier multi-panel prototype feel with a single unified 3D acoustic scene inspired by the provided spatiotemporal acoustic manifold references. The site now opens into one high-detail Three.js field with dense measured spectrogram particles, lattice lines, MFCC/PCA trajectory, syllable callouts, playhead beacon, live HUD, and bottom truth-layer spectrogram.

## Evidence

### Automated/local checks

- `npm run generate:data` — regenerated four public xeno-canto recordings and analysis JSON.
- `npm run check:data` — passed.
  - 4 birds present.
  - Audio files present.
  - Spectrograms present.
  - Feature tracks present.
  - 40-MFCC PCA manifolds present.
- `npm run build` — passed.

### Browser/UX checks

Local URL tested: `http://localhost:5173/?v=qa2`

Interactions tested:

- Common Wood Pigeon default load.
- Barn Swallow selector.
- Western Jackdaw selector.
- Eurasian Bullfinch selector.
- Play acoustic field button.
- Live source attribution links visible.

Console result:

- No JavaScript errors.
- Only expected Vite/React development messages locally.

### Visual QA findings

PASS:

- The visualization now reads as one unified high-detail acoustic manifold, not a dashboard.
- Dense particle surface and thin network lines are visible immediately above the fold.
- The MFCC/PCA path is part of the same 3D field.
- Floating event labels match the reference direction: glowing numeric boxes connected to the manifold.
- The bottom mini-spectrogram keeps a scientific truth layer without taking over the composition.
- Controls remain understandable and do not break the visual identity.

Minor non-blocking notes:

- The Three.js bundle is large enough to trigger Vite's chunk-size warning. This is acceptable for this visual iteration; a later performance pass can code-split Three.js.
- Current segmentation is RMS-threshold exploratory segmentation, not WhisperSeg/AVN. The docs state this clearly.
- The second YouTube reference was partially blocked by an ad/premium modal, but the first reference and user-provided description were sufficient for visual direction.

## Release decision

Approved for GitHub Pages deploy after this pass.
