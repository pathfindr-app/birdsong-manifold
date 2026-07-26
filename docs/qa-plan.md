# QA Plan

## Required checks before delivery

1. Data generation
   - `npm run generate:data`
   - Confirm `public/data/birds.json` exists and contains four birds.
   - Confirm every bird has spectrogram, feature tracks, MFCC/PCA manifold points, syllables, and audio path.

2. Production build
   - `npm run build`
   - Treat build failure as release-blocking.

3. Local browser QA
   - Load local dev server.
   - Confirm one unified 3D visualization fills the viewport.
   - Confirm dense particles, lattice lines, MFCC PCA path, labels, HUD, and mini spectrogram are visible.
   - Test each bird selector.
   - Test play/pause.
   - Confirm no console errors.

4. Visual QA rubric
   - Fail if it reads as a generic dashboard rather than a unified 3D acoustic scene.
   - Fail if the 3D view is sparse, blank, flat, or low-detail.
   - Fail if labels overlap so badly that the scene looks broken.
   - Fail if metrics are detached from the visual mapping.
   - Fail if mobile/desktop first viewport hides the main visualization.

5. Live deploy QA
   - GitHub Actions Pages workflow must pass.
   - Live HTML, `data/birds.json`, and at least one audio asset must return HTTP 200.
   - Browser console must be clean on the live URL.
   - Live screenshot must visually match the local target.
