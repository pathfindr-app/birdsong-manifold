# Birdsong Manifold Visualization Specification

## Product target

Birdsong Manifold is designed as one unified, high-detail 3D acoustic visualization rather than a dashboard of separate widgets. The reference direction is Lucio Arese / TouchDesigner-style spatiotemporal acoustic manifolds: black void, luminous particles, thin network lines, floating numeric callouts, and a small amount of scientific HUD context.

## Data pipeline

For every bundled recording, `scripts/generate_data.py` performs reproducible offline analysis:

1. Downloads the public xeno-canto recording.
2. Converts the first 18 seconds to mono 24 kHz OGG/WAV with ffmpeg.
3. Computes a Short-Time Fourier Transform using a 1024-sample Hann window and 256-sample hop.
4. Builds a log-frequency spectrogram grid for rendering the dense acoustic particle surface.
5. Computes frame-level descriptors:
   - RMS energy
   - spectral centroid
   - spectral bandwidth
   - spectral rolloff
   - spectral flatness
   - zero-crossing rate
   - peak frequency
6. Computes 40 MFCCs per frame from a 64-band Mel filterbank.
7. Runs PCA over the 40-MFCC frame vectors and projects the recording into three principal acoustic dimensions.
8. Produces RMS-threshold syllable/event proposals with start/end, duration, energy, peak Hz, centroid Hz, and flatness.

## Visual encoding

| Visual layer | Data meaning |
| --- | --- |
| Dense colored particle field | STFT spectrogram cells; opacity/color/position are driven by dB power and frequency bin; particles shimmer and deform from measured base positions |
| Vertical contour/ridge | Amplitude-displaced log-frequency surface |
| Thin neural lattice | Connections between adjacent high-energy spectrogram bins |
| Pink/orange path | PCA trajectory of 40-MFCC vectors over time |
| Active beacon | Current audio playhead position along the PCA trajectory |
| Floating numeric callouts | Syllable/event proposals; label text shows flatness, peak Hz, and duration |
| Feature HUD | Current playhead frame values for energy, centroid, rolloff, flatness, bandwidth, and ZCR |
| Bottom mini-spectrogram | Compact truth layer showing time/frequency power and playhead |

## Design rules

- One unified visual scene first; panels only explain the scene.
- No decorative particles detached from data. Background stars are decorative; all bright acoustic structure is generated from real analysis arrays.
- No fake confidence scores or invented biology claims.
- Keep the aesthetic black, deep-space, magenta/orange/violet, with thin technical linework and glowing numeric glyphs.
- Preserve source attribution and license visibility.

## Current limitations

This is an exploratory acoustic-visual instrument. It is not yet a formal classifier, Raven replacement, or peer-reviewed annotation authority. The next scientific upgrades are:

- BirdNET species confidence layer
- WhisperSeg/AVN-style segmentation
- upload mode
- longer recordings with tiled/streamed analysis
- comparison mode across species/regions
