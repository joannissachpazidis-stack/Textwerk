// Synthetisches Audio für Tests: Drums + Akkorde, abschnittsweise verschieden.
export function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }
const hz = m => 440 * 2 ** ((m - 69) / 12);

/**
 * sections: [{bars, chords:[[midi…]…] (ein Akkord pro Takt, zyklisch), level, drums:bool, lead:[midi…],
 *   kit: Muster aus KITS (echtes Set: Kick, Snare, Hats), gtr: 'wall'|'chug' (verzerrte Gitarre auf dem Grundton eine Oktave tiefer),
 *   pad: true (gehaltene Fläche eine Oktave höher, im Stereobild breit), sub: true (Sinus-Bass zwei Oktaven tiefer)}]
 * opts.stereo: zusätzlich L und R (Gitarren und Flächen links/rechts verschieden, Drums und Bass in der Mitte).
 */
export function song(bpm, sections, { sr = 22050, bpb = 4, seed = 7, stereo = false } = {}) {
  const r = rng(seed), r2 = rng(seed + 11), spb = 60 / bpm, bar = spb * bpb;
  const total = sections.reduce((s, x) => s + x.bars, 0), n = Math.ceil(total * bar * sr), x = new Float32Array(n);
  const S = stereo ? new Float32Array(n) : null; // Seitensignal (L−R)/2
  let t0 = 0;
  for (const sec of sections) {
    for (let b = 0; b < sec.bars; b++) {
      const start = t0 + b * bar, ch = sec.chords[b % sec.chords.length];
      const a = Math.floor(start * sr), e = Math.min(n, Math.floor((start + bar) * sr));
      if (!sec.gtr || sec.keys) for (let i = a; i < e; i++) { const t = i / sr; let v = 0; for (const m of ch) v += Math.sin(2 * Math.PI * hz(m) * t) + 0.3 * Math.sin(4 * Math.PI * hz(m) * t); x[i] += 0.04 * sec.level * v; }
      if (sec.lead) { const m = sec.lead[b % sec.lead.length]; for (let i = a; i < e; i++) x[i] += 0.05 * sec.level * Math.sin(2 * Math.PI * hz(m) * i / sr); }
      if (sec.drums) for (let k = 0; k < bpb; k++) {
        const o = Math.floor((start + k * spb) * sr);
        for (let i = 0; i < sr * 0.15 && o + i < n; i++) { const u = i / sr; x[o + i] += sec.level * (k % 2 === 0 ? 0.7 * Math.sin(2 * Math.PI * (55 + 70 * Math.exp(-u * 35)) * u) * Math.exp(-u * 10) : 0.4 * r() * Math.exp(-u * 22)); }
      }
      if (sec.kit) kitBar(x, sr, start, spb, bpb, KITS[sec.kit], sec.level, r2);
      if (sec.gtr) gtrBar(x, S, sr, a, e, hz(ch[0] - 12), sec.gtr, spb / 4, sec.level, sec.kit ? KITS[sec.kit].k : null);
      if (sec.pad) for (let i = a; i < e; i++) { const t = i / sr; let l = 0, q = 0; for (const m of ch.slice(1)) { const f = hz(m + 12); l += Math.sin(2 * Math.PI * f * 1.003 * t) + 0.25 * Math.sin(4 * Math.PI * f * t); q += Math.sin(2 * Math.PI * f * 0.997 * t + 1.3) + 0.25 * Math.sin(4 * Math.PI * f * t + 0.7); } x[i] += 0.02 * sec.level * (l + q); if (S) S[i] += 0.02 * sec.level * (l - q); }
      if (sec.sub) { const f = hz(ch[0] - 12); for (let i = a; i < e; i++) x[i] += 0.12 * sec.level * Math.sin(2 * Math.PI * f * i / sr); }
    }
    t0 += sec.bars * bar;
  }
  return stereo ? { x, sr, side: S } : { x, sr };
}
// Schlagzeug-Muster in 16teln (k: Kick, s: Snare, h: Hi-Hat)
const ev = n => Array.from({ length: 16 / n }, (_, i) => i * n);
export const KITS = {
  straight: { k: [0, 8, 10], s: [4, 12], h: ev(2) },
  half: { k: [0, 3, 10], s: [8], h: ev(4) },
  double: { k: [0, 4, 8, 12], s: [2, 6, 10, 14], h: [] },
  blast: { k: ev(2), s: ev(2), h: [] },
  dbass: { k: ev(1), s: [4, 12], h: ev(4) },
  trap: { k: [0, 7, 10], s: [8], h: ev(1) },
};
function kitBar(x, sr, start, spb, bpb, P, level, r) {
  const st = spb / 4, n = x.length, put = (o, len, f) => { for (let i = 0; i < len && o + i < n; i++) x[o + i] += level * f(i / sr); };
  for (const j of P.k) if (j < bpb * 4) put(Math.floor((start + j * st) * sr), sr * 0.2, u => 0.8 * Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-u * 40)) * u) * Math.exp(-u * 14) + 0.15 * r() * Math.exp(-u * 300));
  for (const j of P.s) if (j < bpb * 4) put(Math.floor((start + j * st) * sr), sr * 0.18, u => (0.45 * r() + 0.35 * Math.sin(2 * Math.PI * 190 * u)) * Math.exp(-u * 20));
  let last = 0; for (const j of P.h) if (j < bpb * 4) put(Math.floor((start + j * st) * sr), sr * 0.05, u => { const w = r(), v = w - last; last = w; return 0.12 * v * Math.exp(-u * 70); });
}
// Verzerrte Gitarre: Quint-Akkord (Grundton + Quinte + Oktave) mit vielen Obertönen, hart begrenzt.
// 'wall': gehalten; 'chug': gedämpfte Anschläge mit Pausen, auf der Kick (wie im Breakdown) oder ohne Set in 16teln.
// Links und rechts leicht verschieden (gedoppelt).
function gtrBar(x, S, sr, a, e, f, mode, st, level, steps) {
  const stN = st * sr, on = steps || ev(1);
  for (let i = a; i < e; i++) {
    const t = i / sr, j = Math.floor((i - a) / stN); let last = -1; for (const s of on) if (s <= j) last = s;
    const ph = (last < 0 ? 1e9 : i - a - last * stN) / sr, env = mode === 'chug' ? (ph < 0.08 ? 1 : Math.exp(-(ph - 0.08) * 80)) : 1; let l = 0, q = 0;
    for (const [m, g] of [[1, 1], [1.5, 0.8], [2, 0.6]]) for (let h = 1; h <= 6; h++) { l += (g / h) * Math.sin(2 * Math.PI * f * m * h * t); q += (g / h) * Math.sin(2 * Math.PI * f * m * h * 1.002 * t + h); }
    // Verzerrung nach der Hüllkurve: gesättigt, bis der Chug abgedämpft wird (Gate), wie High-Gain
    const L = Math.tanh(4 * l * env), R = Math.tanh(4 * q * env); x[i] += 0.16 * level * (L + R) / 2; if (S) S[i] += 0.16 * level * (L - R) / 2;
  }
}
export const AM = [[45, 57, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 55, 59, 62]]; // Am F C G
export const CH = [[41, 53, 57, 60], [43, 55, 59, 62], [40, 52, 56, 59], [45, 57, 60, 64]]; // F G E Am
export const BR = [[50, 57, 62, 65], [50, 57, 62, 65], [52, 56, 59, 64], [52, 56, 59, 64]]; // Dm Dm E E
