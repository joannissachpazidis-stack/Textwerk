import test from 'node:test';
import assert from 'node:assert/strict';
import { framesOf, barsOf, bassOf, chordsOf, chordName, tuneOf, describe, sentence, overview, progression, relabel, analyzeAll, stepsOf } from '../src/mix.js';
import { refineTempo, tempoOf } from '../src/audio.js';
import { song, AM, CH, BR } from './synth.mjs';

const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} statt ${b}`);
const one = (o, bars = 8, bpm = 120) => {
  const { x, sr, side } = song(bpm, [{ bars, chords: AM, level: 1, ...o }], { stereo: true }), F = framesOf(x, sr), M = barsOf(x, sr, F, bpm, 4, side);
  return { x, sr, M, d: describe(M, [{ a: 0, b: (bars * 240) / bpm, label: 'X' }], bpm, 4)[0] };
};

test('Schlagzeug: Muster in 16teln und Feel', () => {
  // Backbeat: Kick auf 1, 3 und 3+, Snare auf 2 und 4
  const st = one({ kit: 'straight', gtr: 'wall' });
  assert.equal(st.d.feel, 'straight'); assert.equal(st.M.k[2], 0b10100000001); assert.equal(st.M.s[2], (1 << 4) | (1 << 12));
  assert.ok(st.d.tags.includes('Hi-Hats in 8teln'));
  assert.equal(one({ kit: 'half', gtr: 'wall' }).d.feel, 'half');
  assert.equal(one({ kit: 'double', gtr: 'wall' }).d.feel, 'double');
  assert.equal(one({ kit: 'blast', gtr: 'wall' }).d.feel, 'blast');
  const db = one({ kit: 'dbass', gtr: 'wall' }); assert.equal(db.d.feel, 'straight'); assert.ok(db.d.tags.includes('Double-Bass'));
  const tr = one({ kit: 'trap', sub: true }); assert.equal(tr.d.feel, 'half'); assert.ok(tr.d.tags.includes('Hi-Hats in 16teln')); assert.ok(tr.d.tags.includes('Sub/808'));
  assert.equal(one({ pad: true }).d.feel, 'none');
  assert.equal(stepsOf(4), 16); assert.equal(stepsOf(2), 12);
});

test('Schichten: Gitarren, Flächen, Stakkato, Breite', () => {
  const w = one({ kit: 'straight', gtr: 'wall' }).d;
  assert.ok(w.lay.gt >= 7 && w.lay.pd <= 1, JSON.stringify(w.lay)); assert.ok(w.tags.includes('Gitarrenwand')); assert.ok(w.tags.includes('sehr breit'));
  const p = one({ pad: true }).d;
  assert.ok(p.lay.pd >= 5 && p.lay.gt <= 1, JSON.stringify(p.lay)); assert.ok(p.tags.includes('Fläche/Synth') && p.tags.includes('ohne Drums'));
  // Chugs auf der Kick mit Pausen dazwischen: Stakkato und Breakdown, gehaltene Wand nicht
  const bd = one({ kit: 'half', gtr: 'chug', sub: true, chords: BR }).d;
  assert.ok(bd.lay.ck >= 6, JSON.stringify(bd.lay)); assert.equal(bd.breakdown, true); assert.ok(bd.tags.includes('Chugs auf der Kick'));
  assert.equal(one({ kit: 'half', gtr: 'wall' }).d.breakdown, false);
  // Trap-Beat mit 808 in der Mitte: eher mono
  assert.ok(one({ kit: 'trap', sub: true }).d.tags.includes('eher mono'));
});

test('Bass, Akkorde und Stimmung', () => {
  const N = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], nm = m => N[m % 12] + (Math.floor(m / 12) - 1);
  // Powerchords eine Oktave unter den Akkorden: F1 G1 E1 A1, auch mit Kick und Fläche
  for (const o of [{ gtr: 'wall' }, { gtr: 'wall', kit: 'half', pad: true }]) {
    const { x, sr } = song(120, [{ bars: 4, chords: CH, level: 1, ...o }]);
    assert.deepEqual(bassOf(x, sr, 120, 4, 4).map(nm), ['F1', 'G1', 'E1', 'A1'], JSON.stringify(o));
  }
  const w = one({ kit: 'straight', gtr: 'wall' }, 4);
  assert.deepEqual(w.M.ch, [], 'Akkorde kommen erst in analyzeAll dazu');
  const bs = bassOf(w.x, w.sr, 120, 4, 4);
  assert.deepEqual(chordsOf(w.x, w.sr, 120, 4, 4, bs, w.M.gt).map(chordName), ['A5', 'F5', 'C5', 'G5']);
  // ohne Verzerrung: Dur und Moll
  const { x, sr } = song(120, [{ bars: 4, chords: AM, level: 1 }]);
  assert.deepEqual(chordsOf(x, sr, 120, 4, 4, bassOf(x, sr, 120, 4, 4), [0, 0, 0, 0]).map(chordName), ['Am', 'F', 'C', 'G']);
  // Riffs auf A1 (Drop A), ab und zu höher, dazu ein Breakdown: Chugs auf der Kick zählen nicht für den Grundton
  const A = [45, 52, 57, 60], Cc = [48, 55, 60, 64], riff = song(120, [{ bars: 8, chords: [A, A, A, Cc], level: 1, kit: 'straight', gtr: 'wall' }, { bars: 4, chords: [A], level: 1, kit: 'half', gtr: 'chug' }]);
  const r = analyzeAll(riff.x, riff.sr, 4); assert.ok(r.mix.bs.slice(8).every(m => m === -1), 'Breakdown: Grundton unklar');
  const t = r.tune; assert.equal(t.midi, 33); assert.equal(t.note, 'A1'); assert.equal(t.tune, 'Drop A');
  assert.equal(tuneOf({ bs: [33, 33], gt: [0, 0] }), null, 'ohne Gitarren keine Stimmung');
  assert.equal(progression([9, 5, 0, 7, 9, 5, 0, 7]), 'A – F – C – G (Schleife)');
  assert.equal(progression([33, 33, 28, 28, 33, 33, 28, 28]), 'A5 (2) – E5 (2) (Schleife)');
});

test('Form mit Klangfarbe: Intro, Breakdown, Refrain', () => {
  const I = { bars: 8, chords: AM, level: 0.5, pad: true }, V = { bars: 8, chords: AM, level: 0.8, kit: 'straight', gtr: 'wall' }, C = { bars: 8, chords: CH, level: 1, kit: 'half', gtr: 'wall', pad: true };
  const B = { bars: 8, chords: BR, level: 1, kit: 'half', gtr: 'chug', sub: true }, O = { bars: 4, chords: AM, level: 0.4, pad: true };
  for (const bpm of [96, 140]) {
    const { x, sr, side } = song(bpm, [I, V, C, V, C, B, C, O], { stereo: true }), steps = [];
    const r = analyzeAll(x, sr, 4, s => steps.push(s), side), bar = 240 / bpm;
    assert.deepEqual(steps, ['tempo', 'key', 'energy', 'drums', 'layers', 'chords', 'form', 'wave']);
    assert.equal(r.bpm, bpm); assert.equal(r.t0, 0); assert.equal(r.spec.length, 48 * 480); assert.equal(r.mix.e.length, 60);
    // Intro hat die Akkorde der Strophe, aber keine Drums und keine Gitarren: eigener Abschnitt
    assert.deepEqual(r.struct.map(g => `${Math.round(g.a / bar)}:${g.label}`), ['0:Intro', '8:Strophe', '16:Refrain', '24:Strophe', '32:Refrain', '40:Breakdown', '48:Refrain', '56:Outro'], `${bpm} BPM`);
    const D = describe(r.mix, r.struct, r.bpm, 4);
    assert.equal(D[0].feel, 'none'); assert.equal(D[1].feel, 'straight'); assert.equal(D[2].feel, 'half');
    assert.ok(D[1].ev.includes('Drop'), 'Strophe nach leisem Intro'); assert.match(sentence(D[5]), /Chugs auf der Kick/);
    assert.equal(D[1].chords, 'A5 – F5 – C5 – G5 (Schleife)');
    const ov = overview(D, r.mix, r.tune).join(' ');
    assert.match(ov, /Verzerrte Gitarren in 6 von 8 Abschnitten/); assert.match(ov, /Half-Time/);
  }
  // Ereignisse an konstruierten Takten: Riser, Drop, Stop, Fill
  const z = v => Array(12).fill(v), M = { S: 16, k: z(0x0101), s: z(0x1010), h: z(8), dr: z(6), lo: z(6), gt: z(6), ck: z(0), pd: z(0), hi: z(4), e: z(5), w: null, ch: z(-1) };
  M.hi[5] = 5; M.hi[6] = 7; M.hi[7] = 8; M.e[7] = 6; M.e[8] = 9; M.e[10] = 0; M.k[11] = 0x5555; M.s[11] = 0x5555;
  const ev = describe(M, [{ a: 0, b: 16 }, { a: 16, b: 24 }], 120, 4)[1].ev;
  assert.deepEqual(ev, ['Riser davor', 'Drop', 'Stop in Takt 11', 'Fill am Ende']);
  // relabel: Anfang ohne Drums wird Intro, Breakdown nur außerhalb des Refrains
  const S = [{ label: 'Strophe' }, { label: 'Refrain' }, { label: 'Teil' }];
  assert.deepEqual(relabel(S, [{ feel: 'none' }, { breakdown: true }, { breakdown: true }]).map(g => g.label), ['Intro', 'Refrain', 'Breakdown']);
});

test('Tempo genau, Takt 1 am Anfang', () => {
  for (const b of [133.5, 87.3, 146, 120]) {
    const { x, sr } = song(b, [{ bars: 16, chords: AM, level: 1, kit: 'straight', gtr: 'wall' }, { bars: 16, chords: CH, level: 1, kit: 'half', gtr: 'wall' }]);
    const r = refineTempo(x, sr, Math.round(tempoOf(x, sr)));
    near(r, b, 0.03, `${b} BPM`); if (Number.isInteger(b)) assert.equal(r, b, 'ganze BPM bleiben ganz');
  }
});
