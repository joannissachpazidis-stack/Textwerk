// Song-Zeitplan: Takt-Raster, Text ↔ Demo, Zeilenzeiten, Einschätzung der Demo – reine Funktionen, kein DOM.
import { BPB } from './text.js';
import { alignSections, numbered } from './audio.js';
import { describe, overview, FEEL } from './mix.js';

const INSTR_L = new Set(['Intro', 'Outro', 'Solo']);
const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const fmtT = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/* ---------- Namen ---------- */
// Intern heißen die Demo-Abschnitte wie in LABELS (Strophe, Refrain …), angezeigt wird in der Sprache des Songs
export const LABEL_EN = { Strophe: 'Verse', Refrain: 'Chorus', Teil: 'Part' };
export const showLabel = (l, lang) => (lang === 'en' && LABEL_EN[l]) || l;
export function segNames(struct, lang) {
  return numbered(struct).map(n => (lang === 'en' ? n.replace(/^(Strophe|Refrain|Teil)/, m => LABEL_EN[m]) : n));
}
/** Textgerüst aus der Form der Demo: nur Überschriften, eine Wiederholung des Refrains bleibt leer. */
export function skeletonOf(struct, lang) {
  return segNames(struct, lang).map(n => `[${n}]`).join('\n\n') + '\n';
}

/* ---------- Takt-Raster ---------- */
/** Raster aus Tempo, Takt-1-Zeit (Sekunden) und Taktart. */
export function gridOf(bpm, t0, meter) {
  const bpb = BPB[meter] || 4, beat = 60 / (+bpm || 120);
  return { t0: +t0 || 0, beat, bpb, bar: beat * bpb };
}
/** Takt und Schlag (ab 1) zur Zeit t. Vor Takt 1 ist der Takt 0 oder kleiner. */
export function posAt(t, g) {
  const b = (t - g.t0) / g.beat, bar = Math.floor(b / g.bpb);
  return { bar: bar + 1, beat: Math.floor(b - bar * g.bpb) + 1 };
}
export const barStart = (n, g) => g.t0 + (n - 1) * g.bar;
export const snapTo = (t, g, unit) => g.t0 + Math.round((t - g.t0) / unit) * unit;
export const barsIn = (a, b, g) => Math.max(1, Math.round((b - a) / g.bar));

/* ---------- Form von Hand: Grenzen auf dem Takt-Raster ---------- */
// Jede Funktion gibt eine neue Liste zurück, oder null, wenn es nicht geht. Die Abschnitte bleiben lückenlos
// (Ende des einen = Anfang des nächsten), und jeder behält mindestens einen Takt.
const r2 = t => +t.toFixed(2), nOf = (t, g) => (t - g.t0) / g.bar, tOf = (n, g) => r2(g.t0 + n * g.bar);
const copy = S => S.map(s => ({ ...s }));
// Erlaubte Taktnummern für eine Grenze zwischen a (Anfang davor) und b (Ende danach)
const room = (a, b, g) => [Math.ceil(nOf(a, g) + 1 - 0.02), Math.floor(nOf(b, g) - 1 + 0.02)];
/** Grenze k (zwischen Abschnitt k-1 und k) auf die Zeit t, gerastet auf Takte. */
export function moveEdge(S, k, t, g) {
  if (!S || k <= 0 || k >= S.length) return null;
  const [lo, hi] = room(S[k - 1].a, S[k].b, g); if (hi < lo) return null;
  const x = tOf(Math.min(hi, Math.max(lo, Math.round(nOf(t, g)))), g), R = copy(S);
  R[k - 1].b = x; R[k].a = x; return R;
}
/** Abschnitt j um d Takte ändern: Anfang (what 'a'), Ende ('b') oder ganz verschieben ('move', Länge bleibt). */
export function nudgeSeg(S, j, what, d, g) {
  if (!S || !S[j] || !d) return null;
  if (what === 'a') return j > 0 ? moveEdge(S, j, S[j].a + d * g.bar, g) : null;
  if (what === 'b') return j < S.length - 1 ? moveEdge(S, j + 1, S[j].b + d * g.bar, g) : null;
  if (j <= 0 || j >= S.length - 1) return null;
  const a = S[j].a + d * g.bar, b = S[j].b + d * g.bar;
  if (a < S[j - 1].a + g.bar - 0.02 || b > S[j + 1].b - g.bar + 0.02) return null;
  const R = copy(S); R[j - 1].b = R[j].a = tOf(Math.round(nOf(a, g)), g); R[j].b = R[j + 1].a = tOf(Math.round(nOf(b, g)), g); return R;
}
/** Abschnitt j bei t teilen (auf Takte gerastet). Beide Teile behalten Art und Klangfarbe, die Text-Zuordnung fällt weg. */
export function splitSeg(S, j, t, g) {
  const s = S && S[j]; if (!s) return null;
  const [lo, hi] = room(s.a, s.b, g); if (hi < lo) return null;
  const x = tOf(Math.min(hi, Math.max(lo, Math.round(nOf(t, g)))), g), A = { ...s, b: x }, B = { ...s, a: x };
  delete A.txt; delete B.txt; const R = copy(S); R.splice(j, 1, A, B); return R;
}
/**
 * Abschnitt j mit dem nächsten (dir 1) oder vorherigen (dir -1) verbinden. Art und Text-Zuordnung kommen vom längeren
 * der beiden (bei gleicher Länge vom früheren): Ein kurzes Fill geht im Refrain auf, nicht umgekehrt.
 */
export function mergeSeg(S, j, dir) {
  const k = j + dir; if (!S || !S[j] || k < 0 || k >= S.length) return null;
  const lo = Math.min(j, k), hi = Math.max(j, k), keep = S[hi].b - S[hi].a > S[lo].b - S[lo].a + 0.01 ? S[hi] : S[lo];
  const R = copy(S); R.splice(lo, 2, { ...keep, a: S[lo].a, b: S[hi].b }); return R;
}
/** Grenze in der Nähe der Zeit t (höchstens tol Sekunden entfernt): Index k oder -1. */
export function edgeNear(S, t, tol) {
  let best = -1, d = tol;
  for (let k = 1; k < (S || []).length; k++) { const e = Math.abs(S[k].a - t); if (e <= d) { d = e; best = k; } }
  return best;
}

/* ---------- Text ↔ Demo ---------- */
/**
 * Vorkommen der Textabschnitte in Reihenfolge: Schlüssel „Name@n“ (n-tes Vorkommen dieses Namens), Abschnitt und Zeilen.
 * Eine leere Wiederholung ([Chorus] ohne Text) singt die Zeilen des ersten Abschnitts gleichen Typs.
 * Strophen und Parts nicht: Eine leere [Verse 2] ist noch nicht geschrieben, sie wiederholt nicht die erste.
 */
const OWN = new Set(['Strophe', 'Teil']);
export function occurrences(A) {
  const cnt = {};
  return A.secs.map((sec, i) => {
    cnt[sec.name] = (cnt[sec.name] || 0) + 1;
    const f = A.first[sec.type], lines = sec.lines.length ? sec.lines : f && f !== sec && !OWN.has(sec.type) ? f.lines : [];
    return { key: `${sec.name}@${cnt[sec.name]}`, sec, i, lines, repeat: !sec.lines.length && lines.length > 0 };
  });
}
/**
 * Demo-Abschnitt → Index ins Vorkommen-Array (-1: kein Text).
 * Von Hand gesetzt gilt zuerst (txt: Schlüssel, '-' für „kein Text“), sonst die automatische Zuordnung nach Typ und Reihenfolge.
 */
export function mapSegs(struct, occ) {
  const auto = alignSections(occ.map(o => ({ type: o.sec.type })), struct);
  return struct.map((g, j) => {
    if (g.txt === '-') return -1;
    if (g.txt) { const k = occ.findIndex(o => o.key === g.txt); if (k >= 0) return k; }
    return auto[j];
  });
}
/**
 * Zeitplan: jeder Demo-Abschnitt mit Name, Text-Vorkommen und Zeilen [{l, k, a, b}] in Sekunden.
 * Zeilen beginnen im Abstand „Takte pro Zeile“; passen sie nicht hinein, rücken sie gleichmäßig zusammen.
 * Eingeklopfte Zeiten (sync: {'Name@n#Zeile': Sekunde}) gelten vor der Schätzung, die Zeilen danach laufen von dort weiter.
 * o: {meter, bars, sync, lang}
 */
export function timeline(audio, A, o = {}) {
  if (!audio || !audio.struct || !audio.struct.length || !audio.bpm) return null;
  const g = gridOf(audio.bpm, audio.t0, o.meter), occ = occurrences(A), map = mapSegs(audio.struct, occ), names = segNames(audio.struct, o.lang);
  const per = (+o.bars || 2) * g.bar, sync = o.sync || {};
  const segs = audio.struct.map((s, j) => {
    const oc = map[j] >= 0 ? occ[map[j]] : null, seg = { j, a: s.a, b: s.b, label: s.label, name: names[j], occ: oc, bars: barsIn(s.a, s.b, g), lines: [] };
    if (oc && oc.lines.length) {
      const N = oc.lines.length, step = Math.min(per, (s.b - s.a) / N); let t = s.a;
      oc.lines.forEach((l, k) => {
        const st = sync[`${oc.key}#${k}`], ok = st != null && st >= s.a - g.bar && st < s.b;
        const a = Math.min(ok ? st : t, s.b); seg.lines.push({ l, k, a, b: 0, sync: ok }); t = a + step;
      });
      seg.lines.forEach((x, k) => { const nx = seg.lines[k + 1]; x.b = nx ? Math.max(x.a, nx.a) : Math.min(s.b, x.a + step); });
    }
    return seg;
  });
  return { g, segs, occ, per };
}
/** Was läuft zur Zeit t: Abschnitt und Zeile (oder null). */
export function lineAt(tl, t) {
  if (!tl) return { seg: null, line: null };
  const seg = tl.segs.find(s => t >= s.a && t < s.b) || null;
  return { seg, line: seg ? seg.lines.find(x => t >= x.a && t < x.b) || null : null };
}
/** Wo eine Textzeile im Song vorkommt: [{seg, x}] (ein Refrain-Vers kommt mehrmals vor). */
export function placesOf(tl, l) {
  if (!tl) return [];
  return tl.segs.flatMap(seg => seg.lines.filter(x => x.l === l).map(x => ({ seg, x })));
}

/* ---------- Einschätzung der Demo ---------- */
export const FEELS = ['wütend', 'verzweifelt', 'sehnsüchtig', 'trotzig', 'melancholisch', 'kalt', 'bedrohlich', 'verletzlich', 'euphorisch', 'hoffnungsvoll', 'rastlos', 'episch'];
export const GENRES = ['Modern Metalcore', 'Metalcore', 'Hardcore', 'Deathcore', 'Trap', 'Rap', 'Pop'];
export const VOICES = { layer: 'Clean + Scream gleichzeitig', clean: 'nur clean', alt: 'Clean und Shout im Wechsel', shout: 'nur Shout' };
export const PERSP = { ich: 'Ich erzähle', du: 'an ein Du', wir: 'Wir', szene: 'Szene von außen' };
// Silben pro Schlag als Ziel je Art der Zeile. Refrains mit langen Tönen bleiben unten, Rap-Parts oben.
export const AIM = { chorus: [0.6, 1], clean: [1, 1.5], shout: [0.75, 1.5], rap: [2, 3] };
/** Ziel-Silben pro Zeile für eine Art (chorus, clean, shout, rap) und Schläge pro Zeile. */
export function aimOf(kind, beats) {
  const r = AIM[kind] || AIM.clean;
  return [Math.max(2, Math.round(r[0] * beats)), Math.max(3, Math.round(r[1] * beats))];
}
/** Art einer Zeile aus dem Stil des Textabschnitts (styleOf) und seinem Typ. */
export function aimKind(styleId, type) {
  if (styleId === 'rap' || styleId === 'shout') return styleId;
  return styleId === 'mix' || /Refrain|Post-Chorus/.test(type) ? 'chorus' : 'clean';
}

/**
 * Einschätzung aus Tempo, Tonart, Dynamik, Form und dem, was im Mix passiert (Schätzung ohne Einzelspuren),
 * deshalb nennt sie Nähe zu Genres als Schätzung und überlässt die Entscheidung dem Songwriter.
 * o: {meter, bars, voice, genres, lang} → {genres:[{n, p}], feel, notes, plan:[{j, name, a, b, bars, kind, voice, lines, syl}]}
 */
export function assess(audio, o = {}) {
  const bpm = +audio.bpm || 0, minor = audio.mode === 'Moll', range = +audio.range || 0, dur = +audio.dur || 0, S = audio.struct || [];
  const g = gridOf(bpm, audio.t0, o.meter), ch = S.filter(s => s.label === 'Refrain').length, half = bpm >= 130 ? Math.round(bpm / 2) : 0;
  const inT = (lo, hi) => bpm >= lo && bpm <= hi;
  // Was im Mix passiert (Schlagzeug, Gitarren, Flächen …), nur wenn das Raster der Analyse zum Tempo passt
  const D = audio.mix ? describe(audio.mix, S, bpm, g.bpb) : [], n = D.length || 1, has = f => D.filter(f).length / n;
  const gt = has(d => d.lay.gt >= 3), pads = has(d => d.lay.pd >= 4), drums = has(d => d.feel !== 'none');
  const feelIn = (f, lbl) => D.some(d => d.feel === f && (!lbl || S[d.j].label === lbl)), bd = D.some(d => d.breakdown || S[d.j].label === 'Breakdown');
  const trapBeat = D.some(d => d.tags.includes('Hi-Hats in 16teln') && d.tags.includes('Sub/808')), low = audio.tune && audio.tune.midi <= 33;
  const m = D.length ? 1 : 0, gtr = gt >= 0.5 ? 1 : 0;
  const score = {
    'Modern Metalcore': (inT(110, 180) ? 2 : 0) + (minor ? 1.5 : 0) + (range >= 7 ? 2 : range >= 5 ? 1 : 0) + (ch >= 2 ? 1 : 0) + 0.5
      + m * (gtr * (1.5 + (feelIn('half', 'Refrain') ? 1 : 0) + (pads > 0 ? 0.5 : 0)) + (bd ? 1 : 0) - (gt < 0.2 ? 3 : 0)),
    Metalcore: (inT(120, 190) ? 2 : 0) + (minor ? 1 : 0) + (range >= 4 && range < 9 ? 1 : 0) + (ch >= 2 ? 0.5 : 0)
      + m * (1.5 * gtr + (feelIn('straight') || feelIn('double') ? 1 : 0) + (bd ? 0.5 : 0) - (gt < 0.2 ? 3 : 0)),
    Hardcore: (inT(140, 210) ? 2 : inT(85, 110) ? 1 : 0) + (range < 6 ? 1.5 : 0) + (dur && dur < 170 ? 1 : 0) + (ch < 2 ? 0.5 : 0)
      + m * (gtr + (feelIn('double') ? 1 : 0) + (bd ? 0.5 : 0) - (gt < 0.2 ? 3 : 0)),
    Deathcore: (bpm >= 170 || inT(55, 90) ? 1.5 : 0) + (minor ? 1 : 0) + (range < 7 ? 1 : 0)
      + m * (gtr + (feelIn('blast') ? 2 : 0) + (low ? 1 : 0) + (bd ? 0.5 : 0) - (gt < 0.2 ? 3 : 0)),
    Trap: (inT(130, 170) ? 1.5 : 0) + (range < 6 ? 0.5 : 0) + (ch >= 2 ? 0.5 : 0) + m * ((trapBeat ? 2.5 : 0) - (gtr ? 1 : 0)),
    Rap: (inT(80, 100) ? 2 : 0) + (range < 6 ? 0.5 : 0) + m * ((drums >= 0.6 && gt < 0.2 ? 1.5 : 0) + (trapBeat ? 1 : 0)),
    Pop: (inT(90, 130) ? 1.5 : 0) + (!minor ? 2 : 0) + (range >= 4 && range <= 8 ? 0.5 : 0) + (ch >= 2 ? 1 : 0) + m * ((gt < 0.2 && pads > 0 ? 1.5 : 0) - (gtr ? 1 : 0)),
  };
  const top = Math.max(...Object.values(score)) || 1;
  const genres = GENRES.map(n => ({ n, p: Math.round((100 * score[n]) / top) })).sort((a, b) => b.p - a.p).slice(0, 3);
  const feel = minor ? (bpm >= 125 ? ['rastlos', 'wütend', 'verzweifelt'] : bpm >= 95 ? ['sehnsüchtig', 'melancholisch', 'trotzig'] : ['verletzlich', 'melancholisch', 'kalt'])
    : bpm >= 125 ? ['euphorisch', 'trotzig', 'rastlos'] : ['hoffnungsvoll', 'sehnsüchtig', 'euphorisch'];
  if (range >= 9) feel.push('episch');
  const notes = [
    `${bpm} BPM${half ? `, im Half-Time-Feel ${half}` : ''}: ${bpm < 90 ? 'langsam, viel Raum für lange Töne' : bpm < 125 ? 'mittleres Tempo, Platz für Erzählung und lange Töne' : 'schnell und treibend; Refrains wirken im Half-Time-Feel oft am breitesten'}.`,
    `${audio.keyName || 'Tonart unbekannt'}${audio.conf && audio.conf !== 'hoch' ? ` (Sicherheit ${audio.conf}, evtl. ${audio.alt})` : ''}: ${minor ? 'Moll, dunkle Grundfarbe' : 'Dur, offene, hymnische Grundfarbe'}.`,
    range >= 9 ? `Dynamik ${range} dB: große Sprünge zwischen leisen und lauten Teilen, Raum für breite Refrains und einen harten Breakdown.` : range >= 5 ? `Dynamik ${range} dB: deutliche Steigerungen zwischen den Teilen.` : `Dynamik ${range} dB: fast durchgehend Druck, wenig Atempausen. Kontrast muss dann der Text liefern: Dichte, Stimme, Pausen.`,
  ];
  if (S.length) notes.push(`Form: ${S.length} Abschnitte${ch ? `, Refrain ${ch}×` : ', kein wiederkehrender Refrain erkannt'}. Die Namen sind geschätzt und lassen sich korrigieren.`);
  if (D.length) {
    notes.push(...overview(D, audio.mix, audio.tune));
    const cf = [...new Set(D.filter(d => S[d.j].label === 'Refrain' && d.feel !== 'none').map(d => FEEL[d.feel]))];
    if (cf.length === 1 && cf[0] === 'Half-Time') notes.push(gtr ? 'Refrain im Half-Time: viel Platz für lange Clean-Töne, darunter ein Scream-Layer macht ihn breit.' : 'Refrain im Half-Time: viel Platz für lange Töne.');
    const B = D.filter(d => d.breakdown || S[d.j].label === 'Breakdown'); if (B.length) notes.push(`Breakdown${B.length > 1 ? 's' : ''} ab ${B.map(d => fmtT(S[d.j].a)).join(', ')}: Platz für kurze, harte Callouts auf den Chugs.`);
    const fast = D.filter(d => d.feel === 'blast' || d.feel === 'double'); if (fast.length) notes.push(`${fast.map(d => FEEL[d.feel]).filter((v, i, a) => a.indexOf(v) === i).join(' und ')} in ${fast.length} Abschnitt${fast.length > 1 ? 'en' : ''}: dort eher Shouts oder schneller Rap als lange Töne.`);
  }
  const names = segNames(S, o.lang), per = +o.bars || 2, beats = g.bpb * per, E = audio.energy || [];
  const eOf = s => { const n = E.length; if (!n || !dur) return 0; const a = Math.floor((s.a / dur) * n), b = Math.max(a + 1, Math.ceil((s.b / dur) * n)); return mean(E.slice(a, b)); };
  const chE = mean(S.filter(s => s.label === 'Refrain').map(eOf)) || Math.max(0, ...S.map(eOf));
  const gs = o.genres || [], rapish = gs.some(x => /Rap|Trap/.test(x)) && !gs.some(x => /core/.test(x));
  const plan = S.map((s, j) => {
    const bars = barsIn(s.a, s.b, g), e = eOf(s), loud = chE > 0 && e >= chE * 0.95, d = D[j];
    // schnelle Drums (Blast, Double-Time) und Breakdowns tragen kurze Shouts, ein Teil ohne Drums und Gitarren eher Clean
    const hard = d && (d.feel === 'blast' || d.feel === 'double' || d.breakdown), soft = d && d.feel === 'none' && d.lay.gt < 3;
    let kind = INSTR_L.has(s.label) ? '' : /Refrain|Post-Chorus/.test(s.label) ? 'chorus' : s.label === 'Breakdown' ? 'shout'
      : s.label === 'Strophe' || s.label === 'Teil' ? (rapish ? 'rap' : soft ? 'clean' : hard || loud ? 'shout' : 'clean') : s.label === 'Bridge' && (loud || hard) && !soft ? 'shout' : 'clean';
    if (kind === 'chorus' && o.voice === 'shout') kind = 'shout';
    const voice = kind === 'chorus' ? VOICES[o.voice] || VOICES.layer : kind === 'shout' ? 'Shout' : kind === 'rap' ? 'Rap' : kind ? 'Clean' : 'instrumental';
    return { j, name: names[j], a: s.a, b: s.b, bars, kind, voice, lines: kind ? Math.max(1, Math.round(bars / per)) : 0, syl: kind ? aimOf(kind, beats) : null, tags: d ? d.tags.slice(0, 3) : [] };
  });
  return { genres, feel, notes, plan, half, mix: D };
}
