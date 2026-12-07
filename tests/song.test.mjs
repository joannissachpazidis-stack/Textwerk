import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/text.js';
import { peaksOf } from '../src/audio.js';
import { analyzeAll } from '../src/mix.js';
import { gridOf, posAt, barStart, occurrences, mapSegs, timeline, lineAt, placesOf, assess, aimOf, aimKind, skeletonOf, segNames, moveEdge, nudgeSeg, splitSeg, mergeSeg, edgeNear } from '../src/song.js';
import { song, AM, CH, BR } from './synth.mjs';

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

test('Takt 1 am Anfang und Wellenform aus synthetischem Audio', () => {
  // Takt 1 liegt immer am Anfang der Datei, auch mit ruhigem Intro ohne Drums
  const V = { bars: 8, chords: AM, level: 0.8, drums: true }, C = { bars: 8, chords: CH, level: 1, drums: true };
  const q = song(120, [{ bars: 4, chords: AM, level: 0.3 }, V, C]), rq = analyzeAll(q.x, q.sr, 4);
  assert.equal(rq.t0, 0); assert.equal(rq.bpm, 120); assert.equal(rq.struct[0].a, 0);
  const { x, sr } = song(120, [V]), p = peaksOf(x, 100);
  assert.equal(p.length, 100); near(Math.max(...p), 1, 1e-6);
  const r = analyzeAll(x, sr, 4); assert.equal(r.bpm, 120); assert.equal(r.peaks.length, 600); assert.ok(r.detail.length > 100); assert.equal(r.t0, 0);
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

test('Einschätzung mit dem Mix: Gitarren, Half-Time-Refrain, Breakdown, Trap-Beat', () => {
  const I = { bars: 8, chords: AM, level: 0.5, pad: true }, V = { bars: 8, chords: AM, level: 0.8, kit: 'straight', gtr: 'wall' }, C = { bars: 8, chords: CH, level: 1, kit: 'half', gtr: 'wall', pad: true };
  const B = { bars: 8, chords: BR, level: 1, kit: 'half', gtr: 'chug', sub: true }, O = { bars: 4, chords: AM, level: 0.4, pad: true };
  const m = song(120, [I, V, C, V, C, B, C, O], { stereo: true }), r = analyzeAll(m.x, m.sr, 4, () => {}, m.side);
  const x = assess(r, { meter: '4/4', bars: 2, voice: 'layer', lang: 'en' });
  assert.equal(x.genres[0].n, 'Modern Metalcore');
  assert.ok(x.notes.some(n => /Verzerrte Gitarren in 6 von 8/.test(n)), x.notes.join(' | '));
  assert.ok(x.notes.some(n => /Refrain im Half-Time/.test(n)) && x.notes.some(n => /Breakdown ab 1:20/.test(n)), x.notes.join(' | '));
  const bd = x.plan.find(p => p.name === 'Breakdown'); assert.equal(bd.voice, 'Shout'); assert.ok(bd.tags.includes('Chugs auf der Kick'));
  assert.equal(x.plan[0].voice, 'instrumental'); assert.equal(x.plan[2].voice, 'Clean + Scream gleichzeitig');
  // ½ von Hand: Das Raster der Takte passt nicht mehr, die Mix-Daten bleiben außen vor
  assert.equal(assess({ ...r, bpm: 60 }, {}).mix.length, 0);
  // Trap-Beat: 16tel-Hats, 808, keine Gitarren
  const T = { bars: 8, chords: AM, level: 1, kit: 'trap', sub: true }, t = song(140, [T, { ...T, pad: true }, T, { ...T, pad: true }]);
  const rt = analyzeAll(t.x, t.sr, 4); assert.equal(assess(rt, {}).genres[0].n, 'Trap');
});

test('Form von Hand: Grenzen ziehen, verschieben, teilen, verbinden', () => {
  // 120 BPM, 4/4: ein Takt = 2 s. Strophe 0–16, Refrain 16–32, Strophe 32–48, Outro 48–50.5 (Ende der Datei)
  const g = gridOf(120, 0, '4/4'), S = [{ a: 0, b: 16, label: 'Strophe', cl: 0 }, { a: 16, b: 32, label: 'Refrain', cl: 1, txt: 'Chorus@1' }, { a: 32, b: 48, label: 'Strophe', cl: 0 }, { a: 48, b: 50.5, label: 'Outro', cl: 2 }];
  const ab = R => R.map(x => `${x.a}-${x.b}`).join(' ');
  // Grenze ziehen: auf Takte gerastet, Nachbarn behalten mindestens einen Takt, das Original bleibt unverändert
  assert.equal(ab(moveEdge(S, 1, 19.3, g)), '0-20 20-32 32-48 48-50.5');
  assert.equal(ab(moveEdge(S, 1, 40, g)), '0-30 30-32 32-48 48-50.5');
  assert.equal(ab(moveEdge(S, 3, 55, g)), '0-16 16-32 32-48 48-50.5', 'das Outro ist zu kurz für einen kürzeren Rest');
  assert.equal(ab(S), '0-16 16-32 32-48 48-50.5'); assert.equal(moveEdge(S, 0, 4, g), null);
  // Anfang, Ende, ganz verschieben (Länge bleibt, Art und Text-Zuordnung auch)
  assert.equal(ab(nudgeSeg(S, 1, 'a', -1, g)), '0-14 14-32 32-48 48-50.5');
  assert.equal(ab(nudgeSeg(S, 1, 'b', 2, g)), '0-16 16-36 36-48 48-50.5');
  const mv = nudgeSeg(S, 1, 'move', 1, g); assert.equal(ab(mv), '0-18 18-34 34-48 48-50.5'); assert.equal(mv[1].txt, 'Chorus@1');
  assert.equal(nudgeSeg(S, 0, 'move', 1, g), null, 'der erste Abschnitt beginnt immer am Anfang');
  assert.equal(nudgeSeg(S, 0, 'a', -1, g), null); assert.equal(nudgeSeg(S, 3, 'b', 1, g), null);
  let R = S; for (let i = 0; i < 7; i++) R = nudgeSeg(R, 1, 'move', -1, g); assert.equal(ab(R), '0-2 2-18 18-48 48-50.5');
  assert.equal(nudgeSeg(R, 1, 'move', -1, g), null, 'davor bleibt mindestens ein Takt');
  // Teilen am Playhead (gerastet), die Text-Zuordnung fällt weg; Verbinden in beide Richtungen
  const sp = splitSeg(S, 1, 23.1, g); assert.equal(ab(sp), '0-16 16-24 24-32 32-48 48-50.5'); assert.equal(sp[1].txt, undefined); assert.equal(sp[2].label, 'Refrain');
  assert.equal(ab(splitSeg(S, 1, 99, g)), '0-16 16-30 30-32 32-48 48-50.5', 'außerhalb: am Rand des Abschnitts');
  assert.equal(splitSeg([{ a: 0, b: 2 }], 0, 1, g), null, 'ein Takt lässt sich nicht teilen');
  const mn = mergeSeg(S, 1, 1); assert.equal(ab(mn), '0-16 16-48 48-50.5'); assert.equal(mn[1].label, 'Refrain');
  const mp = mergeSeg(S, 1, -1); assert.equal(ab(mp), '0-32 32-48 48-50.5'); assert.equal(mp[0].label, 'Strophe', 'gleich lang: der frühere bleibt');
  const mo = mergeSeg(S, 3, -1); assert.equal(ab(mo), '0-16 16-32 32-50.5'); assert.equal(mo[2].label, 'Strophe', 'das kurze Outro geht in der Strophe auf');
  assert.equal(mergeSeg(S, 3, 1), null);
  // Grenze in der Nähe einer Zeit
  assert.equal(edgeNear(S, 31, 1.5), 2); assert.equal(edgeNear(S, 24, 1.5), -1); assert.equal(edgeNear(S, 0.2, 1.5), -1, 'der Anfang ist keine Grenze');
});
