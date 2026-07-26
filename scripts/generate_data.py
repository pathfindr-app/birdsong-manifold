#!/usr/bin/env python3
"""Generate real birdsong analysis data from public xeno-canto recordings.

The app intentionally ships precomputed, inspectable acoustic features so the UI
is beautiful without inventing scientific-looking numbers. Audio is credited in
README and in the app. Recordings selected here are CC BY-NC-SA 4.0 on xeno-canto.
"""
from __future__ import annotations

import json
import math
import os
import struct
import subprocess
import urllib.request
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PUBLIC = ROOT / "public"
AUDIO_DIR = PUBLIC / "audio"
DATA_DIR = PUBLIC / "data"

SAMPLES = [
    {
        "id": "1158368",
        "commonName": "Common Wood Pigeon",
        "scientificName": "Columba palumbus",
        "type": "song",
        "recordist": "Colm Philpott",
        "location": "Cork, Ireland",
        "license": "CC BY-NC-SA 4.0",
        "sourceUrl": "https://xeno-canto.org/1158368",
        "downloadUrl": "https://xeno-canto.org/1158368/download",
        "palette": ["#ffbd6f", "#ff6d4a", "#7726ff"],
        "persona": "warm baritone pulses",
    },
    {
        "id": "1158361",
        "commonName": "Barn Swallow",
        "scientificName": "Hirundo rustica",
        "type": "flight calls / uncertain",
        "recordist": "Colm Philpott",
        "location": "Cork, Ireland",
        "license": "CC BY-NC-SA 4.0",
        "sourceUrl": "https://xeno-canto.org/1158361",
        "downloadUrl": "https://xeno-canto.org/1158361/download",
        "palette": ["#64f4ff", "#7cffb2", "#2f6bff"],
        "persona": "thin aerial chirps",
    },
    {
        "id": "1158363",
        "commonName": "Western Jackdaw",
        "scientificName": "Coloeus monedula",
        "type": "call / uncertain",
        "recordist": "Colm Philpott",
        "location": "Cork, Ireland",
        "license": "CC BY-NC-SA 4.0",
        "sourceUrl": "https://xeno-canto.org/1158363",
        "downloadUrl": "https://xeno-canto.org/1158363/download",
        "palette": ["#b9b7ff", "#f364ff", "#12d5ff"],
        "persona": "short corvid burst",
    },
    {
        "id": "633543",
        "commonName": "Eurasian Bullfinch",
        "scientificName": "Pyrrhula pyrrhula",
        "type": "call",
        "recordist": "Stanislas Wroza",
        "location": "Jura, France",
        "license": "CC BY-NC-SA 4.0",
        "sourceUrl": "https://xeno-canto.org/633543",
        "downloadUrl": "https://xeno-canto.org/633543/download",
        "palette": ["#ff5c7a", "#ffd166", "#3ee6a8"],
        "persona": "soft high whistles",
    },
]


def run(cmd: list[str]) -> None:
    print("+", " ".join(cmd))
    subprocess.run(cmd, check=True)


def download(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 10_000:
        return
    print(f"Downloading {url} -> {dest}")
    req = urllib.request.Request(url, headers={"User-Agent": "BirdsongManifoldPrototype/0.1"})
    with urllib.request.urlopen(req, timeout=60) as r:
        dest.write_bytes(r.read())


def read_wav_mono(path: Path) -> tuple[int, np.ndarray]:
    with wave.open(str(path), "rb") as w:
        sr = w.getframerate()
        channels = w.getnchannels()
        sample_width = w.getsampwidth()
        frames = w.readframes(w.getnframes())
    if sample_width != 2:
        raise ValueError(f"Expected 16-bit wav, got {sample_width * 8} bit")
    data = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)
    return sr, data


def stft(y: np.ndarray, n_fft=1024, hop=256) -> np.ndarray:
    if len(y) < n_fft:
        y = np.pad(y, (0, n_fft - len(y)))
    win = np.hanning(n_fft).astype(np.float32)
    frames = []
    for start in range(0, len(y) - n_fft + 1, hop):
        spec = np.fft.rfft(y[start:start+n_fft] * win)
        frames.append(np.abs(spec))
    return np.array(frames).T + 1e-9


def resample_freq_bins(db: np.ndarray, freqs: np.ndarray, max_hz=12000, bins=96) -> tuple[np.ndarray, np.ndarray]:
    target = np.geomspace(180, max_hz, bins)
    out = np.empty((bins, db.shape[1]), dtype=np.float32)
    for i in range(db.shape[1]):
        out[:, i] = np.interp(target, freqs, db[:, i])
    return out, target


def downsample_time(arr: np.ndarray, max_cols=260) -> np.ndarray:
    cols = arr.shape[1]
    if cols <= max_cols:
        return arr
    edges = np.linspace(0, cols, max_cols + 1).astype(int)
    return np.stack([arr[:, edges[i]:edges[i+1]].max(axis=1) for i in range(max_cols)], axis=1)


def smooth(x: np.ndarray, k=5) -> np.ndarray:
    if len(x) < k:
        return x
    kernel = np.ones(k) / k
    return np.convolve(x, kernel, mode="same")


def hz_to_mel(hz):
    return 2595.0 * np.log10(1.0 + hz / 700.0)


def mel_to_hz(mel):
    return 700.0 * (10 ** (mel / 2595.0) - 1.0)


def mel_filterbank(sr, n_fft, n_mels=64, fmin=180, fmax=12000):
    fmax = min(fmax, sr / 2)
    mel_points = np.linspace(hz_to_mel(fmin), hz_to_mel(fmax), n_mels + 2)
    hz_points = mel_to_hz(mel_points)
    bins = np.floor((n_fft + 1) * hz_points / sr).astype(int)
    fb = np.zeros((n_mels, n_fft // 2 + 1), dtype=np.float32)
    for m in range(1, n_mels + 1):
        left, center, right = bins[m - 1], bins[m], bins[m + 1]
        if center > left:
            fb[m - 1, left:center] = (np.arange(left, center) - left) / (center - left)
        if right > center:
            fb[m - 1, center:right] = (right - np.arange(center, right)) / (right - center)
    return fb


def dct_type_ii_matrix(n_coeffs, n_filters):
    n = np.arange(n_filters)
    k = np.arange(n_coeffs)[:, None]
    return np.cos(np.pi / n_filters * (n + 0.5) * k).astype(np.float32)


def mfcc_pca_manifold(power, freqs, sr, n_fft, times, rms_norm, peak_freq, flatness):
    fb = mel_filterbank(sr, n_fft, n_mels=64, fmin=180, fmax=12000)
    mel_power = fb @ power
    log_mel = np.log(mel_power + 1e-10)
    dct = dct_type_ii_matrix(40, log_mel.shape[0])
    mfcc = dct @ log_mel
    features = mfcc.T
    features = (features - features.mean(axis=0, keepdims=True)) / (features.std(axis=0, keepdims=True) + 1e-8)
    # Principal dimensions from actual MFCC coefficient trajectories.
    _, _, vt = np.linalg.svd(features, full_matrices=False)
    coords = features @ vt[:3].T
    coords = coords / (np.percentile(np.abs(coords), 96, axis=0, keepdims=True) + 1e-8)
    coords = np.clip(coords, -1.6, 1.6)
    points = []
    sample_idx = np.linspace(0, len(times) - 1, min(260, len(times))).astype(int)
    for j in sample_idx:
        points.append({
            "t": round(float(times[j]), 3),
            "x": round(float(coords[j, 0] * 1.7), 4),
            "y": round(float(coords[j, 1] * 1.35), 4),
            "z": round(float(coords[j, 2] * 1.55), 4),
            "energy": round(float(rms_norm[j]), 4),
            "flatness": round(float(flatness[j]), 4),
            "frequency": int(peak_freq[j]),
        })
    explained = (np.var(coords, axis=0) / (np.var(coords, axis=0).sum() + 1e-9)).tolist()
    return points, mfcc[:, sample_idx], [round(float(x), 4) for x in explained]


def detect_syllables(times, rms, peak_freq, flatness, centroid):
    r = smooth(rms, 7)
    if r.max() <= 0:
        return []
    threshold = max(float(np.quantile(r, 0.72)), float(r.max() * 0.22))
    active = r > threshold
    syllables = []
    start = None
    for i, on in enumerate(active):
        if on and start is None:
            start = i
        if (not on or i == len(active)-1) and start is not None:
            end = i if not on else i + 1
            if end - start >= 2:
                sl = slice(start, end)
                syllables.append({
                    "start": round(float(times[start]), 3),
                    "end": round(float(times[min(end, len(times)-1)]), 3),
                    "duration": round(float(times[min(end, len(times)-1)] - times[start]), 3),
                    "energy": round(float(np.mean(rms[sl])), 4),
                    "peakHz": int(np.median(peak_freq[sl])),
                    "centroidHz": int(np.median(centroid[sl])),
                    "flatness": round(float(np.median(flatness[sl])), 4),
                })
            start = None
    return syllables[:32]


def analyze(meta: dict) -> dict:
    raw_mp3 = RAW / f"xc{meta['id']}.mp3"
    wav = RAW / f"xc{meta['id']}.wav"
    ogg = AUDIO_DIR / f"xc{meta['id']}.ogg"
    download(meta["downloadUrl"], raw_mp3)
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(raw_mp3), "-t", "18", "-ac", "1", "-ar", "24000", str(wav)])
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(raw_mp3), "-t", "18", "-ac", "1", "-ar", "24000", "-c:a", "libvorbis", "-q:a", "4", str(ogg)])
    sr, y = read_wav_mono(wav)
    # Trim leading/trailing extreme silence lightly but preserve timing feel.
    y = y[: int(sr * 18)]
    n_fft = 1024
    hop = 256
    mag = stft(y, n_fft, hop)
    freqs = np.fft.rfftfreq(n_fft, d=1/sr)
    times = np.arange(mag.shape[1]) * hop / sr
    power = mag ** 2
    # Ignore DC/very-low mechanical rumble for peak-frequency and summary metrics.
    analysis_power = power.copy()
    analysis_power[freqs < 180, :] = 0
    db = 20 * np.log10(mag / np.max(mag))
    db = np.clip(db, -82, 0)
    spec, freq_grid = resample_freq_bins(db, freqs, bins=96)
    spec_small = downsample_time(spec, 260)
    # Normalize spectrogram to 0..1 for compact JSON.
    spec_norm = ((spec_small + 82) / 82).clip(0, 1)

    sum_power = analysis_power.sum(axis=0) + 1e-12
    centroid = (analysis_power * freqs[:, None]).sum(axis=0) / sum_power
    bandwidth = np.sqrt((analysis_power * (freqs[:, None] - centroid[None, :]) ** 2).sum(axis=0) / sum_power)
    cumulative = np.cumsum(analysis_power, axis=0)
    roll_idx = (cumulative >= (0.85 * sum_power)[None, :]).argmax(axis=0)
    rolloff = freqs[roll_idx]
    peak_freq = freqs[np.argmax(analysis_power, axis=0)]
    rms = np.sqrt(np.mean(np.array([y[i:i+n_fft]**2 for i in range(0, max(1, len(y)-n_fft+1), hop)]), axis=1))
    rms = rms[: mag.shape[1]]
    # Spectral flatness: geometric / arithmetic mean on positive power.
    flatness = np.exp(np.mean(np.log(power + 1e-12), axis=0)) / (np.mean(power + 1e-12, axis=0) + 1e-12)
    zcr = []
    for start in range(0, len(y) - n_fft + 1, hop):
        frame = y[start:start+n_fft]
        zcr.append(float(np.mean(np.abs(np.diff(np.signbit(frame))))))
    zcr = np.array(zcr[:mag.shape[1]])

    # Downsample frame feature tracks to match time columns for animation.
    idx = np.linspace(0, len(times)-1, spec_norm.shape[1]).astype(int)
    def pack(v, scale=None):
        vals = v[idx]
        if scale == "hz":
            return [int(x) for x in vals]
        return [round(float(x), 4) for x in vals]

    rms_norm = rms / (rms.max() + 1e-9)
    manifold, mfcc40, pca_explained = mfcc_pca_manifold(analysis_power, freqs, sr, n_fft, times, rms_norm, peak_freq, flatness)

    syllables = detect_syllables(times, rms_norm, peak_freq, flatness, centroid)
    top_band = np.mean(spec_norm[-16:, :])
    low_band = np.mean(spec_norm[:22, :])
    stats = {
        "duration": round(float(len(y) / sr), 2),
        "sampleRate": sr,
        "frames": int(mag.shape[1]),
        "syllableCount": len(syllables),
        "frequencyRange": [int(np.percentile(peak_freq, 5)), int(np.percentile(peak_freq, 95))],
        "medianCentroid": int(np.median(centroid)),
        "medianFlatness": round(float(np.median(flatness)), 4),
        "brightness": round(float(top_band / (low_band + 1e-6)), 3),
        "dynamicRangeDb": 82,
        "mfccCount": 40,
        "pcaExplained": pca_explained,
    }
    return {
        **meta,
        "audio": f"audio/xc{meta['id']}.ogg",
        "analysis": {
            "stats": stats,
            "freqs": [int(f) for f in freq_grid],
            "times": [round(float(t), 3) for t in np.linspace(0, times[-1] if len(times) else 0, spec_norm.shape[1])],
            "spectrogram": [[round(float(v), 3) for v in row] for row in spec_norm.tolist()],
            "features": {
                "rms": pack(rms_norm),
                "centroidHz": pack(centroid, "hz"),
                "bandwidthHz": pack(bandwidth, "hz"),
                "rolloffHz": pack(rolloff, "hz"),
                "peakHz": pack(peak_freq, "hz"),
                "flatness": pack(flatness),
                "zcr": pack(zcr),
            },
            "syllables": syllables,
            "manifold": manifold,
        },
    }


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    birds = [analyze(s) for s in SAMPLES]
    payload = {
        "generatedBy": "scripts/generate_data.py",
        "method": "Numpy STFT, 1024-sample Hann window, 256-sample hop, log-frequency interpolation, 40 MFCCs per frame, PCA to three principal acoustic dimensions, RMS-threshold syllable proposals, spectral centroid/bandwidth/rolloff/flatness/ZCR feature tracks.",
        "caveat": "This implementation is an exploratory acoustic-visual analysis instrument, not a formal species classifier or peer-reviewed annotation authority.",
        "birds": birds,
    }
    (DATA_DIR / "birds.json").write_text(json.dumps(payload, separators=(",", ":")))
    (ROOT / "ATTRIBUTION.md").write_text("# Audio attribution\n\nAll bundled recordings are from xeno-canto and are licensed CC BY-NC-SA 4.0. This prototype is non-commercial.\n\n" + "\n".join(
        f"- {b['commonName']} (*{b['scientificName']}*) — {b['recordist']}, {b['sourceUrl']} ({b['license']})" for b in SAMPLES
    ) + "\n")
    print(f"Wrote {DATA_DIR / 'birds.json'} and {len(birds)} audio clips")

if __name__ == "__main__":
    main()
