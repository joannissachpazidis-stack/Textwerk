// Analyse im Hintergrund: Die Oberfläche bleibt flüssig und zeigt den Fortschritt.
import { analyzeAll } from './audio.js';

self.onmessage = e => {
  const { x, sr, bpb } = e.data;
  try {
    const r = analyzeAll(x, sr, bpb, step => self.postMessage({ step }));
    self.postMessage({ done: r }, [r.detail.buffer]);
  } catch (err) {
    self.postMessage({ error: String((err && err.message) || err) });
  }
};
