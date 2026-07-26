import fs from 'node:fs';

const payload = JSON.parse(fs.readFileSync('public/data/birds.json', 'utf8'));
if (!Array.isArray(payload.birds) || payload.birds.length < 4) throw new Error('Expected at least four birds');
for (const bird of payload.birds) {
  const a = bird.analysis;
  if (!fs.existsSync(`public/${bird.audio}`)) throw new Error(`Missing audio: ${bird.audio}`);
  if (!a?.spectrogram?.length || !a.spectrogram[0]?.length) throw new Error(`${bird.id} missing spectrogram`);
  if (!a?.features?.rms?.length || !a.features.centroidHz?.length || !a.features.flatness?.length) throw new Error(`${bird.id} missing feature tracks`);
  if (!a?.manifold?.length || a.manifold.length < 20) throw new Error(`${bird.id} missing MFCC/PCA manifold`);
  if (a.stats.mfccCount !== 40) throw new Error(`${bird.id} expected 40 MFCCs`);
  if (!Array.isArray(a.stats.pcaExplained) || a.stats.pcaExplained.length !== 3) throw new Error(`${bird.id} missing PCA explained variance`);
}
console.log(`Data OK: ${payload.birds.length} birds, ${payload.birds.map((b) => b.analysis.manifold.length).join('/')} manifold points`);
