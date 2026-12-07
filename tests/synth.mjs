// Synthetisches Audio für Tests: Drums + Akkorde, abschnittsweise verschieden.
export function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }
const hz = m => 440 * 2 ** ((m - 69) / 12);

/** sections: [{bars, chords:[[midi…]…] (ein Akkord pro Takt, zyklisch), level, drums:bool, lead:[midi…]}] */
export function song(bpm, sections, { sr = 22050, bpb = 4, seed = 7 } = {}) {
  const r = rng(seed), spb = 60 / bpm, bar = spb * bpb;
  const total = sections.reduce((s, x) => s + x.bars, 0), n = Math.ceil(total * bar * sr), x = new Float32Array(n);
  let t0 = 0;
  for (const sec of sections) {
    for (let b = 0; b < sec.bars; b++) {
      const start = t0 + b * bar, ch = sec.chords[b % sec.chords.length];
      const a = Math.floor(start * sr), e = Math.min(n, Math.floor((start + bar) * sr));
      for (let i = a; i < e; i++) { const t = i / sr; let v = 0; for (const m of ch) v += Math.sin(2 * Math.PI * hz(m) * t) + 0.3 * Math.sin(4 * Math.PI * hz(m) * t); x[i] += 0.04 * sec.level * v; }
      if (sec.lead) { const m = sec.lead[b % sec.lead.length]; for (let i = a; i < e; i++) x[i] += 0.05 * sec.level * Math.sin(2 * Math.PI * hz(m) * i / sr); }
      if (sec.drums) for (let k = 0; k < bpb; k++) {
        const o = Math.floor((start + k * spb) * sr);
        for (let i = 0; i < sr * 0.15 && o + i < n; i++) { const u = i / sr; x[o + i] += sec.level * (k % 2 === 0 ? 0.7 * Math.sin(2 * Math.PI * (55 + 70 * Math.exp(-u * 35)) * u) * Math.exp(-u * 10) : 0.4 * r() * Math.exp(-u * 22)); }
      }
    }
    t0 += sec.bars * bar;
  }
  return { x, sr };
}
export const AM = [[45, 57, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 55, 59, 62]]; // Am F C G
export const CH = [[41, 53, 57, 60], [43, 55, 59, 62], [40, 52, 56, 59], [45, 57, 60, 64]]; // F G E Am
export const BR = [[50, 57, 62, 65], [50, 57, 62, 65], [52, 56, 59, 64], [52, 56, 59, 64]]; // Dm Dm E E
