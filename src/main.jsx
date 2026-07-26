import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import {
  Activity,
  AudioLines,
  Bird,
  Braces,
  ChevronRight,
  Database,
  Gauge,
  Orbit,
  Play,
  Pause,
  RadioTower,
  Sparkles,
  Waves,
} from 'lucide-react';
import './styles.css';

const BASE = import.meta.env.BASE_URL;

function clamp(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16));
}

function spectralColor(value, palette) {
  const stops = ['#060714', palette[0], palette[1], palette[2], '#ffffff'];
  const v = clamp(value);
  const scaled = v * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(scaled));
  const t = scaled - i;
  const a = hexToRgb(stops[i]);
  const b = hexToRgb(stops[i + 1]);
  return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
}

function formatHz(hz) {
  if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)} kHz`;
  return `${hz} Hz`;
}

function useBirdData() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    fetch(`${BASE}data/birds.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);
  return { data, error };
}

function Spectrogram({ bird, playhead }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !bird) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = wrap.getBoundingClientRect();
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const width = rect.width;
    const height = rect.height;
    const { spectrogram, syllables, stats, freqs } = bird.analysis;
    ctx.clearRect(0, 0, width, height);
    const rows = spectrogram.length;
    const cols = spectrogram[0].length;
    const cw = width / cols;
    const rh = height / rows;
    for (let x = 0; x < cols; x += 1) {
      for (let y = 0; y < rows; y += 1) {
        const v = Math.pow(spectrogram[rows - y - 1][x], 1.25);
        ctx.fillStyle = spectralColor(v, bird.palette);
        ctx.fillRect(x * cw, y * rh, Math.ceil(cw) + 0.5, Math.ceil(rh) + 0.5);
      }
    }
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, 'rgba(2,6,18,.55)');
    grad.addColorStop(.5, 'rgba(2,6,18,0)');
    grad.addColorStop(1, 'rgba(2,6,18,.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      const y = (height / 5) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    syllables.forEach((s, i) => {
      const x = (s.start / stats.duration) * width;
      const w = Math.max(4, ((s.end - s.start) / stats.duration) * width);
      const fIndex = freqs.findIndex((f) => f >= s.peakHz);
      const y = height - (fIndex / freqs.length) * height;
      ctx.strokeStyle = i % 2 ? 'rgba(125,255,202,.8)' : 'rgba(255,210,114,.78)';
      ctx.fillStyle = i % 2 ? 'rgba(125,255,202,.08)' : 'rgba(255,210,114,.08)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x, Math.max(0, y - 38), w, 76);
      ctx.strokeRect(x, Math.max(0, y - 38), w, 76);
    });
    const px = clamp(playhead / stats.duration) * width;
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.shadowColor = bird.palette[1];
    ctx.shadowBlur = 18;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, height); ctx.stroke();
    ctx.shadowBlur = 0;
  }, [bird, playhead]);
  return (
    <div className="spectrogram-card" ref={wrapRef}>
      <canvas ref={canvasRef} />
      <div className="axis y top">12 kHz</div>
      <div className="axis y bottom">180 Hz</div>
      <div className="axis x">time → frequency power (dB), log-frequency bins</div>
    </div>
  );
}

function Manifold({ bird, playhead }) {
  const mountRef = useRef(null);
  const stateRef = useRef({});

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !bird) return undefined;
    mount.innerHTML = '';
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 100);
    camera.position.set(0, 1.25, 5.3);
    camera.lookAt(0, 0, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const group = new THREE.Group();
    scene.add(group);
    const grid = new THREE.GridHelper(5, 18, 0x335577, 0x182a46);
    grid.position.y = -1.35;
    grid.material.transparent = true;
    grid.material.opacity = 0.45;
    group.add(grid);

    const curvePoints = bird.analysis.manifold.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const curveGeom = new THREE.BufferGeometry().setFromPoints(curvePoints);
    const curveMat = new THREE.LineBasicMaterial({ color: bird.palette[1], transparent: true, opacity: 0.8 });
    const line = new THREE.Line(curveGeom, curveMat);
    group.add(line);

    const axes = new THREE.Group();
    const axisMatA = new THREE.LineBasicMaterial({ color: bird.palette[0], transparent: true, opacity: 0.34 });
    const axisMatB = new THREE.LineBasicMaterial({ color: bird.palette[2], transparent: true, opacity: 0.28 });
    [
      [[-2.2, 0, 0], [2.2, 0, 0], axisMatA],
      [[0, -1.35, 0], [0, 1.35, 0], axisMatB],
      [[0, 0, -2.2], [0, 0, 2.2], axisMatA],
    ].forEach(([a, b, mat]) => {
      axes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), mat));
    });
    group.add(axes);

    const positions = [];
    const colors = [];
    const sizes = [];
    const c1 = new THREE.Color(bird.palette[0]);
    const c2 = new THREE.Color(bird.palette[1]);
    const c3 = new THREE.Color(bird.palette[2]);
    bird.analysis.manifold.forEach((p) => {
      positions.push(p.x, p.y, p.z);
      const color = c1.clone().lerp(c2, clamp(p.energy)).lerp(c3, clamp(p.frequency / 12000) * 0.55);
      colors.push(color.r, color.g, color.b);
      sizes.push(18 + p.energy * 46);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));
    const material = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
    const points = new THREE.Points(geometry, material);
    group.add(points);

    const activeGeom = new THREE.SphereGeometry(0.13, 32, 32);
    const activeMat = new THREE.MeshBasicMaterial({ color: bird.palette[1], transparent: true, opacity: 0.92 });
    const active = new THREE.Mesh(activeGeom, activeMat);
    group.add(active);

    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.28, 32, 32), new THREE.MeshBasicMaterial({ color: bird.palette[0], transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending }));
    group.add(halo);

    let frame = 0;
    let disposed = false;
    stateRef.current = { active, halo, points: bird.analysis.manifold };
    function animate() {
      if (disposed) return;
      frame += 0.01;
      group.rotation.y = Math.sin(frame * 0.42) * 0.18 + frame * 0.08;
      group.rotation.x = -0.08 + Math.sin(frame * 0.3) * 0.04;
      renderer.render(scene, camera);
      requestAnimationFrame(animate);
    }
    animate();
    const onResize = () => {
      if (!mount.clientWidth) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener('resize', onResize);
    return () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      geometry.dispose();
      material.dispose();
      mount.innerHTML = '';
    };
  }, [bird]);

  useEffect(() => {
    const { active, halo, points } = stateRef.current;
    if (!active || !points?.length || !bird) return;
    const idx = Math.min(points.length - 1, Math.max(0, Math.round((playhead / bird.analysis.stats.duration) * (points.length - 1))));
    const p = points[idx];
    active.position.set(p.x, p.y, p.z);
    halo.position.set(p.x, p.y, p.z);
    const s = 0.7 + p.energy * 1.6;
    active.scale.setScalar(s);
    halo.scale.setScalar(1 + p.energy * 2.3);
  }, [playhead, bird]);

  return <div className="manifold" ref={mountRef} />;
}

function Radar({ bird, playhead }) {
  const features = bird.analysis.features;
  const idx = Math.min(features.rms.length - 1, Math.max(0, Math.round((playhead / bird.analysis.stats.duration) * (features.rms.length - 1))));
  const values = [
    ['Energy', features.rms[idx]],
    ['Bright', clamp(features.centroidHz[idx] / 8000)],
    ['Wide', clamp(features.bandwidthHz[idx] / 7000)],
    ['Noisy', clamp(features.flatness[idx] * 4)],
    ['Edges', clamp(features.zcr[idx] * 8)],
    ['High', clamp(features.rolloffHz[idx] / 12000)],
  ];
  const pts = values.map(([, v], i) => {
    const a = -Math.PI / 2 + (i / values.length) * Math.PI * 2;
    const r = 22 + v * 58;
    return `${80 + Math.cos(a) * r},${80 + Math.sin(a) * r}`;
  }).join(' ');
  return (
    <div className="radar-card glass">
      <div className="panel-title"><Orbit size={16} /> live descriptor radar</div>
      <svg viewBox="0 0 160 160" className="radar">
        {[32, 54, 76].map((r) => <circle key={r} cx="80" cy="80" r={r} />)}
        {values.map(([,], i) => {
          const a = -Math.PI / 2 + (i / values.length) * Math.PI * 2;
          return <line key={i} x1="80" y1="80" x2={80 + Math.cos(a) * 78} y2={80 + Math.sin(a) * 78} />;
        })}
        <polygon points={pts} style={{ fill: bird.palette[0], stroke: bird.palette[1] }} />
      </svg>
      <div className="radar-labels">
        {values.map(([k, v]) => <span key={k}><b>{k}</b>{Math.round(v * 100)}%</span>)}
      </div>
    </div>
  );
}

function Metric({ icon, label, value, sub }) {
  return (
    <div className="metric glass">
      <div className="metric-icon">{icon}</div>
      <div><span>{label}</span><strong>{value}</strong>{sub && <em>{sub}</em>}</div>
    </div>
  );
}

function SyllableStrip({ bird, playhead }) {
  const { syllables, stats } = bird.analysis;
  return (
    <div className="syllables glass">
      <div className="panel-title"><Braces size={16} /> proposed syllable events</div>
      <div className="strip">
        {syllables.length ? syllables.map((s, i) => {
          const left = (s.start / stats.duration) * 100;
          const width = Math.max(1.4, ((s.end - s.start) / stats.duration) * 100);
          const active = playhead >= s.start && playhead <= s.end;
          return <button key={`${s.start}-${i}`} className={active ? 'active' : ''} style={{ left: `${left}%`, width: `${width}%`, '--c': bird.palette[i % bird.palette.length] }} title={`${s.duration}s · ${formatHz(s.peakHz)} · flatness ${s.flatness}`} />;
        }) : <p>No strong segmented events in this short clip.</p>}
      </div>
    </div>
  );
}

function BirdSelector({ birds, selectedId, onSelect }) {
  return (
    <div className="bird-list">
      {birds.map((b) => (
        <button key={b.id} className={selectedId === b.id ? 'selected' : ''} onClick={() => onSelect(b.id)}>
          <span className="bird-dot" style={{ background: `linear-gradient(135deg, ${b.palette.join(',')})` }} />
          <span><strong>{b.commonName}</strong><em>{b.scientificName}</em></span>
          <ChevronRight size={17} />
        </button>
      ))}
    </div>
  );
}

function App() {
  const { data, error } = useBirdData();
  const [selectedId, setSelectedId] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const audioRef = useRef(null);

  const birds = data?.birds || [];
  const bird = useMemo(() => birds.find((b) => b.id === (selectedId || birds[0]?.id)) || birds[0], [birds, selectedId]);

  useEffect(() => {
    setPlayhead(0);
    setPlaying(false);
    if (audioRef.current) audioRef.current.pause();
  }, [bird?.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const tick = () => setPlayhead(audio.currentTime || 0);
    const done = () => setPlaying(false);
    audio.addEventListener('timeupdate', tick);
    audio.addEventListener('ended', done);
    return () => {
      audio.removeEventListener('timeupdate', tick);
      audio.removeEventListener('ended', done);
    };
  }, [bird]);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      await audio.play();
      setPlaying(true);
    }
  };

  if (error) return <main className="loading">Could not load analysis data: {error}</main>;
  if (!bird) return <main className="loading">Loading real acoustic features…</main>;

  const stats = bird.analysis.stats;
  const freqSpread = `${formatHz(stats.frequencyRange[0])} – ${formatHz(stats.frequencyRange[1])}`;

  return (
    <main className="app" style={{ '--accent-a': bird.palette[0], '--accent-b': bird.palette[1], '--accent-c': bird.palette[2] }}>
      <div className="aurora one" /><div className="aurora two" />
      <section className="hero glass">
        <div className="brand"><Bird size={21} /> Birdsong Manifold <span>alpha</span></div>
        <div className="hero-copy">
          <p className="eyebrow"><Database size={15} /> real xeno-canto recordings · measured STFT features · no fake gauges</p>
          <h1>Every note becomes measurable light.</h1>
          <p className="lede">A premium bioacoustic visualizer: calibrated spectrograms, syllable proposals, descriptor traces, and a 3D trajectory built from actual frequency-domain data.</p>
        </div>
        <BirdSelector birds={birds} selectedId={bird.id} onSelect={setSelectedId} />
      </section>

      <section className="workbench">
        <div className="left-stack">
          <div className="species-card glass">
            <div>
              <p className="eyebrow"><AudioLines size={15} /> {bird.type} · {bird.persona}</p>
              <h2>{bird.commonName}</h2>
              <p><i>{bird.scientificName}</i> · {bird.location}</p>
            </div>
            <button className="play" onClick={toggle}>{playing ? <Pause /> : <Play />}<span>{playing ? 'Pause' : 'Play sound'}</span></button>
            <audio ref={audioRef} src={`${BASE}${bird.audio}`} preload="auto" />
          </div>

          <Spectrogram bird={bird} playhead={playhead} />
          <SyllableStrip bird={bird} playhead={playhead} />
        </div>

        <div className="right-stack">
          <div className="manifold-card glass">
            <div className="panel-title"><Sparkles size={16} /> 3D acoustic manifold</div>
            <Manifold bird={bird} playhead={playhead} />
            <p className="caption">Each point is an analyzed frame. Position encodes time spiral + peak frequency + spectral flatness; glow and size encode RMS energy.</p>
          </div>
          <Radar bird={bird} playhead={playhead} />
        </div>
      </section>

      <section className="metrics-row">
        <Metric icon={<Waves />} label="Frequency range" value={freqSpread} sub="5th–95th percentile peak bin" />
        <Metric icon={<Gauge />} label="Median centroid" value={formatHz(stats.medianCentroid)} sub="spectral center of mass" />
        <Metric icon={<Activity />} label="Flatness" value={stats.medianFlatness.toFixed(3)} sub="0 tonal · 1 noise-like" />
        <Metric icon={<RadioTower />} label="Syllables" value={stats.syllableCount} sub="RMS-threshold proposals" />
      </section>

      <section className="science glass">
        <div>
          <h3>What is real here?</h3>
          <p>{data.method}</p>
          <p className="fineprint">Caveat: {data.caveat}</p>
        </div>
        <div className="attribution">
          <b>Current source</b>
          <span>{bird.recordist}, <a href={bird.sourceUrl} target="_blank" rel="noreferrer">XC{bird.id}</a></span>
          <span>{bird.license}</span>
        </div>
      </section>
    </main>
  );
}

const container = document.getElementById('root');
const root = window.__BIRDSONG_ROOT__ || createRoot(container);
window.__BIRDSONG_ROOT__ = root;
root.render(<App />);
