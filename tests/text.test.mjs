import test from 'node:test';
import assert from 'node:assert/strict';
import { sylDe, sylEn, rhymeKey, analyze, klangLine, mkLine, coachLines, lineDiff, stressedVowel, writeSpot, placeLines, nextLines } from '../src/text.js';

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

test('Vorschläge am Cursor: Stelle, Einsetzen, Antwort lesen', () => {
  const T = '[Verse 1]\nI left the porch light on\n\n[Chorus]\n\n[Verse 2]\nfirst line\n(SCREAM)\nsecond line\n';
  // Zeilen: 0 [Verse 1], 1 Text, 2 leer, 3 [Chorus], 4 leer, 5 [Verse 2], 6 first line, 7 (SCREAM), 8 second line, 9 leer
  const w = (li, o) => assert.deepEqual(writeSpot(T, li, 'en'), o, `Zeile ${li}`);
  w(2, { kind: 'write', at: 2, ins: false, hl: 0, name: 'Verse 1', n: 1 });
  w(0, { kind: 'none' }); w(3, { kind: 'write', at: 4, ins: true, hl: 3, name: 'Chorus', n: 0 }); w(4, { kind: 'write', at: 4, ins: false, hl: 3, name: 'Chorus', n: 0 });
  w(1, { kind: 'line', li: 1, hl: 0, name: 'Verse 1', n: 0, at: 2, ins: true });
  w(7, { kind: 'line', li: 6, hl: 5, name: 'Verse 2', n: 0, at: 8, ins: true }); // auf dem Scream-Layer: die Zeile darüber, die nächste kommt nach dem Layer
  w(9, { kind: 'write', at: 9, ins: false, hl: 5, name: 'Verse 2', n: 2 });
  assert.deepEqual(writeSpot('[Chorus]\n', 0, 'en'), { kind: 'write', at: 1, ins: true, hl: 0, name: 'Chorus', n: 0 }, 'leere Überschrift');
  assert.deepEqual(writeSpot('[A]\nx y\n\n\n[B]\ny z', 3, 'en'), { kind: 'gap' }, 'zweite leere Zeile gehört keinem Abschnitt');
  assert.equal(writeSpot('', 0, 'en').kind, 'write'); assert.equal(writeSpot('', 0, 'en').n, 0);
  // Einsetzen: leere Zeile ersetzen, vor einer Überschrift bleibt eine leere Zeile für den Cursor
  let r = placeLines(T, writeSpot(T, 2, 'en'), ['New line']);
  assert.deepEqual(r.lines.slice(0, 5), ['[Verse 1]', 'I left the porch light on', 'New line', '', '[Chorus]']); assert.equal(r.caret, 3);
  r = placeLines('[Chorus]', writeSpot('[Chorus]', 0, 'en'), ['Hook', '(HOOK)']); assert.deepEqual(r.lines, ['[Chorus]', 'Hook', '(HOOK)', '']); assert.equal(r.caret, 3);
  r = placeLines(T, writeSpot(T, 6, 'en'), ['between']); assert.deepEqual(r.lines.slice(6, 10), ['first line', '(SCREAM)', 'between', 'second line']); assert.equal(r.caret, 8, 'Text folgt: Cursor am Ende der neuen Zeile');
  // Antwort des Coachs lesen: Richtung, Anführungszeichen, Silbenzahl, Scream-Layer
  const a = nextLines('Hier drei Ideen:\n1) „I counted cars on Route 9“ || konkret\n2) **Your coat still on the hook** (7) || Detail\n3) We never said goodnight (NEVER SAID IT) ‖ Dreh\n4) zu viel');
  assert.deepEqual(a, [{ t: 'I counted cars on Route 9', ly: '', why: 'konkret' }, { t: 'Your coat still on the hook', ly: '', why: 'Detail' }, { t: 'We never said goodnight', ly: 'NEVER SAID IT', why: 'Dreh' }]);
  assert.deepEqual(nextLines('1) Leave the light on (yeah)'), [{ t: 'Leave the light on (yeah)', ly: '', why: '' }], 'Ad-lib in Kleinbuchstaben bleibt in der Zeile');
});
