// Was im Mix passiert: Schlagzeug-Muster, Low End, verzerrte Gitarren, Flächen und Synths, Becken, Stereobreite, Akkorde, Stimmung der Gitarren.
// Reine Funktionen auf Float32Array (Mono-Mix, auf Wunsch das Seitensignal (L−R)/2 für die Breite). Keine Stems: alles ist geschätzt
// und über viele Takte gemittelt, damit einzelne Fehlgriffe nicht zählen. Takt 1 liegt immer am Anfang der Datei (so wird aus Logic gebounct).
import { fft, chromaKit, NFFT, tempoOf, refineTempo, keyOf, energyOf, feelingOf, structureOf, peaksOf } from './audio.js';

/* ---------- Spektrum in Bändern ---------- */
const BANDS = { kick: [40, 110], body: [150, 350], crack: [1800, 6000], hat: [7000, 10500], sub: [30, 80], low: [80, 220], mid: [220, 2500], air: [5000, 10500], tone: [300, 4000], lm: [200, 800], up: [1000, 5000] };
const KEYS = Object.keys(BANDS), DRUM = ['kick', 'body', 'crack', 'hat'];
const SPEC_W = 480, SPEC_R = 48, SPEC_LO = 40;

/**
 * Kurzzeit-Spektrum (etwa 46 ms Fenster, 11,6 ms Schritt): pro Bild Energie (dB) je Band, für die Schlagzeug-Bänder
 * dazu der Zuwachs der Leistung gegenüber dem Fenster davor (Anschläge addieren sich so auch über einer Gitarrenwand),
 * Helligkeit (1–5 kHz gegen 200–800 Hz) und spektrale Flachheit bei 1–5 kHz (beides hoch bei verzerrten Gitarren),
 * Stabilität (gehaltene Töne) im Bereich 300–4000 Hz.
 * Dazu ein grobes Spektrogramm (48 Bänder logarithmisch, 480 Spalten, 0–255) für die Ansicht und den Coach.
 */
export function framesOf(x0, sr0) {
  // Bei 44,1/48 kHz auf die halbe Rate (Tiefpass 1-2-1): halb so viel Rechenzeit, gleiche Fenster wie in den Tests mit 22,05 kHz
  let x = x0, sr = sr0;
  if (sr0 > 30000) { const m = x0.length >> 1; x = new Float32Array(m); for (let i = 0; i < m; i++) x[i] = 0.25 * (x0[2 * i - 1] || 0) + 0.5 * x0[2 * i] + 0.25 * (x0[2 * i + 1] || 0); sr = sr0 / 2; }
  const N = 1024, hop = N >> 2, H = N >> 1, hz = sr / N, n = Math.max(0, Math.floor((x.length - N) / hop) + 1);
  const win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const rg = {}; for (const k of KEYS) { const [a, b] = BANDS[k], lo = Math.max(1, Math.round(a / hz)); rg[k] = [lo, Math.min(H - 1, Math.max(lo + 1, Math.round(b / hz)))]; }
  const E = {}, D = {}, P = {}; for (const k of KEYS) E[k] = new Float32Array(n); for (const k of DRUM) { D[k] = new Float32Array(n); P[k] = new Float64Array(4); }
  const flat = new Float32Array(n), brt = new Float32Array(n), stab = new Float32Array(n), [ta, tb] = rg.tone, tl = tb - ta + 1, [ua, ub] = rg.up, ul = ub - ua + 1;
  const nbins = k => rg[k][1] - rg[k][0] + 1, bOff = 10 * Math.log10(nbins('up') / nbins('lm'));
  // Spektrogramm: Zeile r umfasst die Bins zwischen zwei logarithmischen Grenzen (mindestens ein Bin)
  const fmax = Math.min(11000, sr * 0.47), rows = [];
  for (let r = 0; r < SPEC_R; r++) { const f0 = SPEC_LO * (fmax / SPEC_LO) ** (r / SPEC_R), f1 = SPEC_LO * (fmax / SPEC_LO) ** ((r + 1) / SPEC_R), a = Math.max(1, Math.round(f0 / hz)); rows.push([a, Math.max(a, Math.round(f1 / hz) - 1)]); }
  const acc = new Float64Array(SPEC_R * SPEC_W), cnt = new Float64Array(SPEC_W);
  const re = new Float64Array(N), im = new Float64Array(N), pw = new Float64Array(H), cur = new Float32Array(H);
  const ring = [0, 1, 2, 3].map(() => new Float32Array(tl)); let rp = 0;
  for (let f = 0; f < n; f++) {
    const o = f * hop; for (let i = 0; i < N; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; } fft(re, im);
    for (let k = 1; k < H; k++) { pw[k] = re[k] * re[k] + im[k] * im[k]; cur[k] = Math.log1p(10 * Math.sqrt(pw[k])); }
    for (const key of KEYS) { const [a, b] = rg[key]; let e = 0; for (let k = a; k <= b; k++) e += pw[k]; e /= b - a + 1; E[key][f] = 10 * Math.log10(e + 1e-12); if (P[key]) { const r = P[key]; D[key][f] = f >= 4 ? Math.max(0, e - r[f & 3]) : 0; r[f & 3] = e; } }
    let lg = 0, ar = 0; for (let k = ua; k <= ub; k++) { lg += Math.log(pw[k] + 1e-12); ar += pw[k]; } flat[f] = ar > 0 ? Math.exp(lg / ul) / (ar / ul) : 0;
    brt[f] = E.up[f] - E.lm[f] + bOff;
    // Stabilität: Ähnlichkeit des Spektrums mit dem vor vier Bildern (≈ 46 ms); gehaltene Töne liegen nahe 1
    const old = ring[rp]; let dot = 0, na = 0, nb = 0; for (let k = 0; k < tl; k++) { const v = cur[ta + k]; dot += v * old[k]; na += v * v; nb += old[k] * old[k]; old[k] = v; }
    rp = (rp + 1) & 3; stab[f] = f >= 4 && na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0;
    const c = Math.min(SPEC_W - 1, Math.floor((f / Math.max(1, n)) * SPEC_W)); cnt[c]++;
    for (let r = 0; r < SPEC_R; r++) { const [a, b] = rows[r]; let s = 0; for (let k = a; k <= b; k++) s += pw[k]; acc[r * SPEC_W + c] += s / (b - a + 1); }
  }
  let top = -200; const db = new Float32Array(SPEC_R * SPEC_W);
  for (let c = 0; c < SPEC_W; c++) for (let r = 0; r < SPEC_R; r++) { const i = r * SPEC_W + c, v = 10 * Math.log10(acc[i] / Math.max(1, cnt[c]) + 1e-12); db[i] = v; if (cnt[c] && v > top) top = v; }
  const spec = new Uint8Array(SPEC_R * SPEC_W); for (let i = 0; i < spec.length; i++) spec[i] = Math.max(0, Math.min(255, Math.round(((db[i] - (top - 70)) / 70) * 255)));
  return { n, hopT: hop / sr, off: N / 2 / sr, E, D, flat, brt, stab, spec, specW: SPEC_W, specR: SPEC_R, specHz: [SPEC_LO, fmax] };
}

/* ---------- Takte ---------- */
const pct = (a, p) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const bits = m => { let c = 0; for (; m; m &= m - 1) c++; return c; };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Schritte pro Takt: 16tel, bei 6/8 (zwei gefühlte Schläge) sechs 16tel je Schlag. */
export const stepsOf = bpb => bpb * (bpb === 2 ? 6 : 4);
// Grenzen für Flachheit und Helligkeit (verzerrt) und Stabilität (gehalten), an den Testklängen eingestellt
const FL0 = 0.02, FL1 = 0.08, BR0 = -35, BR1 = -18, ST0 = 0.6, ST1 = 0.92;

/**
 * Merkmale pro Takt. Schlagzeug: Bitmasken der 16tel mit Kick (k) und Snare (s), Zahl der Hi-Hat-Schläge (h).
 * Schichten 0–9 relativ zum Song: dr Schlagzeug, lo Low End (Bass, Sub, 808), gt verzerrte Gitarren, ck Stakkato der Gitarren (Chugs),
 * pd Flächen/Synths/Clean (tonal, gehalten),
 * hi Becken und Höhen, e Lautheit, w Stereobreite (nur mit Seitensignal). ch: Akkord pro Takt (siehe chordName), bs: tiefster Ton (MIDI, −1 unklar).
 */
export function barsOf(x, sr, F, bpm, bpb, side) {
  const bar = (60 / bpm) * bpb, S = stepsOf(bpb), st = bar / S, dur = x.length / sr, nb = Math.max(1, Math.round(dur / bar));
  // Bezug: der laute Pegel des Bands im Song (95. Perzentil der Leistung)
  const ref = k => pct(Array.from(F.E[k], v => 10 ** (v / 10)), 0.95) + 1e-12, nk = ref('kick'), nc = ref('crack'), nh = ref('hat');
  const at = (arr, t, nrm) => { const f = Math.round((t - F.off) / F.hopT); let m = 0; for (let i = f - 1; i <= f + 2; i++) if (i >= 0 && i < F.n && arr[i] > m) m = arr[i]; return m / nrm; };
  const K = [], Sn = [], Hh = [];
  for (let b = 0; b < nb; b++) for (let j = 0; j < S; j++) { const t = (b * S + j) * st; K.push(at(F.D.kick, t, nk)); Sn.push(at(F.D.crack, t, nc)); Hh.push(at(F.D.hat, t, nh)); }
  // Schwellen relativ zu den starken Schlägen im Song: Kick im tiefen Band, Snare als lautester Anschlag im Crack-Band,
  // Hi-Hats als typischer Anschlag im Hat-Band (das Snare-Rauschen füllt es mit, deshalb zählen Hats nur ohne Snare)
  const tk = Math.max(0.2, 0.35 * pct(K.filter(v => v > 0.1), 0.9)), ts = Math.max(0.2, 0.35 * pct(Sn, 0.97)), th = Math.max(0.1, 0.4 * pct(Hh.filter(v => v > 0.1), 0.5));
  const out = { S, k: [], s: [], h: [], dr: [], lo: [], gt: [], ck: [], pd: [], hi: [], e: [], w: side ? [] : null, ch: [], bs: [] };
  const raw = { lo: [], mid: [], md: [], hi: [], e: [], fl: [], br: [], sb: [], w: [] };
  const lowE = f => 10 * Math.log10(10 ** (F.E.sub[f] / 10) + 10 ** (F.E.low[f] / 10));
  for (let b = 0; b < nb; b++) {
    let km = 0, sm = 0, hc = 0;
    for (let j = 0; j < S; j++) { const i = b * S + j; if (K[i] >= tk) km |= 1 << j; if (Sn[i] >= ts) sm |= 1 << j; else if (Hh[i] >= th) hc++; }
    out.k.push(km); out.s.push(sm); out.h.push(hc);
    const fa = Math.max(0, Math.ceil((b * bar - F.off) / F.hopT)), fb = Math.min(F.n, Math.floor(((b + 1) * bar - F.off) / F.hopT));
    const fr = []; for (let f = fa; f < fb; f++) fr.push(f);
    raw.lo.push(pct(fr.map(lowE), 0.3)); const mids = fr.map(f => F.E.mid[f]); raw.md.push(pct(mids, 0.9) - pct(mids, 0.2)); raw.hi.push(pct(fr.map(f => F.E.air[f]), 0.5));
    // Klangfarbe zwischen den Schlägen messen (unteres Viertel), aber nur dort, wo die Mitten klingen (nicht in den Pausen zwischen Chugs)
    const loud = pct(mids, 0.9) - 15, fl = fr.filter(f => F.E.mid[f] >= loud); raw.mid.push(pct(fl.map(f => F.E.mid[f]), 0.5)); raw.fl.push(pct(fl.map(f => F.flat[f]), 0.25)); raw.br.push(pct(fl.map(f => F.brt[f]), 0.25)); raw.sb.push(pct(fr.map(f => F.stab[f]), 0.5));
    const a = Math.floor(b * bar * sr), e = Math.min(x.length, Math.floor((b + 1) * bar * sr)); let s = 0, q = 0, c = 0;
    for (let i = a; i < e; i += 4) { s += x[i] * x[i]; if (side) q += side[i] * side[i]; c++; }
    raw.e.push(10 * Math.log10(s / Math.max(1, c) + 1e-12)); raw.w.push(side && s > 0 ? Math.sqrt(q / s) : 0);
  }
  // relativ zum Song: die lautesten Takte einer Schicht = 9, 24 dB darunter = 0
  const rel = (A, span = 24) => { const top = pct(A, 0.95); return A.map(v => clamp((v - (top - span)) / span)); };
  const lo = rel(raw.lo), mid = rel(raw.mid), hi = rel(raw.hi), e = rel(raw.e, 30), d9 = v => Math.round(clamp(v) * 9);
  for (let b = 0; b < nb; b++) {
    const dist = clamp((raw.fl[b] - FL0) / (FL1 - FL0)) * clamp((raw.br[b] - BR0) / (BR1 - BR0)), hold = clamp((raw.sb[b] - ST0) / (ST1 - ST0)), hits = bits(out.k[b]) + bits(out.s[b]) + 0.5 * out.h[b];
    out.dr.push(d9(hits / (S / 2))); out.lo.push(d9(lo[b])); out.gt.push(d9(mid[b] * dist)); out.pd.push(d9(mid[b] * (1 - dist) * hold));
    // Stakkato: Mitten springen innerhalb des Takts stark (gedämpfte Chugs mit Pausen statt gehaltener Wand)
    out.ck.push(d9(dist * clamp((raw.md[b] - 8) / 14)));
    out.hi.push(d9(hi[b])); out.e.push(d9(e[b])); if (side) out.w.push(d9(raw.w[b] * 1.6));
  }
  return out;
}

/* ---------- Akkorde und Stimmung ---------- */
export const CHORD_NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'B', 'H'];
const EN_NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** Akkord-Code: Grundton 0–11 + 12·Art (0 Dur, 1 Moll, 2 Quint-/Powerchord), −1 unklar. */
export const chordName = c => (c < 0 ? '–' : CHORD_NOTE[c % 12] + ['', 'm', '5'][Math.floor(c / 12)]);
export function chordOf(ch) {
  const n = Math.hypot(...ch); if (!(n > 0)) return -1; const c = ch.map(v => v / n);
  let best = -1, bs = 0;
  for (let r = 0; r < 12; r++) for (const [q, iv] of [[0, 4], [1, 3]]) { const s = (c[r] + c[(r + iv) % 12] + c[(r + 7) % 12]) / Math.sqrt(3); if (s > bs) { bs = s; best = r + 12 * q; } }
  if (bs < 0.55) return -1;
  const r = best % 12, third = c[(r + (best >= 12 ? 3 : 4)) % 12], other = c[(r + (best >= 12 ? 4 : 3)) % 12];
  return third < 0.35 * c[r] && third < 1.6 * other + 0.05 ? r + 24 : best;
}
/**
 * Tiefster Ton pro Takt (Bass bzw. Grundton der Gitarren). Sechs Fenster je Takt; von denen, in denen tief unten etwas klingt,
 * zählt pro Frequenz der zweitkleinste Wert: Gehaltene Töne sind in jedem Fenster, Kick-Schläge nur in einigen. Dann harmonische Summe aus Grundton und sieben Obertönen
 * (der Grundton zählt halb, weil die Kick dort auch liegt) im Halbtonraster zwischen 38 und 200 Hz, mit Prüfung eine Oktave tiefer.
 * Rückgabe: MIDI-Nummer oder −1, wenn kein Ton deutlich herausragt.
 */
export function bassOf(x, sr, bpm, bpb, nb) {
  const bar = (60 / bpm) * bpb, NF = sr > 30000 ? 16384 : 8192, H = NF / 2, hz = sr / NF, K = Math.ceil(1650 / hz);
  const win = new Float64Array(NF), re = new Float64Array(NF), im = new Float64Array(NF), Q = Array.from({ length: 6 }, () => new Float64Array(K)), P = new Float64Array(K);
  for (let i = 0; i < NF; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (NF - 1));
  const at = f => { const k = f / hz, i = Math.floor(k), u = k - i; return (P[i] || 0) * (1 - u) + (P[i + 1] || 0) * u; };
  const W = [0.5, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4], hs = f => { let v = 0; for (let h = 0; h < 8; h++) v += W[h] * at(f * (h + 1)); return v; };
  const out = [], col = new Float64Array(6), R = new Float64Array(K), sw = Math.max(2, Math.round(8 / hz));
  for (let b = 0; b < nb; b++) {
    let ok = 0;
    for (let w = 0; w < 6; w++) {
      const o = Math.round((b + (w + 0.5) / 6) * bar * sr) - H; if (o < 0 || o + NF > x.length) continue;
      for (let i = 0; i < NF; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; } fft(re, im); const q = Q[ok++]; for (let k = 0; k < K; k++) q[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    }
    if (!ok) { out.push(-1); continue; }
    // nur Fenster, in denen tief unten etwas klingt (Chugs mit Pausen: die Pausen zählen nicht)
    const en = Q.slice(0, ok).map(q => { let e = 0; for (let k = 0; k < K; k++) e += q[k] * q[k]; return e; }), emax = Math.max(...en), use = [];
    en.forEach((e, w) => { if (e >= 0.1 * emax) use.push(w); });
    for (let k = 0; k < K; k++) { let n = 0; for (const w of use) col[n++] = Q[w][k]; const c = col.subarray(0, n).sort(); R[k] = c[Math.min(1, n - 1)]; }
    // weißen: gleitenden Mittelwert (±8 Hz) abziehen, es bleiben Tonlinien; der breite Sweep der Kick fällt weg
    for (let k = 0; k < K; k++) { let m = 0, c = 0; for (let j = Math.max(0, k - sw); j <= Math.min(K - 1, k + sw); j++) { m += R[j]; c++; } P[k] = Math.max(0, R[k] - m / c); }
    let bm = -1, bv = 0; const all = [];
    for (let m = 27; m <= 55; m++) { const f0 = 440 * 2 ** ((m - 69) / 12); let v = 0; for (const d of [-0.2, 0, 0.2]) v = Math.max(v, hs(f0 * 2 ** (d / 12))); all.push(v); if (v > bv) { bv = v; bm = m; } }
    // eine Oktave tiefer, wenn dort selbst ein Grundton liegt (nicht bloß Obertöne)
    if (bm - 12 >= 27) { const lv = all[bm - 12 - 27], f0 = 440 * 2 ** ((bm - 12 - 69) / 12); if (lv > 0.8 * bv && at(f0) > 0.3 * at(2 * f0)) { bm -= 12; bv = lv; } }
    // Powerchord: Die Quinte hat eine eigene Obertonreihe und gewinnt manchmal. Klingt eine Quinte tiefer Grundton oder Oktave, ist das der Grundton.
    if (bm - 7 >= 27) { const lv = all[bm - 7 - 27], f5 = 440 * 2 ** ((bm - 7 - 69) / 12), fm = 440 * 2 ** ((bm - 69) / 12); if (lv > 0.7 * bv && at(f5) + at(2 * f5) > 0.5 * at(fm)) { bm -= 7; bv = lv; } }
    // Gegenprobe: Ein Grundton hat seine Quinte. Fehlt sie, ist aber die Quarte darüber stark, war der Kandidat nur deren Quinte (eine Oktave tiefer).
    const pcv = pc => { let v = 0; for (let m = 28; m <= 67; m++) if (m % 12 === pc) v += at(440 * 2 ** ((m - 69) / 12)); return v; }, r = bm % 12;
    if (bm + 5 <= 55 && pcv((r + 7) % 12) < 0.3 * pcv(r) && pcv((r + 5) % 12) > 0.5 * pcv(r)) { bm += 5; bv = all[bm - 27]; }
    const med = pct(all, 0.5); out.push(bv > 1.6 * med ? bm : -1);
  }
  return out;
}

/**
 * Akkord pro Takt: Grundton aus dem Bass, Dur oder Moll aus dem Chroma (vier Fenster je Takt). In Takten mit verzerrten Gitarren
 * ist es meist ein Powerchord (Grundton + Quinte), und die Obertöne der Verzerrung täuschen eine Terz vor: dort steht „5“.
 */
export function chordsOf(x, sr, bpm, bpb, nb, bass = null, gt = null) {
  const add = chromaKit(sr), bar = (60 / bpm) * bpb, out = [];
  for (let b = 0; b < nb; b++) {
    const ch = new Float64Array(12);
    for (const f of [0.125, 0.375, 0.625, 0.875]) { const o = Math.round((b + f) * bar * sr) - NFFT / 2; if (o >= 0 && o + NFFT <= x.length) add(x, o, ch); }
    const tri = chordOf(Array.from(ch)), r = bass && bass[b] >= 0 ? bass[b] % 12 : -1, dist = gt && gt[b] >= 5;
    // verzerrt und ohne klaren Grundton: lieber offen lassen als raten (das Chroma liest Powerchords oft falsch)
    if (r < 0) { out.push(tri < 0 || dist ? -1 : tri); continue; }
    if (dist) { out.push(r + 24); continue; }
    const n = Math.max(...ch) || 1, mi = ch[(r + 3) % 12] / n, ma = ch[(r + 4) % 12] / n, q = ch[(r + 7) % 12] / n;
    // Der Bass liegt auf einem Akkordton, der nicht der Grundton ist (Umkehrung): dann gilt das Chroma
    if (tri >= 0 && tri % 12 !== r && Math.max(mi, ma) < 0.3 && ch[r] / n < 0.5) { out.push(tri); continue; }
    out.push(Math.max(mi, ma) < 0.25 ? (q > 0.3 ? r + 24 : tri) : r + (mi > ma ? 12 : 0));
  }
  return out;
}
const TUNE = { 28: 'Drop E (8 Saiten)', 29: 'Drop F (8 Saiten)', 30: 'F# (8 Saiten)', 31: 'Drop G', 32: 'Drop G#', 33: 'Drop A', 34: 'Drop A#', 35: 'Drop B oder B-Standard', 36: 'Drop C', 37: 'Drop C#', 38: 'Drop D oder D-Standard', 39: 'Eb-Standard', 40: 'Standard E' };
/**
 * Tiefster Riff-Ton: der tiefste Ton unter den Takten mit verzerrten Gitarren, der in mindestens jedem siebten davon vorkommt.
 * Takte mit Chugs genau auf der Kick fehlen in M.bs (−1): Dort überdeckt die Kick den Grundton.
 * Bei Metal ist das meist die leere tiefste Saite, also die Stimmung. Ohne Gitarren-Takte: null.
 */
export function tuneOf(M) {
  const notes = M.bs.filter((m, b) => m >= 0 && m <= 45 && M.gt[b] >= 4); if (notes.length < 2) return null;
  const cnt = {}; for (const m of notes) cnt[m] = (cnt[m] || 0) + 1;
  const need = Math.max(2, Math.ceil(notes.length / 7)), midi = Math.min(...Object.keys(cnt).map(Number).filter(m => cnt[m] >= need));
  if (!isFinite(midi)) return null;
  return { hz: +(440 * 2 ** ((midi - 69) / 12)).toFixed(1), midi, note: EN_NOTE[midi % 12] + (Math.floor(midi / 12) - 1), tune: TUNE[midi] || '', share: +(cnt[midi] / notes.length).toFixed(2) };
}

/* ---------- Abschnitte beschreiben ---------- */
const avg = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
export const FEEL = { half: 'Half-Time', straight: 'Backbeat', double: 'Double-Time', blast: 'Blastbeat', sparse: 'Drums sparsam', none: 'ohne Drums', mixed: 'wechselnde Drums' };
/** Akkordfolge eines Abschnitts: gleiche Takte zusammengefasst, wiederkehrende Folge nur einmal. */
export function progression(codes) {
  const c = codes.filter(v => v >= 0); if (c.length < 2) return c.length ? chordName(c[0]) : '';
  for (const p of [1, 2, 3, 4, 6, 8]) { if (p * 2 > codes.length) break; let ok = 0, n = 0; for (let i = p; i < codes.length; i++) { if (codes[i] < 0 || codes[i - p] < 0) continue; n++; if (codes[i] === codes[i - p]) ok++; } if (n && ok / n >= 0.75) return seq(codes.slice(0, p)) + (p < codes.length ? ' (Schleife)' : ''); }
  return seq(codes.slice(0, 8)) + (codes.length > 8 ? ' …' : '');
}
const seq = codes => { const o = []; for (const c of codes) { const nm = chordName(c); if (o.length && o[o.length - 1].n === nm) o[o.length - 1].k++; else o.push({ n: nm, k: 1 }); } return o.map(x => x.n + (x.k > 1 ? ` (${x.k})` : '')).join(' – '); };

/**
 * Pro Abschnitt: Drum-Feel, Kick, Hats, Schichten (0–9), Breite, Akkordfolge, Ereignisse (Riser davor, Stop, Fill, Drop) und Schlagworte.
 * struct: [{a, b, label}] in Sekunden. Passt das Tempo nicht mehr zum Raster der Analyse (½ oder ×2 von Hand), gibt es nichts.
 */
export function describe(M, struct, bpm, bpb) {
  if (!M || !struct || (M.bpm && Math.abs(M.bpm - bpm) > 0.01) || (M.bpb && M.bpb !== bpb)) return [];
  const bar = (60 / bpm) * bpb, S = M.S, nb = M.e.length, four = S === 16;
  return struct.map((g, j) => {
    const b0 = Math.max(0, Math.min(nb, Math.round(g.a / bar))), b1 = Math.max(b0 + 1, Math.min(nb, Math.round(g.b / bar))), B = []; for (let b = b0; b < b1; b++) B.push(b);
    const L = k => (M[k] ? avg(B.map(b => M[k][b])) : null), dB = B.filter(b => bits(M.k[b]) + bits(M.s[b]) >= 2);
    const rate = (k, i) => (dB.length ? dB.filter(b => M[k][b] & (1 << i)).length / dB.length : 0);
    const rs = Array.from({ length: S }, (_, i) => rate('s', i)), rk = Array.from({ length: S }, (_, i) => rate('k', i));
    const kick = dB.length ? avg(dB.map(b => bits(M.k[b]))) : 0, hats = avg(B.map(b => M.h[b])), share = dB.length / B.length;
    let feel = 'none';
    if (share >= 0.3) {
      if (!four) feel = avg(rs) > 0.15 ? 'mixed' : 'sparse';
      else {
        const b24 = (rs[4] + rs[12]) / 2, b3 = rs[8], off8 = (rs[2] + rs[6] + rs[10] + rs[14]) / 4, all8 = avg([0, 2, 4, 6, 8, 10, 12, 14].map(i => rs[i])), k8 = avg([0, 2, 4, 6, 8, 10, 12, 14].map(i => rk[i]));
        feel = all8 > 0.6 && k8 > 0.6 ? 'blast' : off8 > 0.5 && off8 > 1.5 * b24 ? 'double' : b24 > 0.45 && b24 > 1.5 * b3 ? 'straight' : b3 > 0.45 && b24 < 0.6 * b3 ? 'half' : avg(rs) < 0.12 ? 'sparse' : 'mixed';
      }
    }
    const lay = { dr: L('dr'), lo: L('lo'), gt: L('gt'), ck: L('ck'), pd: L('pd'), hi: L('hi'), e: L('e'), w: L('w') };
    // Kick neben dem Viertel-Raster (Synkopen), typisch für Breakdowns mit Chugs
    const sync = four && dB.length ? avg(dB.map(b => { const k = M.k[b], n = bits(k); return n ? bits(k & ~0x1111) / n : 0; })) : 0;
    const ev = [];
    if (j > 0) {
      const p1 = b0 - 1, p2 = b0 - 2, p3 = b0 - 3;
      // Riser: Höhen steigen über die letzten drei Takte deutlich an, ohne leiser zu werden
      if (p3 >= 0 && M.hi[p1] >= M.hi[p2] && M.hi[p2] >= M.hi[p3] && M.hi[p1] - M.hi[p3] >= 3 && M.e[p1] >= M.e[p3]) ev.push('Riser davor');
      if (p1 >= 0 && M.e[b0] - M.e[p1] >= 3) ev.push('Drop');
      else if (p1 >= 0 && M.e[p1] <= 2 && lay.e >= 5) ev.push('Pause davor');
    }
    const me = pct(B.map(b => M.e[b]), 0.5), stops = B.filter(b => b > b0 && b < b1 - 1 && M.e[b] <= me - 4);
    if (stops.length) ev.push(`Stop in Takt ${stops.slice(0, 3).map(b => b + 1).join(', ')}`);
    if (dB.length >= 3) { const hm = pct(dB.map(b => bits(M.k[b]) + bits(M.s[b])), 0.5), lb = b1 - 1, lh = bits(M.k[lb]) + bits(M.s[lb]); if (lh >= 6 && lh >= 1.7 * hm) ev.push('Fill am Ende'); }
    // Breakdown: langsam gefühlt (Half-Time, sparsam), Gitarren in Chugs mit Pausen, Kick neben dem Viertel-Raster, kaum Hats
    const breakdown = (feel === 'half' || feel === 'sparse' || feel === 'mixed') && lay.gt >= 4 && lay.ck >= 4 && lay.lo >= 4 && sync >= 0.25 && hats < S * 0.35;
    const tags = [];
    if (feel !== 'none') tags.push(FEEL[feel]); else tags.push('ohne Drums');
    if (feel !== 'none' && kick >= S * 0.6) tags.push('Double-Bass');
    if (feel !== 'none' && hats >= S * 0.7) tags.push('Hi-Hats in 16teln'); else if (feel !== 'none' && hats >= S * 0.35) tags.push('Hi-Hats in 8teln');
    if (lay.hi >= 6 && hats < S * 0.35 && feel !== 'none') tags.push('Becken offen');
    if (breakdown) tags.push('Chugs auf der Kick');
    if (lay.gt >= 3 && lay.ck >= 4) { if (!breakdown) tags.push('Gitarren in Stakkato'); } else if (lay.gt >= 5) tags.push('Gitarrenwand'); else if (lay.gt >= 3) tags.push('Gitarren');
    if (lay.pd >= 4) tags.push('Fläche/Synth');
    if (lay.lo >= 6 && lay.gt < 3) tags.push('Sub/808'); else if (lay.lo >= 6) tags.push('viel Low End');
    if (lay.w != null) { if (lay.w >= 6) tags.push('sehr breit'); else if (lay.w >= 4) tags.push('breit'); else if (lay.w <= 1) tags.push('eher mono'); }
    return { j, b0, b1, feel, kick: +kick.toFixed(1), hats: +hats.toFixed(1), sync: +sync.toFixed(2), lay, chords: progression(B.map(b => M.ch[b] ?? -1)), ev, breakdown, tags };
  });
}

/** Ein Satz pro Abschnitt, für Oberfläche und Coach. */
export const sentence = d => [d.tags.join(', '), d.chords ? `Akkorde ${d.chords}` : '', d.ev.join(', ')].filter(Boolean).join(' · ');

/** Song im Ganzen: was durchgehend da ist, was wechselt. */
export function overview(D, M, tune) {
  if (!D.length) return [];
  const n = D.length, cnt = f => D.filter(f).length, o = [];
  const g = cnt(d => d.lay.gt >= 3), p = cnt(d => d.lay.pd >= 4), dr = cnt(d => d.feel !== 'none');
  o.push(g === 0 ? 'Keine verzerrten Gitarren erkannt.' : `Verzerrte Gitarren in ${g} von ${n} Abschnitten.`);
  if (p) o.push(`Flächen, Synths oder Clean-Parts deutlich in ${p} von ${n} Abschnitten.`);
  if (tune) o.push(`Tiefster Riff-Ton etwa ${tune.note} (${tune.hz} Hz)${tune.tune ? `, klingt nach ${tune.tune}` : ''}.`);
  const feels = [...new Set(D.filter(d => d.feel !== 'none').map(d => FEEL[d.feel]))]; if (feels.length) o.push(`Drums: ${feels.join(', ')}${dr < n ? `; ${n - dr} Abschnitt${n - dr > 1 ? 'e' : ''} ohne Drums` : ''}.`);
  if (M && M.w) { const w = avg(M.w); o.push(w >= 5 ? 'Insgesamt sehr breites Stereobild.' : w >= 3 ? 'Breites Stereobild.' : 'Eher schmales Stereobild.'); }
  return o;
}

/** Merkmale pro Takt für die Formerkennung (0–1): Klangfarbe und Schlagzeug-Feel ergänzen die Akkorde. */
export function timbre(M) {
  const T = M.e.map((_, b) => [M.dr[b] / 9, M.lo[b] / 9, M.gt[b] / 9, M.ck[b] / 9, M.pd[b] / 9, M.hi[b] / 9, (M.s[b] & 0x1010 ? 1 : 0), (M.s[b] & 0x0100 ? 1 : 0)]);
  // Gewichte: Stakkato gegen gehaltene Gitarren und offene Becken trennen Refrain und Breakdown, die beide Half-Time sein können
  T.w = [1, 1, 1, 2.5, 1, 1.5, 1, 1];
  return T;
}

/** Namen mit dem Wissen über die Instrumente schärfen: Breakdown erkennen, Anfang ohne Drums als Intro. */
export function relabel(struct, D) {
  if (!struct) return struct;
  return struct.map((g, j) => {
    const d = D[j]; if (!d) return g;
    if (g.label !== 'Refrain' && d.breakdown && j > 0) return { ...g, label: 'Breakdown' };
    if (j === 0 && d.feel === 'none' && g.label === 'Strophe' && struct.length > 2) return { ...g, label: 'Intro' };
    return g;
  });
}

/**
 * Alles auf einmal, für den Worker. step(name) meldet den Fortschritt: tempo, key, energy, drums, layers, chords, form, wave.
 * side: Seitensignal (L−R)/2 für die Stereobreite, optional. bpm: festes Tempo (nach ½ oder ×2 von Hand), sonst gemessen.
 */
export function analyzeAll(x, sr, bpb = 4, onStep = null, side = null, fixBpm = 0) {
  const step = typeof onStep === 'function' ? onStep : () => {};
  step('tempo'); let bpm = fixBpm > 0 ? fixBpm : Math.round(tempoOf(x, sr)); if (bpm && !fixBpm) bpm = refineTempo(x, sr, bpm);
  step('key'); const k = keyOf(x, sr);
  step('energy'); const en = energyOf(x, sr, 96);
  step('drums'); const F = framesOf(x, sr);
  step('layers'); const M = bpm ? barsOf(x, sr, F, bpm, bpb, side) : null; if (M) { M.bpm = bpm; M.bpb = bpb; }
  step('chords'); let tune = null; if (M) { M.bs = bassOf(x, sr, bpm, bpb, M.e.length).map((m, b) => (M.ck[b] >= 5 ? -1 : m)); M.ch = chordsOf(x, sr, bpm, bpb, M.e.length, M.bs, M.gt); tune = tuneOf(M); }
  step('form'); let struct = null; try { struct = bpm ? structureOf(x, sr, bpm, bpb, 0, M ? timbre(M) : null) : null; } catch (err) { struct = null; }
  if (struct && M) struct = relabel(struct, describe(M, struct, bpm, bpb));
  step('wave'); const dur = x.length / sr;
  return {
    dur, bpm, t0: 0, keyName: k.name, mode: k.mode, alt: k.alt, conf: k.conf, energy: en.v, loud: en.loud, range: en.range, segs: en.segs,
    feeling: feelingOf(bpm, k.mode, en.range), struct, mix: M, tune, peaks: Array.from(peaksOf(x, 600), v => Math.round(v * 100)),
    spec: F.spec, specHz: F.specHz, detail: peaksOf(x, Math.min(48000, Math.ceil(dur * 60))),
  };
}
