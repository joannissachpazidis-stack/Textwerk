import test from 'node:test';
import assert from 'node:assert/strict';
import { sylDe, sylEn, rhymeKey, analyze, klangLine, mkLine, coachLines, lineDiff, stressedVowel } from '../src/text.js';

const SONG = `[Strophe 1]
Die Straßen glänzen nach dem Regen
Ich zähl die Lichter bis nach Haus
Ich hab so viel noch nicht gesagt
Und morgen früh sieht's anders aus

[Refrain]
Lass das Radio an
Bis die Nacht verbrennt
Wir sind laut, wir sind wach
Bis uns keiner mehr kennt

[Strophe 2]
Im Treppenhaus riecht es noch nach Erinnerung
Dein Lachen hängt noch an der Wand
Ich schreib dir Zeilen ohne Ende
Und keine davon hält die Hand

[Refrain]`;

test('Silben (Deutsch/Englisch)', () => {
  assert.equal(sylDe('Erinnerung'), 4);
  assert.equal(sylDe('Treppenhaus'), 3);
  assert.equal(sylDe('Radio'), 3);
  assert.equal(sylEn('searching'), 2);
  assert.equal(sylEn('night'), 1);
});

test('Reimschlüssel', () => {
  assert.equal(rhymeKey('Haus', 'de'), rhymeKey('aus', 'de'));
  assert.equal(rhymeKey('Wand', 'de'), rhymeKey('Hand', 'de'));
  assert.equal(rhymeKey('verbrennt', 'de'), rhymeKey('kennt', 'de'));
  assert.equal(rhymeKey('Regen', 'de'), rhymeKey('legen', 'de'));
  assert.equal(rhymeKey('night', 'en'), rhymeKey('light', 'en'));
  assert.notEqual(rhymeKey('Haus', 'de'), rhymeKey('Hand', 'de'));
});

test('Analyse: Reimschema, Parallel-Warnung, Wiederholung, Slots', () => {
  const A = analyze(SONG, 'de', '96', '4/4', 2);
  assert.equal(A.secs[0].scheme, 'x A x A');
  assert.equal(A.secs[1].scheme, 'a B a B');
  assert.equal(A.flat[8].syl, 12);
  assert.equal(A.flat[8].off, 9);
  assert.ok(A.warn.some(w => /Strophe 2, Zeile 1/.test(w.t)));
  assert.equal(A.secs[3].repeat, true);
  assert.equal(A.flat[0].slot, 'Strophe 1#0');
  assert.equal(A.stats.dur, 80); // 16 gesungene Zeilen × 8 Schläge bei 96 BPM
});

test('Klang: Konsonantenhäufung, Alliteration, Binnenreim, Endvokal', () => {
  const k1 = klangLine(mkLine('Ich rannte nachts schreiend durch den Herbststurm', 0, 'de'), 'de', null, false);
  assert.ok(k1.clus.some(c => /nachts schreiend/.test(c)));
  assert.ok(k1.clus.includes('Herbststurm'));
  const k2 = klangLine(mkLine('Lichter leuchten leise über dem Land', 0, 'de'), 'de', null, false);
  assert.ok(k2.allit.length >= 1);
  const k3 = klangLine(mkLine('Im Haus brennt Licht, die Maus ist still', 0, 'de'), 'de', null, false);
  assert.ok(k3.inrh.length >= 1);
  assert.equal(stressedVowel('Nacht', [1], 'de').cls, 'o');
  assert.equal(stressedVowel('Licht', [1], 'de').cls, 'c');
  assert.equal(stressedVowel('night', [1], 'en').cls, 'o');
});

test('Coach-Zeilen aus Antwort ziehen', () => {
  const t = `### Varianten
1. **Näher am Gefühl:** „Im Flur hängt noch dein Lachen fest“ (8)
- Bildhafter: "Die Treppe riecht nach letztem Mai" (8 Silben)
- Einfacher – Im Haus riecht's noch nach dir (7)
Warum: kürzer und klarer.`;
  assert.deepEqual(coachLines(t), ['Im Flur hängt noch dein Lachen fest', 'Die Treppe riecht nach letztem Mai', "Im Haus riecht's noch nach dir"]);
});

test('Zeilen-Diff', () => {
  const d = lineDiff('a\nb\nc', 'a\nx\nc\nd');
  assert.deepEqual(d, [['=', 'a'], ['-', 'b'], ['+', 'x'], ['=', 'c'], ['+', 'd']]);
});
