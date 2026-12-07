// Analyse im Hintergrund: Die Oberfläche bleibt flüssig und zeigt den Fortschritt.
import { analyzeAll } from './mix.js';

self.onmessage = e => {
  const { x, sr, bpb, side, bpm } = e.data;
  try {
    const r = analyzeAll(x, sr, bpb, step => self.postMessage({ step }), side || null, bpm || 0);
    self.postMessage({ done: r }, [r.detail.buffer, r.spec.buffer]);
  } catch (err) {
    self.postMessage({ error: String((err && err.message) || err) });
  }
};
