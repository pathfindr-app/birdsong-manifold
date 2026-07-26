import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { Activity, AudioLines, Bird, Database, Gauge, GitBranch, Layers3, Pause, Play, RadioTower, Sparkles, Waves } from 'lucide-react';
import './styles.css';

const BASE = import.meta.env.BASE_URL;
const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const fmtHz = (hz) => (hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)} kHz` : `${Math.round(hz)} Hz`);
const lerp = (a, b, t) => a + (b - a) * t;
const pickFrame = (array, fraction) => {
  if (!array?.length) return 0;
  const raw = clamp(fraction) * (array.length - 1);
  const lo = Math.floor(raw);
  const hi = Math.min(array.length - 1, lo + 1);
  return lerp(array[lo], array[hi], raw - lo);
};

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
  c.width = 768; c.height = 384;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.lineJoin = 'round';
  ctx.shadowColor = color; ctx.shadowBlur = 44;
  ctx.strokeStyle = color; ctx.lineWidth = 5;
  ctx.strokeRect(112, 132, 190, 148);
  ctx.beginPath(); ctx.moveTo(124, 264); ctx.lineTo(286, 148); ctx.stroke();
  ctx.shadowBlur = 24;
  ctx.fillStyle = color;
  ctx.font = '900 78px Inter, sans-serif';
  ctx.fillText(text, 64, 104);
  if (sub) {
    ctx.font = '800 34px Inter, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    ctx.fillText(sub, 330, 218);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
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
    scene.fog = new THREE.FogExp2(0x01030a, 0.044);
    const camera = new THREE.PerspectiveCamera(46, mount.clientWidth / mount.clientHeight, 0.1, 90);
    camera.position.set(0, 2.15, 8.6);
    camera.lookAt(0, 0.2, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const root = new THREE.Group();
    scene.add(root);
    const stats = bird.analysis.stats;
    const { spectrogram, features, syllables, manifold } = bird.analysis;
    const colors = bird.palette.map((p) => new THREE.Color(p));
    const rows = spectrogram.length;
    const cols = spectrogram[0].length;

    // High-detail acoustic point surface. These are animated every frame from base positions,
    // so the field breathes/flows instead of reading as a low-resolution still image.
    const surfacePositions = [];
    const surfaceColors = [];
    const surfaceSizes = [];
    const surfaceAmp = [];
    const surfacePhase = [];
    for (let x = 0; x < cols; x += 1) {
      for (let y = 2; y < rows; y += 1) {
        const amp = spectrogram[y][x];
        if (amp < 0.08 && (x + y) % 4 !== 0) continue;
        const u = x / (cols - 1);
        const v = y / (rows - 1);
        const tx = (u - 0.5) * 8.3;
        const fy = (v - 0.5) * 4.9;
        const ridge = Math.pow(amp, 1.65) * 2.9;
        const curl = Math.sin(x * 0.073 + y * 0.118) * 0.34 + Math.cos(x * 0.027 + v * 6) * 0.24;
        surfacePositions.push(tx + curl, fy + ridge * 0.47, ridge - 1.32 + Math.sin(y * 0.097) * 0.42);
        const color = colors[0].clone().lerp(colors[1], clamp(amp * 1.15)).lerp(colors[2], v * 0.55);
        surfaceColors.push(color.r, color.g, color.b);
        surfaceSizes.push(0.85 + amp * 3.8);
        surfaceAmp.push(amp);
        surfacePhase.push(x * 0.045 + y * 0.16);
      }
    }
    const basePositions = new Float32Array(surfacePositions);
    const ampArray = new Float32Array(surfaceAmp);
    const phaseArray = new Float32Array(surfacePhase);
    const surfaceGeometry = new THREE.BufferGeometry();
    const positionAttribute = new THREE.Float32BufferAttribute(surfacePositions, 3);
    surfaceGeometry.setAttribute('position', positionAttribute);
    surfaceGeometry.setAttribute('color', new THREE.Float32BufferAttribute(surfaceColors, 3));
    surfaceGeometry.setAttribute('size', new THREE.Float32BufferAttribute(surfaceSizes, 1));
    surfaceGeometry.setAttribute('amp', new THREE.Float32BufferAttribute(surfaceAmp, 1));
    const surfaceMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexColors: true,
      uniforms: { time: { value: 0 }, dpr: { value: Math.min(window.devicePixelRatio || 1, 3) } },
      vertexShader: `
        attribute float size;
        attribute float amp;
        varying vec3 vColor;
        varying float vAmp;
        uniform float time;
        uniform float dpr;
        void main() {
          vColor = color;
          vAmp = amp;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float shimmer = 0.72 + 0.28 * sin(time * 3.2 + position.x * 2.3 + position.y * 1.7);
          gl_PointSize = max(1.15, size * dpr * shimmer * (72.0 / -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAmp;
        void main() {
          vec2 p = gl_PointCoord - vec2(0.5);
          float d = length(p);
          float core = smoothstep(0.5, 0.0, d);
          float halo = smoothstep(0.5, 0.12, d) * 0.2;
          float alpha = (core * 0.72 + halo) * (0.055 + vAmp * 0.42);
          gl_FragColor = vec4(vColor * (0.92 + vAmp * 0.58), alpha);
        }
      `,
    });
    const surface = new THREE.Points(surfaceGeometry, surfaceMaterial);
    root.add(surface);

    // Wireframe mesh across stronger acoustic bins, giving the reference-image neural lattice.
    const linePositions = [];
    const strideX = Math.max(2, Math.floor(cols / 96));
    const strideY = 5;
    const vertexAt = (x, y) => {
      const amp = spectrogram[y][x];
      const tx = (x / (cols - 1) - 0.5) * 8.3;
      const fy = (y / (rows - 1) - 0.5) * 4.9;
      const ridge = Math.pow(amp, 1.65) * 2.9;
      return [tx + Math.sin(x * 0.073 + y * 0.118) * 0.34, fy + ridge * 0.47, ridge - 1.32 + Math.sin(y * 0.097) * 0.42];
    };
    for (let x = 0; x < cols - strideX; x += strideX) {
      for (let y = 6; y < rows - strideY; y += strideY) {
        const a = spectrogram[y][x];
        const b = spectrogram[y][x + strideX];
        const c = spectrogram[y + strideY][x];
        if (a + b > 0.72) linePositions.push(...vertexAt(x, y), ...vertexAt(x + strideX, y));
        if (a + c > 0.78) linePositions.push(...vertexAt(x, y), ...vertexAt(x, y + strideY));
      }
    }
    const latticeMaterial = new THREE.LineBasicMaterial({ color: bird.palette[1], transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending });
    const lattice = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3)), latticeMaterial);
    root.add(lattice);

    // MFCC/PCA trajectory. We resample smoothly inside animation instead of snapping to a frame.
    const pathPts = manifold.map((p) => new THREE.Vector3(p.x * 1.55, p.y * 1.55, p.z * 1.55));
    const pathGeom = new THREE.BufferGeometry().setFromPoints(pathPts);
    const path = new THREE.Line(pathGeom, new THREE.LineBasicMaterial({ color: bird.palette[0], transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending }));
    root.add(path);

    const glowPath = new THREE.Points(
      new THREE.BufferGeometry().setFromPoints(pathPts),
      new THREE.PointsMaterial({ color: bird.palette[0], size: 0.075, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    root.add(glowPath);

    // Long-range guide lines for a premium data-network feeling.
    const guidePositions = [];
    for (let i = 0; i < 52; i += 1) {
      const a = pathPts[Math.floor((i / 52) * (pathPts.length - 1))];
      const angle = i * 2.399;
      guidePositions.push(a.x, a.y, a.z, Math.cos(angle) * 7.4, Math.sin(angle * 0.7) * 4.3, Math.sin(angle) * 5.4);
    }
    const guideMaterial = new THREE.LineBasicMaterial({ color: 0x7487b8, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending });
    const guides = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(guidePositions, 3)), guideMaterial);
    root.add(guides);

    // Syllable callout boxes: now living objects with bobbing, drift, and tether lines.
    const labelGroup = new THREE.Group();
    const tetherPositions = new Float32Array(Math.min(18, syllables.length) * 6);
    const tetherGeom = new THREE.BufferGeometry();
    tetherGeom.setAttribute('position', new THREE.BufferAttribute(tetherPositions, 3));
    const tethers = new THREE.LineSegments(tetherGeom, new THREE.LineBasicMaterial({ color: bird.palette[0], transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending }));
    root.add(tethers);

    syllables.slice(0, 18).forEach((s, i) => {
      const base = new THREE.Vector3(
        (s.start / stats.duration - 0.5) * 7.2 + Math.sin(i * 1.7) * 0.32,
        0.05 + Math.sin(i * 0.93) * 1.45 + Math.min(1.1, s.energy * 1.2),
        2.75 + (i % 5) * 0.22
      );
      const anchor = new THREE.Vector3((s.start / stats.duration - 0.5) * 8.3, ((s.peakHz - 180) / 12000 - 0.5) * 4.9 + 0.15, 1.35);
      const mat = new THREE.SpriteMaterial({ map: spriteTexture(s.flatness.toFixed(2), bird.palette[i % bird.palette.length], `${fmtHz(s.peakHz)} ${s.duration}s`), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(base);
      sprite.scale.set(0.96, 0.48, 1);
      sprite.userData = { base, anchor, phase: i * 0.77, pulse: 0 };
      labelGroup.add(sprite);
    });
    root.add(labelGroup);

    // Active playhead beacon: smooth interpolation, nested torus rings, and light bloom.
    const beacon = new THREE.Group();
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 48, 48), new THREE.MeshBasicMaterial({ color: bird.palette[1], transparent: true, opacity: 0.94, blending: THREE.AdditiveBlending }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 48, 48), new THREE.MeshBasicMaterial({ color: bird.palette[0], transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false }));
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.011, 12, 160), new THREE.MeshBasicMaterial({ color: bird.palette[0], transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending }));
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.007, 12, 160), new THREE.MeshBasicMaterial({ color: bird.palette[2], transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending }));
    ringB.rotation.x = Math.PI / 2;
    const point = new THREE.PointLight(new THREE.Color(bird.palette[1]), 2.4, 4.5);
    beacon.add(halo, orb, ringA, ringB, point);
    beacon.position.copy(pathPts[0] || new THREE.Vector3());
    root.add(beacon);

    // Depth stars/noise particles.
    const starPositions = [];
    for (let i = 0; i < 1300; i += 1) starPositions.push((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 14 - 2);
    const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3)), new THREE.PointsMaterial({ color: 0x8ba4ff, size: 0.014, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(stars);

    let lastNow = performance.now();
    let elapsed = 0;
    let raf = 0;
    const smoothTarget = new THREE.Vector3();
    const samplePath = (fraction) => {
      const raw = clamp(fraction) * (pathPts.length - 1);
      const lo = Math.floor(raw);
      const hi = Math.min(pathPts.length - 1, lo + 1);
      return smoothTarget.copy(pathPts[lo]).lerp(pathPts[hi], raw - lo);
    };
    sceneRef.current = { beacon, pathPts, features, stats, surface, root, renderer, camera, playheadTarget: 0, playingTarget: false };

    const animate = () => {
      const now = performance.now();
      elapsed += Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      const state = sceneRef.current;
      const frac = stats.duration ? clamp(state.playheadTarget / stats.duration) : 0;
      surfaceMaterial.uniforms.time.value = elapsed;

      // CPU deformation preserves real shape while adding expensive-looking motion.
      const positions = positionAttribute.array;
      const wavePosition = frac * Math.PI * 2;
      for (let i = 0, p = 0; i < ampArray.length; i += 1, p += 3) {
        const amp = ampArray[i];
        const phase = phaseArray[i];
        const traveling = Math.sin(phase + elapsed * (1.1 + amp * 1.8) - wavePosition * 3.3);
        positions[p] = basePositions[p] + traveling * amp * 0.045;
        positions[p + 1] = basePositions[p + 1] + Math.sin(phase * 0.7 + elapsed * 1.8) * amp * 0.105;
        positions[p + 2] = basePositions[p + 2] + traveling * amp * 0.16;
      }
      positionAttribute.needsUpdate = true;

      root.rotation.y = Math.sin(elapsed * 0.45) * 0.19 - 0.17;
      root.rotation.x = Math.sin(elapsed * 0.33) * 0.07 - 0.03;
      root.rotation.z = Math.sin(elapsed * 0.26) * 0.018;
      stars.rotation.y += 0.0009;
      stars.rotation.x += 0.00035;
      latticeMaterial.opacity = 0.17 + Math.sin(elapsed * 1.9) * 0.045;
      guideMaterial.opacity = 0.095 + Math.sin(elapsed * 0.8) * 0.035;
      glowPath.material.size = 0.062 + Math.sin(elapsed * 2.1) * 0.017;

      const target = samplePath(frac);
      beacon.position.lerp(target, 0.11);
      const s = state.playingTarget ? 1.38 + Math.sin(elapsed * 5.5) * 0.11 : 1.06 + Math.sin(elapsed * 1.8) * 0.05;
      beacon.scale.setScalar(s);
      ringA.rotation.x += 0.032;
      ringA.rotation.y += 0.021;
      ringB.rotation.y -= 0.024;
      ringB.rotation.z += 0.018;
      halo.material.opacity = state.playingTarget ? 0.2 + Math.sin(elapsed * 4.0) * 0.05 : 0.12;

      labelGroup.children.forEach((sprite, i) => {
        const { base, anchor, phase } = sprite.userData;
        const near = Math.max(0, 1 - Math.abs((syllables[i]?.start || 0) - state.playheadTarget) / 1.35);
        sprite.position.set(
          base.x + Math.sin(elapsed * 0.92 + phase) * 0.22 + near * 0.18,
          base.y + Math.cos(elapsed * 1.17 + phase) * 0.16 + near * 0.22,
          base.z + Math.sin(elapsed * 0.73 + phase) * 0.23 + near * 0.5
        );
        sprite.scale.setScalar(1 + near * 0.25 + Math.sin(elapsed * 1.6 + phase) * 0.035);
        sprite.lookAt(camera.position);
        const o = i * 6;
        tetherPositions[o] = anchor.x; tetherPositions[o + 1] = anchor.y; tetherPositions[o + 2] = anchor.z;
        tetherPositions[o + 3] = sprite.position.x; tetherPositions[o + 4] = sprite.position.y; tetherPositions[o + 5] = sprite.position.z;
      });
      tetherGeom.attributes.position.needsUpdate = true;
      tethers.material.opacity = 0.24 + Math.sin(elapsed * 1.4) * 0.08;

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    const onResize = () => {
      if (!mount.clientWidth) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      surfaceMaterial.uniforms.dpr.value = Math.min(window.devicePixelRatio || 1, 3);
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
    if (!sceneRef.current) return;
    sceneRef.current.playheadTarget = playhead;
    sceneRef.current.playingTarget = playing;
  }, [playhead, playing]);

  return <div className="universe" ref={mountRef} aria-label="Unified 3D acoustic particle visualization" />;
}

function MiniSpectralGlyph({ bird, playhead }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const ctx = c.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = c.clientWidth; const h = c.clientHeight;
    c.width = Math.floor(w * dpr); c.height = Math.floor(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { spectrogram, stats } = bird.analysis;
    const rows = spectrogram.length; const cols = spectrogram[0].length;
    ctx.clearRect(0, 0, w, h);
    for (let x = 0; x < cols; x += 1) {
      for (let y = 0; y < rows; y += 1) {
        const v = spectrogram[y][x];
        if (v < 0.05) continue;
        ctx.fillStyle = `rgba(${Math.round(80 + v * 175)}, ${Math.round(20 + y / rows * 90)}, ${Math.round(160 + v * 90)}, ${0.12 + v * 0.72})`;
        ctx.fillRect((x / cols) * w, h - (y / rows) * h, w / cols + 1, Math.max(1, h / rows + 0.6));
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = 2;
    const px = clamp(playhead / stats.duration) * w;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
  }, [bird, playhead]);
  return <canvas className="mini-spectrogram" ref={canvasRef} />;
}

function FeatureHUD({ bird, playhead }) {
  const f = bird.analysis.features;
  const stats = bird.analysis.stats;
  const fraction = stats.duration ? clamp(playhead / stats.duration) : 0;
  const values = [
    ['energy', Math.round(pickFrame(f.rms, fraction) * 100), '%', <Activity />],
    ['centroid', fmtHz(pickFrame(f.centroidHz, fraction)), '', <Gauge />],
    ['rolloff', fmtHz(pickFrame(f.rolloffHz, fraction)), '', <RadioTower />],
    ['flatness', pickFrame(f.flatness, fraction).toFixed(4), '', <Waves />],
    ['bandwidth', fmtHz(pickFrame(f.bandwidthHz, fraction)), '', <Layers3 />],
    ['zcr', pickFrame(f.zcr, fraction).toFixed(3), '', <GitBranch />],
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
      <span>Vertical contour</span><b>log frequency + animated ridge</b>
      <span>Pink path</span><b>40-MFCC PCA timbre trajectory</b>
      <span>Moving boxes</span><b>syllable proposals with Hz/duration/flatness</b>
      <span>Beacon</span><b>interpolated audio playhead</b>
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
    let raf = 0;
    const tick = () => {
      setPlayhead(audio.currentTime || 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const ended = () => setPlaying(false);
    audio.addEventListener('ended', ended);
    return () => { cancelAnimationFrame(raf); audio.removeEventListener('ended', ended); };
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
