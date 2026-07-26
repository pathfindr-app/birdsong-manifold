import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { Activity, AudioLines, Bird, Database, Gauge, GitBranch, Layers3, Pause, Play, RadioTower, Sparkles, Waves } from 'lucide-react';
import './styles.css';

const BASE = import.meta.env.BASE_URL;
const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const fmtHz = (hz) => (hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)} kHz` : `${Math.round(hz)} Hz`);

function useBirdData() {
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => {
    fetch(`${BASE}data/birds.json`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }).then((data) => setState({ data, error: null })).catch((error) => setState({ data: null, error: error.message }));
  }, []);
  return state;
}

function spriteTexture(text, color = '#ff77c9', sub = '') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  ctx.shadowColor = color; ctx.shadowBlur = 18;
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  ctx.strokeRect(42, 44, 70, 52);
  ctx.beginPath(); ctx.moveTo(46, 90); ctx.lineTo(105, 52); ctx.stroke();
  ctx.shadowBlur = 12;
  ctx.fillStyle = color;
  ctx.font = '700 30px Inter, sans-serif';
  ctx.fillText(text, 28, 35);
  if (sub) { ctx.font = '600 13px Inter, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText(sub, 118, 75); }
  return new THREE.CanvasTexture(c);
}

function disposeNode(node) {
  node.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      materials.forEach((m) => { if (m.map) m.map.dispose(); m.dispose?.(); });
    }
  });
}

function AcousticUniverse({ bird, playhead, playing }) {
  const mountRef = useRef(null);
  const sceneRef = useRef({});

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !bird) return undefined;
    mount.innerHTML = '';
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x01030a, 0.055);
    const camera = new THREE.PerspectiveCamera(50, mount.clientWidth / mount.clientHeight, 0.1, 80);
    camera.position.set(0, 2.1, 8.2);
    camera.lookAt(0, 0, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const root = new THREE.Group();
    scene.add(root);
    const stats = bird.analysis.stats;
    const { spectrogram, freqs, times, features, syllables, manifold } = bird.analysis;
    const colors = bird.palette.map((p) => new THREE.Color(p));

    // High-detail acoustic surface: every spectrogram cell becomes a measurable point.
    const surfacePositions = [];
    const surfaceColors = [];
    const surfaceSizes = [];
    const rows = spectrogram.length;
    const cols = spectrogram[0].length;
    for (let x = 0; x < cols; x += 1) {
      for (let y = 4; y < rows; y += 1) {
        const amp = spectrogram[y][x];
        if (amp < 0.12 && (x + y) % 5 !== 0) continue;
        const tx = (x / (cols - 1) - 0.5) * 7.3;
        const fy = (y / (rows - 1) - 0.5) * 4.25;
        const ridge = Math.pow(amp, 1.7) * 2.5;
        const curl = Math.sin(x * 0.08 + y * 0.12) * 0.28 + Math.cos(x * 0.033) * 0.18;
        surfacePositions.push(tx + curl, fy + ridge * 0.42, ridge - 1.25 + Math.sin(y * 0.11) * 0.35);
        const color = colors[0].clone().lerp(colors[1], amp).lerp(colors[2], y / rows * 0.55);
        surfaceColors.push(color.r, color.g, color.b);
        surfaceSizes.push(0.025 + amp * 0.09);
      }
    }
    const surfaceGeometry = new THREE.BufferGeometry();
    surfaceGeometry.setAttribute('position', new THREE.Float32BufferAttribute(surfacePositions, 3));
    surfaceGeometry.setAttribute('color', new THREE.Float32BufferAttribute(surfaceColors, 3));
    surfaceGeometry.setAttribute('size', new THREE.Float32BufferAttribute(surfaceSizes, 1));
    const surfaceMaterial = new THREE.PointsMaterial({ size: 0.055, vertexColors: true, transparent: true, opacity: 0.94, blending: THREE.AdditiveBlending, depthWrite: false });
    const surface = new THREE.Points(surfaceGeometry, surfaceMaterial);
    root.add(surface);

    // Wireframe mesh across stronger acoustic bins, giving the reference-image neural lattice.
    const linePositions = [];
    const strideX = Math.max(3, Math.floor(cols / 70));
    const strideY = 6;
    const vertexAt = (x, y) => {
      const amp = spectrogram[y][x];
      const tx = (x / (cols - 1) - 0.5) * 7.3;
      const fy = (y / (rows - 1) - 0.5) * 4.25;
      const ridge = Math.pow(amp, 1.7) * 2.5;
      return [tx + Math.sin(x * 0.08 + y * 0.12) * 0.28, fy + ridge * 0.42, ridge - 1.25 + Math.sin(y * 0.11) * 0.35];
    };
    for (let x = 0; x < cols - strideX; x += strideX) {
      for (let y = 8; y < rows - strideY; y += strideY) {
        const a = spectrogram[y][x];
        const b = spectrogram[y][x + strideX];
        const c = spectrogram[y + strideY][x];
        if (a + b > 0.82) linePositions.push(...vertexAt(x, y), ...vertexAt(x + strideX, y));
        if (a + c > 0.9) linePositions.push(...vertexAt(x, y), ...vertexAt(x, y + strideY));
      }
    }
    const lineGeom = new THREE.BufferGeometry();
    lineGeom.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
    const lattice = new THREE.LineSegments(lineGeom, new THREE.LineBasicMaterial({ color: bird.palette[1], transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending }));
    root.add(lattice);

    // Feature trajectory ribbon: exact frame-level feature path.
    const pathPts = manifold.map((p) => new THREE.Vector3(p.x * 1.4, p.y * 1.4, p.z * 1.4));
    const pathGeom = new THREE.BufferGeometry().setFromPoints(pathPts);
    const path = new THREE.Line(pathGeom, new THREE.LineBasicMaterial({ color: bird.palette[0], transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending }));
    root.add(path);

    // Long-range guide lines for the technical network feeling.
    const guidePositions = [];
    for (let i = 0; i < 38; i += 1) {
      const a = pathPts[Math.floor((i / 38) * (pathPts.length - 1))];
      const angle = i * 2.399;
      guidePositions.push(a.x, a.y, a.z, Math.cos(angle) * 6.4, Math.sin(angle * 0.7) * 3.8, Math.sin(angle) * 4.8);
    }
    const guides = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(guidePositions, 3)), new THREE.LineBasicMaterial({ color: 0x7487b8, transparent: true, opacity: 0.12 }));
    root.add(guides);

    // Syllable callout boxes with real labels.
    const labelGroup = new THREE.Group();
    syllables.slice(0, 18).forEach((s, i) => {
      const x = (s.start / stats.duration - 0.5) * 7.3;
      const y = ((s.peakHz - 180) / 12000 - 0.5) * 4.25 + 0.4;
      const z = 1.9 + (i % 4) * 0.12;
      const mat = new THREE.SpriteMaterial({ map: spriteTexture(s.flatness.toFixed(2), bird.palette[i % bird.palette.length], `${fmtHz(s.peakHz)} ${s.duration}s`), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, y, z);
      sprite.scale.set(0.86, 0.43, 1);
      labelGroup.add(sprite);
    });
    root.add(labelGroup);

    // Active playhead beacon.
    const beacon = new THREE.Group();
    const beaconMat = new THREE.MeshBasicMaterial({ color: bird.palette[1], transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 32, 32), beaconMat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.012, 8, 96), new THREE.MeshBasicMaterial({ color: bird.palette[0], transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending }));
    beacon.add(orb, ring);
    root.add(beacon);

    // Depth stars/noise particles.
    const starPositions = [];
    for (let i = 0; i < 850; i += 1) starPositions.push((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 13 - 2);
    const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3)), new THREE.PointsMaterial({ color: 0x8ba4ff, size: 0.012, transparent: true, opacity: 0.42 }));
    scene.add(stars);

    let raf = 0;
    let t = 0;
    sceneRef.current = { beacon, pathPts, features, stats, surface, root, renderer, camera };
    const animate = () => {
      t += 0.006;
      root.rotation.y = Math.sin(t * 0.8) * 0.16 - 0.18;
      root.rotation.x = Math.sin(t * 0.5) * 0.06 - 0.03;
      labelGroup.children.forEach((s) => s.lookAt(camera.position));
      ring.rotation.x += 0.018;
      ring.rotation.y += 0.012;
      surface.rotation.z = Math.sin(t) * 0.006;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    const onResize = () => {
      if (!mount.clientWidth) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      disposeNode(scene);
      renderer.dispose();
      mount.innerHTML = '';
    };
  }, [bird]);

  useEffect(() => {
    const { beacon, pathPts, stats } = sceneRef.current;
    if (!beacon || !pathPts?.length || !stats) return;
    const i = Math.round(clamp(playhead / stats.duration) * (pathPts.length - 1));
    const p = pathPts[i];
    beacon.position.copy(p);
    const s = playing ? 1.45 : 1.05;
    beacon.scale.setScalar(s);
  }, [playhead, playing]);

  return <div className="universe" ref={mountRef} aria-label="Unified 3D acoustic particle visualization" />;
}

function MiniSpectralGlyph({ bird, playhead }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const ctx = c.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth; const h = c.clientHeight;
    c.width = w * dpr; c.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { spectrogram, stats } = bird.analysis;
    const rows = spectrogram.length; const cols = spectrogram[0].length;
    ctx.clearRect(0, 0, w, h);
    for (let x = 0; x < cols; x += 1) {
      for (let y = 0; y < rows; y += 2) {
        const v = spectrogram[y][x];
        if (v < 0.08) continue;
        ctx.fillStyle = `rgba(${Math.round(80 + v * 175)}, ${Math.round(20 + y / rows * 90)}, ${Math.round(160 + v * 90)}, ${0.18 + v * 0.65})`;
        ctx.fillRect((x / cols) * w, h - (y / rows) * h, w / cols + 1, 2);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2;
    const px = clamp(playhead / stats.duration) * w;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
  }, [bird, playhead]);
  return <canvas className="mini-spectrogram" ref={canvasRef} />;
}

function FeatureHUD({ bird, playhead }) {
  const f = bird.analysis.features;
  const stats = bird.analysis.stats;
  const i = Math.round(clamp(playhead / stats.duration) * (f.rms.length - 1));
  const values = [
    ['energy', Math.round(f.rms[i] * 100), '%', <Activity />],
    ['centroid', fmtHz(f.centroidHz[i]), '', <Gauge />],
    ['rolloff', fmtHz(f.rolloffHz[i]), '', <RadioTower />],
    ['flatness', f.flatness[i].toFixed(4), '', <Waves />],
    ['bandwidth', fmtHz(f.bandwidthHz[i]), '', <Layers3 />],
    ['zcr', f.zcr[i].toFixed(3), '', <GitBranch />],
  ];
  return <div className="feature-hud">{values.map(([k, v, unit, icon]) => <div className="hud-tile" key={k}>{icon}<span>{k}</span><strong>{v}{unit}</strong></div>)}</div>;
}

function BirdControls({ birds, bird, setBirdId, playing, toggle, playhead }) {
  return <div className="control-deck">
    <div className="identity">
      <div className="mark"><Bird /></div>
      <div><p>Birdsong Manifold</p><h1>{bird.commonName}</h1><em>{bird.scientificName} · {bird.type}</em></div>
    </div>
    <div className="select-row">{birds.map((b) => <button key={b.id} onClick={() => setBirdId(b.id)} className={b.id === bird.id ? 'active' : ''}>{b.commonName}</button>)}</div>
    <button className="mega-play" onClick={toggle}>{playing ? <Pause /> : <Play />}<span>{playing ? 'pause acoustic field' : 'play acoustic field'}</span></button>
    <div className="source-line"><Database /> Real xeno-canto audio · STFT + spectral descriptors · {playhead.toFixed(2)}s</div>
  </div>;
}

function DataLegend({ bird, data }) {
  const stats = bird.analysis.stats;
  return <div className="legend-panel">
    <div className="legend-title"><Sparkles /> Unified visualization map</div>
    <div className="legend-grid">
      <span>Particle cloud</span><b>spectrogram cells / dB power</b>
      <span>Vertical contour</span><b>log frequency + amplitude ridge</b>
      <span>Pink path</span><b>40-MFCC PCA timbre trajectory</b>
      <span>Floating boxes</span><b>syllable proposals with Hz/duration/flatness</b>
      <span>Beacon</span><b>audio playhead</b>
    </div>
    <div className="stat-strip">
      <b>{stats.syllableCount}</b><span>events</span><b>{stats.mfccCount || 40}</b><span>MFCCs</span><b>{stats.frames}</b><span>frames</span>
    </div>
    <p>{data.method}</p>
  </div>;
}

function App() {
  const { data, error } = useBirdData();
  const [birdId, setBirdId] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const audioRef = useRef(null);
  const birds = data?.birds || [];
  const bird = useMemo(() => birds.find((b) => b.id === (birdId || birds[0]?.id)) || birds[0], [birds, birdId]);

  useEffect(() => { setPlaying(false); setPlayhead(0); audioRef.current?.pause(); }, [bird?.id]);
  useEffect(() => {
    const audio = audioRef.current; if (!audio) return undefined;
    const tick = () => setPlayhead(audio.currentTime || 0);
    const ended = () => setPlaying(false);
    audio.addEventListener('timeupdate', tick); audio.addEventListener('ended', ended);
    return () => { audio.removeEventListener('timeupdate', tick); audio.removeEventListener('ended', ended); };
  }, [bird]);
  const toggle = async () => {
    const audio = audioRef.current; if (!audio) return;
    if (playing) { audio.pause(); setPlaying(false); } else { await audio.play(); setPlaying(true); }
  };
  if (error) return <main className="loading">Could not load acoustic data: {error}</main>;
  if (!bird) return <main className="loading">Building acoustic universe…</main>;

  return <main className="stage" style={{ '--a': bird.palette[0], '--b': bird.palette[1], '--c': bird.palette[2] }}>
    <audio ref={audioRef} src={`${BASE}${bird.audio}`} preload="auto" />
    <AcousticUniverse bird={bird} playhead={playhead} playing={playing} />
    <div className="grain" />
    <BirdControls birds={birds} bird={bird} setBirdId={setBirdId} playing={playing} toggle={toggle} playhead={playhead} />
    <FeatureHUD bird={bird} playhead={playhead} />
    <DataLegend bird={bird} data={data} />
    <div className="timeline-panel">
      <MiniSpectralGlyph bird={bird} playhead={playhead} />
      <div className="timeline-meta"><AudioLines /> {bird.recordist} · <a href={bird.sourceUrl} target="_blank" rel="noreferrer">XC{bird.id}</a> · {bird.license}</div>
    </div>
  </main>;
}

const container = document.getElementById('root');
const root = window.__BIRDSONG_ROOT__ || createRoot(container);
window.__BIRDSONG_ROOT__ = root;
root.render(<App />);
