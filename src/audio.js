// Audioanalyse – reine Funktionen auf einem Mono-Float32Array (x) mit Abtastrate sr.
// Läuft im Browser (nach decodeAudioData) und in Node (Tests mit synthetischem Audio).

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < h; j++) {
        const p = i + j, q = p + h, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

/** Onset-Hüllkurve mit 200 Bildern pro Sekunde: Anstiege in zwei Bändern, gegen den gleitenden Mittelwert, geglättet. */
function onsets(x, sr) {
  const hop = Math.round(sr / 200), fps = sr / hop, N = Math.floor((x.length - 1) / hop); if (N < 8) return { o3: new Float32Array(0), fps, N: 0 };
  const eh = new Float32Array(N), el = new Float32Array(N);
  for (let i = 0; i < N; i++) { let s = 0, l = 0; const o = i * hop; for (let j = 1; j <= hop; j++) { const a = x[o + j], v = a - 0.97 * x[o + j - 1]; s += v * v; l += a * a; } eh[i] = Math.log(1 + (1e3 * s) / hop); el[i] = Math.log(1 + (1e3 * l) / hop); }
  const on = new Float32Array(N); for (let i = 1; i < N; i++) { const d = eh[i] - eh[i - 1], e = el[i] - el[i - 1]; on[i] = (d > 0 ? d : 0) + (e > 0 ? e : 0); }
  const W = Math.round(fps * 0.5); let acc = 0; const o2 = new Float32Array(N);
  for (let i = 0; i < N; i++) { acc += on[i]; if (i >= W) acc -= on[i - W]; o2[i] = Math.max(0, on[i] - acc / Math.min(i + 1, W)); }
  const o3 = new Float32Array(N); for (let i = 2; i < N - 2; i++) o3[i] = (o2[i - 2] + 2 * o2[i - 1] + 3 * o2[i] + 2 * o2[i + 1] + o2[i + 2]) / 9;
  return { o3, fps, N };
}

/** Tempo in BPM: Onset-Hüllkurve (zwei Bänder) → Autokorrelation mit Prior um 120 BPM. */
export function tempoOf(x, sr) {
  const { o3, fps, N } = onsets(x, sr); if (N < fps * 4) return 0;
  const lo = Math.floor((fps * 60) / 220), hi = Math.ceil((fps * 60) / 55), ac = new Float64Array(2 * hi + 2);
  for (let L = lo; L <= 2 * hi + 1 && L < N; L++) { let s = 0; for (let i = L; i < N; i++) s += o3[i] * o3[i - L]; ac[L] = s / (N - L); }
  const sc = new Float64Array(hi + 2); let best = -1, bl = lo;
  for (let L = lo; L <= hi; L++) { const bpm = (60 * fps) / L, w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2)); sc[L] = (ac[L] + 0.5 * (ac[2 * L] || 0)) * w; if (sc[L] > best) { best = sc[L]; bl = L; } }
  let L = bl; if (bl > lo && bl < hi) { const a = sc[bl - 1], b = sc[bl], c = sc[bl + 1], den = a - 2 * b + c; if (den < 0) L += (0.5 * (a - c)) / den; }
  return (60 * fps) / L;
}

/* Chroma-Hilfen (Tonhöhenklassen-Energie) */
const NFFT = 8192;
function chromaKit(sr) {
  const win = new Float64Array(NFFT), pc = new Int8Array(NFFT / 2);
  for (let i = 0; i < NFFT; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (NFFT - 1));
  for (let k = 0; k < NFFT / 2; k++) { const f = (k * sr) / NFFT; pc[k] = f < 100 || f > 2200 ? -1 : ((Math.round(12 * Math.log2(f / 440)) + 69) % 12 + 12) % 12; }
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  return (x, o, ch) => { for (let i = 0; i < NFFT; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; } fft(re, im); for (let k = 1; k < NFFT / 2; k++) if (pc[k] >= 0) ch[pc[k]] += Math.hypot(re[k], im[k]); };
}

const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export const NOTE = ['C', 'Cis', 'D', 'Es', 'E', 'F', 'Fis', 'G', 'As', 'A', 'B', 'H'];

/** Tonart nach Krumhansl-Schmuckler, deutsche Schreibweise (a-Moll, C-Dur). */
export function keyOf(x, sr) {
  const add = chromaKit(sr), ch = new Float64Array(12), step = Math.max(NFFT, Math.floor((x.length - NFFT) / 240));
  for (let o = 0; o + NFFT <= x.length; o += step) add(x, o, ch);
  const corr = (p, t) => { let mx = 0, mp = 0; for (let i = 0; i < 12; i++) { mx += ch[(i + t) % 12]; mp += p[i]; } mx /= 12; mp /= 12; let n = 0, dx = 0, dp = 0; for (let i = 0; i < 12; i++) { const a = ch[(i + t) % 12] - mx, b = p[i] - mp; n += a * b; dx += a * a; dp += b * b; } return n / Math.sqrt(dx * dp || 1); };
  const r = []; for (let t = 0; t < 12; t++) { r.push({ t, m: 'Dur', r: corr(MAJ, t) }); r.push({ t, m: 'Moll', r: corr(MIN, t) }); }
  r.sort((a, b) => b.r - a.r);
  const nm = k => (k.m === 'Dur' ? NOTE[k.t] + '-Dur' : NOTE[k.t].toLowerCase() + '-Moll'); const gap = r[0].r - r[1].r;
  return { name: nm(r[0]), mode: r[0].m, alt: nm(r[1]), conf: gap > 0.08 ? 'hoch' : gap > 0.03 ? 'mittel' : 'gering' };
}

/** Energieverlauf in B Balken (0..1), laute Passagen, Dynamik-Spanne in dB. */
export function energyOf(x, sr, B) {
  const len = Math.floor(x.length / B), db = [];
  for (let b = 0; b < B; b++) { let s = 0, c = 0; const o = b * len; for (let i = 0; i < len; i += 4) { const v = x[o + i]; s += v * v; c++; } db.push(10 * Math.log10(s / Math.max(c, 1) + 1e-10)); }
  const mx = Math.max(...db), v = db.map(d => Math.max(0.02, Math.min(1, (d - (mx - 30)) / 30)));
  const sm = db.map((d, i) => (db[Math.max(0, i - 1)] + d + db[Math.min(B - 1, i + 1)]) / 3); // geglättet, damit Schlagzeug-Spitzen keine Lücken reißen
  const act = db.filter(d => d > mx - 45).sort((a, b) => a - b);
  const q = p => (act.length ? act[Math.min(act.length - 1, Math.floor(act.length * p))] : 0);
  const thr = q(0.7), loud = sm.map(d => d >= thr && d > mx - 45), segs = []; let st = -1;
  loud.forEach((l, i) => { if (l && st < 0) st = i; if (st >= 0 && (!l || i === B - 1)) { const e = l ? i + 1 : i; if (e - st >= 3) segs.push([(st * len) / sr, (e * len) / sr]); st = -1; } });
  return { v: v.map(n => Math.round(n * 100) / 100), loud, range: Math.round(q(0.9) - q(0.2)), segs };
}

export function feelingOf(bpm, mode, range) {
  const t = bpm < 88 ? 0 : bpm < 122 ? 1 : 2;
  const T = mode === 'Moll' ? ['melancholisch, nachdenklich, nah', 'sehnsüchtig, getragen, bittersüß', 'drängend, unruhig, kraftvoll-düster'] : ['warm, ruhig, hoffnungsvoll', 'offen, groovend, zuversichtlich', 'euphorisch, treibend, hymnisch'];
  return T[t] + (range >= 9 ? ' – mit deutlichem Aufbau zwischen leisen und lauten Teilen' : ' – mit recht gleichmäßiger Energie');
}

/* ---------- Struktur ---------- */
const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);

/**
 * Abschnitte der Aufnahme finden: Takt-Merkmale (Chroma + Lautheit) → Selbstähnlichkeit →
 * Neuheitskurve (Schachbrett-Kern) → Grenzen → Gruppen gleicher Abschnitte → Namen.
 * Rückgabe: [{a, b, cl, label}] mit Zeiten in Sekunden, oder null bei zu kurzer Aufnahme.
 */
export function structureOf(x, sr, bpm, bpb, start) {
  const bar = (60 / bpm) * bpb; if (!(bar > 0)) return null;
  const w = Math.round(sr * 0.05), nw = Math.floor(x.length / w), db = new Float32Array(nw); let mx = -200;
  for (let i = 0; i < nw; i++) { let s = 0; for (let j = 0; j < w; j += 4) { const v = x[i * w + j]; s += v * v; } db[i] = 10 * Math.log10(s / (w / 4) + 1e-10); if (db[i] > mx) mx = db[i]; }
  let st = 0; while (st < nw && db[st] < mx - 35) st++;
  const t0 = start != null && start >= 0 ? start : (st * w) / sr, nb = Math.floor((x.length / sr - t0) / bar); if (nb < 8) return null;
  const add = chromaKit(sr), C = [], E = [];
  for (let b = 0; b < nb; b++) {
    const ch = new Float64Array(12);
    for (const f of [0.125, 0.375, 0.625, 0.875]) { const o = Math.round((t0 + (b + f) * bar) * sr) - NFFT / 2; if (o >= 0 && o + NFFT <= x.length) add(x, o, ch); }
    const nrm = Math.hypot(...ch) || 1; C.push(Array.from(ch, v => v / nrm));
    const a = Math.round((t0 + b * bar) * sr), e = Math.min(x.length, Math.round((t0 + (b + 1) * bar) * sr)); let s = 0, c = 0;
    for (let i = a; i < e; i += 8) { s += x[i] * x[i]; c++; } E.push(10 * Math.log10(s / Math.max(c, 1) + 1e-10));
  }
  // Chroma um den Song-Mittelwert zentrieren: gemeinsame Tonart-Töne zählen nicht mehr, Akkordfolgen unterscheiden sich deutlicher
  const mc = Array.from({ length: 12 }, (_, k) => mean(C.map(c => c[k])));
  C.forEach((c, i) => { const d = c.map((v, k) => v - mc[k]), n = Math.hypot(...d) || 1; C[i] = d.map(v => v / n); });
  const S = Array.from({ length: nb }, () => new Float32Array(nb));
  for (let i = 0; i < nb; i++) for (let j = i; j < nb; j++) { let d = 0; for (let k = 0; k < 12; k++) d += C[i][k] * C[j][k]; S[i][j] = S[j][i] = 0.75 * d + 0.25 * Math.max(0, 1 - Math.abs(E[i] - E[j]) / 12); }
  // Neuheit: Unterschied der mittleren Merkmale der K Takte davor und danach (Akkordfolge + Lautheit)
  const K = 4, nov = new Float32Array(nb + 3);
  const avg = (a, b) => { const f = new Array(12).fill(0); for (let i = a; i < b; i++) for (let k = 0; k < 12; k++) f[k] += C[i][k]; const n = Math.hypot(...f) || 1; return f.map(v => v / n); };
  for (let i = K; i <= nb - K; i++) { const p = avg(i - K, i), q = avg(i, i + K); let d = 0; for (let k = 0; k < 12; k++) d += p[k] * q[k]; nov[i] = 1 - d + 0.5 * Math.min(1, Math.abs(mean(E.slice(i - K, i)) - mean(E.slice(i, i + K))) / 6); }
  // Spitzen der Neuheitskurve: lokale Maxima mit genug Prominenz (Höhe über dem höheren der beiden Täler)
  const inner = Array.from(nov.slice(K, nb - K + 1)).sort((a, b) => a - b), med = inner[Math.floor(inner.length / 2)] || 0, top = inner[inner.length - 1] || 0, cand = [];
  for (let i = K; i <= nb - K; i++) {
    if (!(nov[i] >= nov[i - 1] && nov[i] > nov[i + 1]) || nov[i] <= 1.1 * med || nov[i] <= 0.05 * top) continue;
    let l = Infinity, r = Infinity; // kein Tal auf einer Seite (Rand) → nur die andere Seite zählt
    for (let j = i - 1; j >= K && nov[j] <= nov[i]; j--) l = Math.min(l, nov[j]);
    for (let j = i + 1; j <= nb - K && nov[j] <= nov[i]; j++) r = Math.min(r, nov[j]);
    const valley = [l, r].filter(isFinite); if (nov[i] - (valley.length ? Math.max(...valley) : 0) >= 0.15 * top) cand.push(i);
  }
  cand.sort((a, b) => nov[b] - nov[a]); const bd = []; for (const c of cand) if (bd.every(b => Math.abs(b - c) >= 3)) bd.push(c); bd.sort((a, b) => a - b);
  // Musikalische Annahme: Abschnitte sind meist Vielfache von 2 bzw. 4 Takten – Grenzen um ±1 Takt einrasten
  for (let i = 0, prev = 0; i < bd.length; i++) { const L = bd[i] - prev; if (L % 4 === 1 && L > 4) bd[i]--; else if (L % 4 === 3) bd[i]++; prev = bd[i]; }
  const edges = [0, ...bd.filter((b, i, a) => b > 0 && b < nb && b !== a[i - 1]), nb]; let segs = [];
  for (let i = 0; i < edges.length - 1; i++) segs.push({ a: edges[i], b: edges[i + 1] });
  segs.forEach(g => { g.e = mean(E.slice(g.a, g.b)); });
  // Ähnlichkeit zweier Abschnitte: Takt für Takt verglichen (gleiche Akkordfolge) + mittlere Klangfarbe
  segs.forEach(g => { g.f = avg(g.a, g.b); });
  const sim = (p, q) => { const L = Math.min(p.b - p.a, q.b - q.a); let s = 0; for (let k = 0; k < L; k++) s += S[p.a + k][q.a + k]; let d = 0; for (let k = 0; k < 12; k++) d += p.f[k] * q.f[k]; return 0.5 * (s / L) + 0.5 * (0.75 * d + 0.25 * Math.max(0, 1 - Math.abs(p.e - q.e) / 12)); };
  const pairs = []; for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) pairs.push(sim(segs[i], segs[j]));
  // Schwelle in der größten Lücke der Ähnlichkeitswerte (zwischen „gleich“ und „anders“)
  const sv = pairs.filter(v => v > 0.4).sort((a, b) => b - a); let thr = 0.85, gap = 0;
  for (let i = 0; i < sv.length - 1; i++) { const g = sv[i] - sv[i + 1]; if (g > gap && sv[i] >= 0.7) { gap = g; thr = (sv[i] + sv[i + 1]) / 2; } }
  thr = Math.min(0.92, Math.max(0.7, thr));
  const cl = [];
  segs.forEach((g, i) => { let best = -1, bs = 0; cl.forEach((c, ci) => { const s = mean(c.map(j => sim(segs[j], g))); if (s > bs) { bs = s; best = ci; } }); if (best >= 0 && bs >= thr) { cl[best].push(i); g.cl = best; } else { g.cl = cl.length; cl.push([i]); } });
  // benachbarte Abschnitte derselben Gruppe zusammenfassen
  segs = segs.reduce((o, g) => { const p = o[o.length - 1]; if (p && p.cl === g.cl) { p.e = (p.e * (p.b - p.a) + g.e * (g.b - g.a)) / (g.b - p.a); p.b = g.b; } else o.push({ ...g }); return o; }, []);
  labelSegments(segs);
  return segs.map((g, i) => ({ a: i === 0 ? 0 : +(t0 + g.a * bar).toFixed(2), b: +(t0 + g.b * bar).toFixed(2), cl: g.cl, label: g.label }));
}

/** Gruppen benennen: lauteste wiederkehrende = Refrain, früheste andere wiederkehrende = Strophe usw. */
export function labelSegments(segs) {
  const n = segs.length, groups = {}; segs.forEach((g, i) => (groups[g.cl] = groups[g.cl] || []).push(i));
  const edgeOnly = ix => n > 2 && ix.every(i => i === 0 || i === n - 1); // gleiches Intro und Outro ist keine Strophe
  const rep = Object.entries(groups).filter(([, ix]) => ix.length >= 2 && !edgeOnly(ix)).map(([c, ix]) => ({ c: +c, ix, e: mean(ix.map(i => segs[i].e)) }));
  const chorus = rep.slice().sort((a, b) => b.e - a.e)[0];
  const rest = rep.filter(r => r !== chorus).sort((a, b) => a.ix[0] - b.ix[0]);
  const verse = rest[0], pre = chorus && rest.slice(1).find(r => r.ix.every(i => segs[i + 1] && segs[i + 1].cl === chorus.c));
  const end = segs.length ? segs[n - 1].b : 0; let bridge = false;
  segs.forEach((g, i) => {
    if (chorus && g.cl === chorus.c) g.label = 'Refrain';
    else if (pre && g.cl === pre.c) g.label = 'Pre-Chorus';
    else if (verse && g.cl === verse.c) g.label = 'Strophe';
    else if (i === 0 && n > 2) g.label = 'Intro';
    else if (i === n - 1 && n > 2) g.label = 'Outro';
    else if (!bridge && chorus && g.a >= end * 0.4) { g.label = 'Bridge'; bridge = true; }
    else g.label = rep.length ? 'Strophe' : 'Teil';
  });
}

export const LABELS = ['Intro', 'Strophe', 'Pre-Chorus', 'Refrain', 'Post-Chorus', 'Bridge', 'Breakdown', 'Solo', 'Outro', 'Teil'];
const INSTR = new Set(['Intro', 'Outro', 'Solo']);

/** Abschnittsnamen mit Nummern (Strophe 1, Strophe 2 …; Teil 1, Teil 2 …). */
export function numbered(segs) {
  const n = {}; const tot = {}; segs.forEach(g => (tot[g.label] = (tot[g.label] || 0) + 1));
  return segs.map(g => { n[g.label] = (n[g.label] || 0) + 1; return /^(Strophe|Teil)$/.test(g.label) || (tot[g.label] > 1 && g.label !== 'Refrain') ? `${g.label} ${n[g.label]}` : g.label; });
}

/** Textabschnitte (Reihenfolge) den Audio-Abschnitten zuordnen – globale Ausrichtung per DP. */
export function alignSections(text, segs) {
  const n = text.length, m = segs.length, base = t => t.replace(/\s*\d+$/, '');
  const lyr = l => !INSTR.has(l);
  // kleiner Abzug je Position: bei Gleichstand gewinnt die frühere Zuordnung
  const match = (i, j) => { const t = base(text[i].type), l = segs[j].label, e = j * 1e-3; if (t === l) return 3 - e; if (/^Teil/.test(t)) return (lyr(l) ? 1 : -4) - e; return (lyr(l) ? -1 : -4) - e; };
  const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), T = Array.from({ length: n + 1 }, () => new Int8Array(m + 1));
  for (let j = 1; j <= m; j++) { D[0][j] = D[0][j - 1] + (lyr(segs[j - 1].label) ? -1.5 : 0); T[0][j] = 2; }
  for (let i = 1; i <= n; i++) { D[i][0] = D[i - 1][0] - 2; T[i][0] = 1; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const a = D[i - 1][j - 1] + match(i - 1, j - 1), b = D[i - 1][j] - 2, c = D[i][j - 1] + (lyr(segs[j - 1].label) ? -1.5 : 0);
    if (a >= b && a >= c) { D[i][j] = a; T[i][j] = 0; } else if (b >= c) { D[i][j] = b; T[i][j] = 1; } else { D[i][j] = c; T[i][j] = 2; }
  }
  const map = Array(m).fill(-1); let i = n, j = m;
  while (i > 0 || j > 0) { const t = T[i][j]; if (i > 0 && j > 0 && t === 0) { map[j - 1] = i - 1; i--; j--; } else if (i > 0 && (j === 0 || t === 1)) i--; else j--; }
  return map;
}

/* ---------- Takt-Raster und Wellenform ---------- */
/** Erster Klang: Sekunde, ab der die Aufnahme nicht mehr still ist (35 dB unter dem Maximum). */
function firstSound(x, sr) {
  const w = Math.round(sr * 0.01), n = Math.floor(x.length / w), db = new Float32Array(n); let mx = -200;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < w; j += 2) { const v = x[i * w + j]; s += v * v; } db[i] = 10 * Math.log10(s / (w / 2) + 1e-10); if (db[i] > mx) mx = db[i]; }
  let i = 0; while (i < n && db[i] < mx - 35) i++; return (i * w) / sr;
}
/**
 * Takt 1: Sekunde des ersten Taktanfangs. Die Phase der Schläge kommt aus der Onset-Hüllkurve (wo die Schläge am stärksten zusammenfallen),
 * Takt 1 ist der erste Schlag ab dem ersten Klang. Ein Auftakt wird so nicht erkannt; in der App lässt sich Takt 1 von Hand setzen.
 */
export function downbeatOf(x, sr, bpm) {
  const P = 60 / bpm; if (!(P > 0)) return 0;
  const { o3, fps, N } = onsets(x, sr), first = firstSound(x, sr); if (!N) return first;
  const steps = Math.max(1, Math.round(P * fps)); let best = 0, bs = -1;
  for (let k = 0; k < steps; k++) {
    let s = 0; for (let t = k; t < N; t += P * fps) { const i = Math.round(t); s += Math.max(o3[i] || 0, o3[i - 1] || 0, o3[i + 1] || 0); }
    if (s > bs) { bs = s; best = k / fps; }
  }
  // erster Schlag ab dem ersten Klang (die Phase kann knapp unter einem Schlag liegen, dann zählt auch der Schlag davor)
  const n = Math.ceil((first - best - 0.06) / P);
  return +Math.max(0, best + n * P).toFixed(3);
}
/** Wellenform: n Spitzenwerte zwischen 0 und 1 (je Abschnitt höchstens 256 Stichproben, damit es auch bei langen Dateien schnell bleibt). */
export function peaksOf(x, n) {
  const out = new Float32Array(n), step = x.length / n; let mx = 0;
  for (let b = 0; b < n; b++) {
    const a = Math.floor(b * step), e = Math.min(x.length, Math.floor((b + 1) * step)), st = Math.max(1, Math.floor((e - a) / 256)); let m = 0;
    for (let i = a; i < e; i += st) { const v = x[i] < 0 ? -x[i] : x[i]; if (v > m) m = v; }
    out[b] = m; if (m > mx) mx = m;
  }
  if (mx > 0) for (let b = 0; b < n; b++) out[b] /= mx;
  return out;
}
/**
 * Alles auf einmal, für den Worker: Tempo, Takt 1, Tonart, Energie, Form, Wellenform.
 * step(name) meldet den Fortschritt: tempo, grid, key, energy, form, wave.
 */
export function analyzeAll(x, sr, bpb = 4, step = () => {}) {
  step('tempo'); const bpm = Math.round(tempoOf(x, sr));
  step('grid'); const t0 = bpm ? downbeatOf(x, sr, bpm) : 0;
  step('key'); const k = keyOf(x, sr);
  step('energy'); const en = energyOf(x, sr, 96);
  step('form'); let struct = null; try { struct = bpm ? structureOf(x, sr, bpm, bpb, t0) : null; } catch (err) { struct = null; }
  step('wave'); const dur = x.length / sr;
  return {
    dur, bpm, t0, keyName: k.name, mode: k.mode, alt: k.alt, conf: k.conf, energy: en.v, loud: en.loud, range: en.range, segs: en.segs,
    feeling: feelingOf(bpm, k.mode, en.range), struct, peaks: Array.from(peaksOf(x, 600), v => Math.round(v * 100)), detail: peaksOf(x, Math.min(48000, Math.ceil(dur * 60))),
  };
}
