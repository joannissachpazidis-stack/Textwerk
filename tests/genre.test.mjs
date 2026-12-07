import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, songCheck, styleOf, mkLine, parse, secType, vseq, rhymeDensity, punchOf, ownRhymes, nextTarget, LIMITS } from '../src/text.js';

// Eigene Beispieltexte: einer klingt nach Baukasten, die anderen nach echten Situationen.
const KI_DE = `[Strophe 1]
Im Neonlicht der Ewigkeit
Flüstert die Seele leise deinen Namen
Wie ein Schatten in der Dunkelheit
Tanzen wir durch die Scherben unserer Träume

[Refrain]
Wir sind unzerbrechlich, wir sind frei
Aus der Asche steigen wir empor
Die Zeit steht still, der Schmerz ist bald vorbei
Wie ein Phönix, wie ein Feuer in mir

[Strophe 2]
Die Stille schreit in meinem Herzen
Ich bin so einsam und verloren
Wie ein Echo in der Unendlichkeit
Sprengen wir die Ketten, Hand in Hand`;

const KI_EN = `[Verse 1]
Through the darkness I can feel the fire inside
Echoes of the past are whispering my name
Like a phoenix rising from the ashes of my pride
Shattered dreams are burning in the endless flame

[Chorus]
We will never fall, we are unbreakable
Breaking all the chains that hold us down
Together we rise, our souls on fire
Lost in the dark, but now we're found`;

const MC_EN = `[Verse 1]
Your number's still the third one in my phone
I never had the guts to scroll that far
Your brother sold the Honda that you drove
I still check every parking lot for your car

[Chorus]
Pick up, pick up
It's four in the morning and I'm still awake
Pick up, pick up
Tell me the static is just a mistake

[Verse 2]
They gave your jacket back in a plastic bag
The hospital smell won't wash out of the sleeve
I wear it to the gas station, to the bank
Like it could stop me if I try to leave

[Breakdown]
Pick up the phone
Pick up the phone

[Chorus]`;

const RAP_DE = `[Part 1]
Ich lauf durch den Block mit dem Kopf voller Pläne
Die Augen sind rot, doch der Stoff ist nicht Träne
Mein Vater war Koch, ich verkoch nur die Szene
Der Ofen ist hot, wenn ich vor dir dann stehe
Zehn Jahre im Loch, jetzt verkauf ich die Säle
Kein Wort ist geborgt, jedes Wort hat Gewicht
Die Mieten sind hoch, doch ich zahl in Bar Licht
Und ich roll durch die Stadt, bis der Morgen anbricht

[Hook]
Alles auf Rot, alles auf Rot
Wir sind nicht tot, wir sind nicht tot`;

const PLAIN_DE = `[Strophe 1]
Ich bin heute morgen früh aufgestanden
Habe mir einen Kaffee in der Küche gemacht
Dann bin ich mit dem Fahrrad zur Arbeit gefahren
Und habe den ganzen Tag am Computer gesessen`;

test('Abschnittstypen für Metal und Rap', () => {
  assert.equal(secType('Breakdown'), 'Breakdown');
  assert.equal(secType('Post-Chorus'), 'Post-Chorus');
  assert.equal(secType('Hook'), 'Refrain');
  assert.equal(secType('Part 2'), 'Strophe');
  assert.equal(secType('Pre-Chorus'), 'Pre-Chorus');
});

test('Ad-libs in Klammern zählen nicht', () => {
  const l = mkLine('Ich bin wach (yeah, yeah)', 0, 'de');
  assert.equal(l.syl, 3);
  assert.equal(l.end, 'wach');
  assert.deepEqual(l.ad, ['yeah', 'yeah']);
  const secs = parse('[Hook]\nAlles auf Rot\n(skrrt)\nAlles auf Rot', 'de');
  assert.equal(secs[0].lines.length, 2);
  assert.deepEqual(secs[0].lines[0].ad, ['skrrt']);
});

test('Vokalfolgen', () => {
  assert.deepEqual(vseq('Regen', 'de'), ['e', '@']);
  assert.deepEqual(vseq('verbrennt', 'de'), ['@', 'e']);
  assert.deepEqual(vseq('glauben', 'de'), ['U', '@']);
  assert.deepEqual(vseq('night', 'en'), vseq('light', 'en'));
  assert.deepEqual(vseq('fire', 'en'), ['AI']);
  assert.deepEqual(vseq('mistake', 'en').slice(-1), vseq('awake', 'en').slice(-1));
});

test('Reimdichte und Mehrsilber: dichter Rap-Part schlägt Alltagsprosa', () => {
  const rap = analyze(RAP_DE, 'de', '90', '4/4', 1), plain = analyze(PLAIN_DE, 'de', '90', '4/4', 1);
  assert.ok(rap.rd.d >= LIMITS.rdRap, `Rap ${rap.rd.d}`);
  assert.ok(plain.rd.d < LIMITS.rdTrap, `Prosa ${plain.rd.d}`);
  assert.ok(rap.rd.multi.length >= 4);
  // „bis die Nacht“ / „wir sind wach“: drei gleiche Vokale über Wortgrenzen
  const r = rhymeDensity(parse('[A]\nBis die Nacht verbrennt\nWir sind laut, wir sind wach', 'de')[0].lines.map((l, i) => ({ ...l, i })), 'de');
  assert.ok(r.multi.some(m => m.w === 'wach' && m.to === 'Nacht' && m.n >= 2));
});

test('Punch: harte Anlaute', () => {
  const hard = punchOf(parse('[A]\nBrich den Knochen, kick die Tür\nTritt den Dreck zurück', 'de')[0].lines, 'de');
  const soft = punchOf(parse('[A]\nIch fühle mich so leer und allein\nWie Wellen in der Stille', 'de')[0].lines, 'de');
  assert.ok(hard.plos > LIMITS.plosOk, `hart ${hard.plos}`);
  assert.ok(soft.plos < LIMITS.plosMid, `weich ${soft.plos}`);
});

test('KI-Vibe: Baukasten-Texte hoch, echte Situationen niedrig', () => {
  const de = analyze(KI_DE, 'de', '', '4/4', 2), en = analyze(KI_EN, 'en', '', '4/4', 2), mc = analyze(MC_EN, 'en', '', '4/4', 2), rap = analyze(RAP_DE, 'de', '', '4/4', 1);
  assert.equal(de.vibe.level, 'hoch');
  assert.equal(en.vibe.level, 'hoch');
  assert.equal(mc.vibe.level, 'niedrig');
  assert.equal(rap.vibe.level, 'niedrig');
  const cats = new Set(de.vibe.hits.map(h => h.cat));
  for (const c of ['phr', 'ai', 'pers', 'emo', 'rhy', 'sim']) assert.ok(cats.has(c), c);
  // Personifikation, Fundstelle und Frage
  const p = de.vibe.hits.find(h => h.cat === 'pers' && /Stille schreit/.test(h.t));
  assert.ok(p && p.where === 'Strophe 2, Z. 1' && p.q);
  // Treffer-Positionen stimmen mit dem Zeilentext überein
  de.flat.forEach(l => l.lx.marks.forEach(m => assert.equal(l.text.substr(m.at, m.len), m.t)));
  assert.ok(de.vibe.hits.find(h => /Schatten/.test(h.t)).q.startsWith('Wessen Schatten'));
  // konkrete Details
  assert.ok(mc.vibe.con > 0.5 && en.vibe.con < 0.3);
});

// Gemischter Song: Rap-Strophe ohne Stil im Namen, gesungener Refrain, Breakdown
const MIX_DE = `[Strophe 1]
Ich lauf durch den Block mit dem Kopf voller Pläne
Die Augen sind rot, doch der Stoff ist nicht Träne
Mein Vater war Koch, ich verkoch nur die Szene
Der Ofen ist hot, wenn ich vor dir dann stehe

[Refrain]
Ruf mich an, ruf mich an
Um halb vier am Kanal
Ruf mich an, ruf mich an
Nur noch ein letztes Mal

[Breakdown]
Kein Ton, kein Takt
Kopf gegen Beton`;

const st = R => Object.fromEntries(R.crit.map(c => [c.id, c.st]));
const sty = R => Object.fromEntries(R.secs.map(x => [x.sec.name, x.id]));

test('Stil pro Abschnitt: aus Name, Typ und Text', () => {
  const mc = songCheck(analyze(MC_EN, 'en', '140', '4/4', 2), { lang: 'en', bpm: 140, title: 'Pick Up' });
  assert.deepEqual(sty(mc), { 'Verse 1': 'sung', Chorus: 'sung', 'Verse 2': 'sung', Breakdown: 'shout' });
  const mix = songCheck(analyze(MIX_DE, 'de', '90', '4/4', 1), { lang: 'de', bpm: 90, title: 'Ruf mich an' });
  assert.deepEqual(sty(mix), { 'Strophe 1': 'rap', Refrain: 'sung', Breakdown: 'shout' });
  assert.equal(mix.secs[0].how, 'auto');
  // Überschrift und Hand schlagen die Erkennung
  const named = analyze('[Bridge Scream]\nIch sehe dich im Licht der alten Stadt\nUnd warte hier, bis jemand mich vergisst', 'de', '', '4/4', 2);
  assert.equal(styleOf(named.secs[0], { lang: 'de' }).id, 'shout');
  const man = songCheck(analyze(MC_EN, 'en', '140', '4/4', 2), { lang: 'en', bpm: 140, styles: { 'Verse 1': 'shout' } });
  assert.equal(sty(man)['Verse 1'], 'shout');
  assert.equal(man.secs[0].how, 'du');
});

test('Messlatte: jedes Kriterium dort, wo es hingehört', () => {
  const mc = songCheck(analyze(MC_EN, 'en', '140', '4/4', 2), { lang: 'en', bpm: 140, title: 'Pick Up' });
  const ki = songCheck(analyze(KI_EN, 'en', '140', '4/4', 2), { lang: 'en', bpm: 140, title: 'Rise' });
  assert.ok(mc.ok >= mc.total - 1, `${mc.ok}/${mc.total}`);
  assert.ok(ki.ok <= mc.ok - 3, `${ki.ok}/${ki.total}`);
  assert.equal(st(mc).callout, 'ok');
  assert.equal(st(mc).tech, undefined); // kein Rap-Part, also keine Reimtechnik-Pflicht
  assert.equal(st(ki).vibe, 'bad');
  // Mischung: Reimtechnik nur im Rap-Part, Sangbarkeit im gesungenen Refrain, Callout im Breakdown
  const mix = songCheck(analyze(MIX_DE, 'de', '90', '4/4', 1), { lang: 'de', bpm: 90, title: 'Ruf mich an' });
  for (const id of ['tech', 'sing', 'rhyme', 'callout', 'contrast']) assert.ok(id in st(mix), id);
  assert.equal(st(mix).tech, 'ok');
  assert.equal(st(mix).callout, 'ok');
  assert.equal(st(mix).contrast, 'ok');
  assert.equal(mix.crit.find(c => c.id === 'tech').scope, 'Rap');
  const rap = songCheck(analyze(RAP_DE, 'de', '90', '4/4', 1), { lang: 'de', bpm: 90 });
  assert.equal(st(rap).tech, 'ok');
  assert.equal(st(rap).var, 'bad'); // alle Zeilen gleich lang
  assert.equal(st(songCheck(analyze(RAP_DE, 'de', '', '4/4', 1), { lang: 'de' })).dens, 'na');
  assert.equal(songCheck(analyze('', 'de', '', '4/4', 2), {}).total, 0);
});

test('Reime aus dem eigenen Wortschatz', () => {
  const r = ownRhymes('Haus', 'de', 'Raus aus der Maus. Ich bin draußen, der Hauch, das Haus, die Hand');
  assert.deepEqual(r.pure, ['Raus', 'Maus']);
  assert.ok(r.near.includes('Hauch'));
  assert.ok(!r.pure.includes('Haus') && !r.pure.includes('aus'));
});

test('Ziel für die nächste Zeile', () => {
  const A = analyze('[Strophe 1]\nDie Straßen glänzen nach dem Regen\nIch zähl die Lichter bis nach Haus\nIch hab so viel noch nicht gesagt\nUnd morgen früh sieht\'s anders aus\n\n[Strophe 2]\nIm Treppenhaus riecht es nach dir\nDein Lachen hängt noch an der Wand\nIch schreib dir Zeilen ohne Ende', 'de', '96', '4/4', 2);
  const t = nextTarget(A, A.flat.length - 1);
  assert.equal(t.syl, 8);
  assert.equal(t.word, 'Wand');
  assert.equal(t.from, 'Strophe 1');
  const B = analyze('[Strophe]\nIch zähl die Lichter bis nach Haus\nDie Ampel springt auf Rot', 'de', '', '4/4', 2);
  assert.equal(nextTarget(B, 1).word, 'Haus'); // Kreuzreim: der ältere offene Partner
});
