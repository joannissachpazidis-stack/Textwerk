import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/text.js';
import { downbeatOf, peaksOf, analyzeAll, tempoOf } from '../src/audio.js';
import { gridOf, posAt, barStart, occurrences, mapSegs, timeline, lineAt, placesOf, assess, aimOf, aimKind, skeletonOf, segNames } from '../src/song.js';
import { song, AM, CH } from './synth.mjs';

const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} statt ${b}`);

test('Takt-Raster: Takt und Schlag zur Zeit', () => {
  const g = gridOf(120, 0.5, '4/4');
  assert.equal(g.bar, 2);
  assert.deepEqual(posAt(0.5, g), { bar: 1, beat: 1 });
  assert.deepEqual(posAt(2.6, g), { bar: 2, beat: 1 });
  assert.deepEqual(posAt(3.1, g), { bar: 2, beat: 2 });
  assert.equal(posAt(0.2, g).bar, 0);
  assert.equal(barStart(3, g), 4.5);
});

test('Takt 1 und Wellenform aus synthetischem Audio', () => {
  const V = { bars: 8, chords: AM, level: 0.8, drums: true }, C = { bars: 8, chords: CH, level: 1, drums: true };
  for (const [bpm, lead] of [[120, 0.73], [146, 1.2], [96, 0]]) {
    const { x: y, sr } = song(bpm, [V, C]), pad = Math.round(lead * sr), x = new Float32Array(y.length + pad); x.set(y, pad);
    near(downbeatOf(x, sr, Math.round(tempoOf(x, sr))), lead, 0.04, `Takt 1 bei ${bpm} BPM`);
  }
  // ruhiges Intro ohne Drums: die Phase liegt knapp unter einem Schlag, Takt 1 bleibt trotzdem bei 0
  const q = song(120, [{ bars: 4, chords: AM, level: 0.3 }, V, C]); near(downbeatOf(q.x, q.sr, 120), 0, 0.04, 'Intro ohne Drums');
  const { x, sr } = song(120, [V]), p = peaksOf(x, 100);
  assert.equal(p.length, 100); near(Math.max(...p), 1, 1e-6);
  const r = analyzeAll(x, sr, 4); assert.equal(r.bpm, 120); assert.equal(r.peaks.length, 600); assert.ok(r.detail.length > 100); assert.ok(r.t0 >= 0 && r.t0 < 0.05);
});

const LY = `[Verse 1]
One
Two
Three
Four

[Chorus]
Stay
Go

[Verse 2]
Five
Six

[Chorus]`;
const STRUCT = [['Intro', 0, 8], ['Strophe', 8, 40], ['Refrain', 40, 56], ['Strophe', 56, 88], ['Refrain', 88, 104], ['Outro', 104, 112]].map(([label, a, b]) => ({ label, a, b }));

test('Text-Vorkommen und Zuordnung zur Demo', () => {
  const A = analyze(LY, 'en', '120', '4/4', 2), occ = occurrences(A);
  assert.deepEqual(occ.map(o => o.key), ['Verse 1@1', 'Chorus@1', 'Verse 2@1', 'Chorus@2']);
  assert.equal(occ[3].repeat, true); assert.equal(occ[3].lines.length, 2); assert.equal(occ[3].lines[0].text, 'Stay');
  // leere Strophe aus dem Gerüst: noch nicht geschrieben, keine Zeilen der ersten
  const o2 = occurrences(analyze(LY + '\n\n[Verse 3]', 'en', '120', '4/4', 2)); assert.equal(o2[4].lines.length, 0); assert.equal(o2[4].repeat, false);
  assert.deepEqual(mapSegs(STRUCT, occ), [-1, 0, 1, 2, 3, -1]);
  // von Hand: Intro bekommt den zweiten Refrain, Strophe 1 bleibt ohne Text
  const S2 = STRUCT.map((s, j) => ({ ...s, txt: j === 0 ? 'Chorus@2' : j === 1 ? '-' : undefined }));
  assert.deepEqual(mapSegs(S2, occ).slice(0, 2), [3, -1]);
  assert.deepEqual(segNames(STRUCT, 'en'), ['Intro', 'Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Outro']);
  assert.equal(skeletonOf(STRUCT, 'de').split('\n\n')[1], '[Strophe 1]');
});

test('Zeitplan: Zeilen nach Takten, zusammengerückt, eingeklopft', () => {
  const A = analyze(LY, 'en', '120', '4/4', 2), audio = { bpm: 120, t0: 0, struct: STRUCT };
  const tl = timeline(audio, A, { meter: '4/4', bars: 2, lang: 'en' }), v1 = tl.segs[1];
  assert.equal(v1.name, 'Verse 1'); assert.equal(v1.bars, 16); assert.equal(v1.lines.length, 4);
  assert.deepEqual(v1.lines.map(x => x.a), [8, 12, 16, 20]); assert.equal(v1.lines[3].b, 24);
  // zweiter Refrain singt die Zeilen des ersten
  assert.equal(tl.segs[4].lines[1].l.text, 'Go'); assert.equal(tl.segs[4].lines[1].a, 92);
  assert.equal(placesOf(tl, A.flat[4]).length, 2);
  // zu viele Zeilen für den Abschnitt: gleichmäßig zusammengerückt
  const tight = timeline(audio, A, { meter: '4/4', bars: 8 });
  assert.deepEqual(tight.segs[1].lines.map(x => x.a), [8, 16, 24, 32]);
  // eingeklopft: Zeile 2 beginnt später, die folgenden laufen von dort weiter
  const synced = timeline(audio, A, { meter: '4/4', bars: 2, sync: { 'Verse 1@1#1': 13.5, 'Chorus@1#0': 999 } });
  assert.deepEqual(synced.segs[1].lines.map(x => x.a), [8, 13.5, 17.5, 21.5]); assert.equal(synced.segs[1].lines[1].sync, true);
  assert.equal(synced.segs[2].lines[0].a, 40, 'Zeit außerhalb des Abschnitts zählt nicht');
  const at = lineAt(tl, 13); assert.equal(at.seg.name, 'Verse 1'); assert.equal(at.line.l.text, 'Two');
  assert.equal(lineAt(tl, 2).line, null);
  assert.equal(timeline({ bpm: 120 }, A, {}), null);
});

test('Einschätzung: Nähe zu Genres, Feeling, Textplan', () => {
  const E = Array.from({ length: 96 }, (_, i) => ((i >= 34 && i < 50) || (i >= 77 && i < 93) ? 0.95 : 0.6));
  const audio = { bpm: 146, t0: 0, mode: 'Moll', keyName: 'd-Moll', conf: 'hoch', range: 11, dur: 112, energy: E, struct: STRUCT };
  const r = assess(audio, { meter: '4/4', bars: 2, voice: 'layer', lang: 'en' });
  assert.equal(r.genres[0].n, 'Modern Metalcore'); assert.equal(r.genres[0].p, 100);
  assert.ok(r.feel.includes('episch') && r.feel.includes('rastlos'));
  assert.match(r.notes[0], /Half-Time-Feel 73/);
  const by = Object.fromEntries(r.plan.map(p => [p.name, p]));
  assert.equal(by.Intro.kind, ''); assert.equal(by.Intro.voice, 'instrumental');
  assert.equal(by['Verse 1'].kind, 'clean'); assert.equal(by['Verse 1'].bars, 19); assert.equal(by['Verse 1'].lines, 10); assert.deepEqual(by['Verse 1'].syl, [8, 12]);
  assert.equal(by.Chorus.voice, 'Clean + Scream gleichzeitig'); assert.deepEqual(by.Chorus.syl, [5, 8]);
  // Pop in Dur, mittleres Tempo
  assert.equal(assess({ ...audio, bpm: 112, mode: 'Dur', range: 6 }, {}).genres[0].n, 'Pop');
  assert.deepEqual(aimOf('rap', 8), [16, 24]); assert.equal(aimKind('mix', 'Strophe'), 'chorus'); assert.equal(aimKind('sung', 'Strophe'), 'clean');
});
