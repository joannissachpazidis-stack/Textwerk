import test from 'node:test';
import assert from 'node:assert/strict';
import { tempoOf, keyOf, energyOf, structureOf, alignSections, numbered } from '../src/audio.js';
import { song, AM, CH, BR } from './synth.mjs';

const intro = { bars: 4, chords: [[45, 57, 64]], level: 0.4, drums: false };
const V = { bars: 8, chords: AM, level: 0.7, drums: true };
const C = { bars: 8, chords: CH, level: 1, drums: true, lead: [76, 77, 76, 72] };
const B = { bars: 8, chords: BR, level: 0.8, drums: true };
const outro = { bars: 4, chords: [[45, 57, 64]], level: 0.35, drums: false };

test('Tempo', () => {
  for (const bpm of [80, 96, 110, 128, 150]) {
    const { x, sr } = song(bpm, [V, V]);
    assert.ok(Math.abs(tempoOf(x, sr) - bpm) < 1.5, `bpm ${bpm}`);
  }
});

test('Tonart (a-Moll oder Paralleltonart C-Dur)', () => {
  const { x, sr } = song(100, [V, V]);
  const k = keyOf(x, sr);
  assert.ok(k.name === 'a-Moll' || (k.name === 'C-Dur' && k.alt === 'a-Moll'), k.name);
});

test('Energie: laute Passagen gefunden', () => {
  const { x, sr } = song(100, [intro, V, C, outro]);
  const e = energyOf(x, sr, 96);
  assert.equal(e.v.length, 96);
  assert.ok(e.segs.length >= 1);
});

test('Struktur: Intro, Strophe, Refrain, Bridge, Outro', () => {
  for (const bpm of [96, 128]) {
    const { x, sr } = song(bpm, [intro, V, C, V, C, B, C, outro]);
    const s = structureOf(x, sr, bpm, 4);
    assert.deepEqual(s.map(g => g.label), ['Intro', 'Strophe', 'Refrain', 'Strophe', 'Refrain', 'Bridge', 'Refrain', 'Outro']);
    assert.deepEqual(numbered(s).slice(0, 4), ['Intro', 'Strophe 1', 'Refrain', 'Strophe 2']);
    const bar = (60 / bpm) * 4;
    assert.ok(Math.abs(s[1].a - 4 * bar) < 0.6 && Math.abs(s[2].a - 12 * bar) < 0.6);
  }
});

test('Struktur mit Pre-Chorus, ohne Intro', () => {
  const P = { bars: 4, chords: BR, level: 0.85, drums: true };
  const { x, sr } = song(100, [V, P, C, V, P, C, C]);
  const s = structureOf(x, sr, 100, 4);
  assert.deepEqual(s.map(g => g.label), ['Strophe', 'Pre-Chorus', 'Refrain', 'Strophe', 'Pre-Chorus', 'Refrain']);
});

test('Zuordnung Text ↔ Audio', () => {
  const segs = ['Intro', 'Strophe', 'Refrain', 'Strophe', 'Refrain', 'Bridge', 'Refrain', 'Outro'].map(label => ({ label }));
  const text = ['Strophe', 'Refrain', 'Strophe', 'Refrain', 'Refrain'].map(type => ({ type }));
  assert.deepEqual(alignSections(text, segs), [-1, 0, 1, 2, 3, -1, 4, -1]);
  // weniger Refrains im Text als in der Demo: frühere Zuordnung gewinnt
  const t2 = ['Strophe', 'Refrain', 'Strophe', 'Refrain'].map(type => ({ type }));
  assert.deepEqual(alignSections(t2, segs), [-1, 0, 1, 2, 3, -1, -1, -1]);
});
