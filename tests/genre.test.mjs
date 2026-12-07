import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, songCheck, styleOf, voiceOf, holdOf, mkLine, parse, secType, vseq, rhymeDensity, punchOf, ownRhymes, nextTarget, stress, syl, stressedVowel, lexLine, LIMITS } from '../src/text.js';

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

// Modern Metalcore auf Englisch: Shouts in GROSSBUCHSTABEN, breite Cleans dazwischen
const MIXED_EN = `[Verse 1]
Your number's still the third one in my phone
I never had the guts to scroll that far

[Chorus]
PICK UP, PICK UP
I leave the porch light on all night
(ALL NIGHT)
Like you could still pull in the drive
(PULL IN THE DRIVE)

[Chorus]

[Breakdown]
PICK UP THE PHONE
PICK UP THE PHONE`;

// Der alte Refrain: Clean und Shout nur im Wechsel, ohne Scream-Layer
const ALT_EN = `[Chorus]
PICK UP, PICK UP
I leave the porch light on all night
PICK UP, PICK UP
Like you could find your way back home`;

const WEAK_EN = `[Verse 1]
I kept the keys you left on the kitchen floor
Counting cars until the morning came

[Chorus]
I think it is the little things that kill me
In every single minute I just sit here
CAN'T YOU SEE IT IN MY EYES THAT I AM STILL HERE WAITING
I keep it in`;

test('Englisch: Betonung und Vokale für lange Töne', () => {
  const st = w => stress(w, syl(w, 'en'), 'en').join('');
  assert.equal(st('away'), '01'); assert.equal(st('attack'), '01'); assert.equal(st('mistake'), '01');
  assert.equal(st('anger'), '10'); assert.equal(st('after'), '10'); assert.equal(st('under'), '10');
  assert.equal(syl('smile', 'en'), 1); assert.equal(syl('whole', 'en'), 1); assert.equal(syl('table', 'en'), 2);
  const cls = w => stressedVowel(w, stress(w, syl(w, 'en'), 'en'), 'en').cls;
  for (const w of ['sky', 'cry', 'die', 'night', 'home', 'stay', 'heart', 'far', 'alone']) assert.equal(cls(w), 'o', w);
  // Endvokal trägt das Wort, damit die Anzeige „night“ statt „i“ zeigen kann
  const e = analyze('[Chorus]\nI leave the porch light on all night', 'en', '', '4/4', 2).flat[0].kl.end;
  assert.equal(e.w, 'night'); assert.equal(e.cls, 'o');
  for (const w of ['love', 'blood', 'come', 'under', 'learn']) assert.equal(cls(w), 'm', w);
  for (const w of ['free', 'new', 'move', 'field']) assert.equal(cls(w), 'c', w);
});

test('GROSSBUCHSTABEN sind Shouts, gemischte Refrains erkannt', () => {
  assert.equal(mkLine('PICK UP THE PHONE (yeah)', 0, 'en').caps, true);
  assert.equal(mkLine('I know', 0, 'en').caps, false);
  const A = analyze(MIXED_EN, 'en', '146', '4/4', 2), R = songCheck(A, { lang: 'en', bpm: 146, title: 'Pick Up' });
  const by = Object.fromEntries(R.secs.map(x => [x.sec.name, x]));
  assert.equal(by.Chorus.id, 'mix'); assert.equal(by.Chorus.how, 'caps'); assert.equal(by.Breakdown.id, 'shout'); assert.equal(by['Verse 1'].id, 'sung');
  const B = analyze(ALT_EN, 'en', '146', '4/4', 2), y = styleOf(B.secs[0], { lang: 'en' });
  assert.deepEqual(B.secs[0].lines.map(l => voiceOf(l, y.id, y.all)), ['shout', 'clean', 'shout', 'clean']);
  // Großschreibung macht nicht jedes Wort zu einem Namen
  assert.equal(lexLine(mkLine('PICK UP THE PHONE', 0, 'en'), 'en').f.con, 1);
  // Überschrift schlägt Großbuchstaben, „mix“ im Namen auch ohne
  assert.equal(styleOf(parse('[Chorus clean]\nSTAY\nStay a while', 'en')[0], { lang: 'en' }).id, 'sung');
  assert.equal(styleOf(parse('[Chorus clean/scream]\nStay a while', 'en')[0], { lang: 'en' }).id, 'mix');
});

test('Breite Refrains: wenige Silben, haltbare Vokale, Shouts kurz und hart', () => {
  const st = R => Object.fromEntries(R.crit.map(c => [c.id, c.st]));
  const good = songCheck(analyze(MIXED_EN, 'en', '146', '4/4', 2), { lang: 'en', bpm: 146, title: 'Pick Up' });
  for (const id of ['wide', 'sing', 'layer', 'punch', 'callout', 'rhyme']) assert.equal(st(good)[id], 'ok', id);
  const weak = songCheck(analyze(WEAK_EN, 'en', '146', '4/4', 2), { lang: 'en', bpm: 146 });
  assert.notEqual(st(weak).wide, 'ok'); assert.equal(st(weak).sing, 'bad'); assert.equal(st(weak).callout, 'bad'); assert.notEqual(st(weak).layer, 'ok');
  const A = analyze(MIXED_EN, 'en', '146', '4/4', 2);
  assert.ok(holdOf(A.secs[1].lines.filter(l => !l.caps)) > holdOf(analyze(WEAK_EN, 'en', '', '4/4', 2).secs[1].lines), 'Haltevokale');
});

test('Clean und Scream gleichzeitig: Layer in Klammern, Wechsel nur als Akzent', () => {
  const st = R => Object.fromEntries(R.crit.map(c => [c.id, c]));
  // (GROSSBUCHSTABEN in Klammern) unter einer Zeile = Scream gleichzeitig, zählt nicht zu den Silben
  const A = analyze(MIXED_EN, 'en', '146', '4/4', 2), ch = A.secs[1].lines;
  assert.equal(ch.length, 3); assert.deepEqual(ch[1].layer, ['ALL', 'NIGHT']); assert.equal(ch[1].syl, 8); assert.equal(ch[1].lli, 7);
  assert.deepEqual(mkLine('I leave the light on (ALL NIGHT) (yeah)', 0, 'en').layer, ['ALL', 'NIGHT']);
  assert.deepEqual(mkLine('I leave the light on (yeah)', 0, 'en').layer, []);
  const R = songCheck(A, { lang: 'en', bpm: 146, title: 'Pick Up' }), y = R.secs.find(x => x.sec.name === 'Chorus');
  assert.equal(y.id, 'mix'); assert.equal(y.all, false); assert.match(y.why, /2 Zeilen mit Scream gleichzeitig, 1 nur geschrien/);
  assert.deepEqual(ch.map(l => voiceOf(l, y.id, y.all)), ['shout', 'both', 'both']);
  assert.equal(st(R).layer.val, '2 Zeilen gleichzeitig, 1 im Wechsel');
  // Layer-Zeilen zählen zu Breite und Sangbarkeit, nicht zu Punch und Callout
  assert.ok(!st(R).punch.lines.includes(ch[1].i));
  // Überschrift: ganzer Abschnitt gleichzeitig
  for (const h of ['Chorus layered', 'Chorus clean + scream', 'Refrain gleichzeitig', 'Chorus scream & clean']) {
    const sec = parse(`[${h}]\nStay a while\nDon't go\nNO`, 'en')[0], z = styleOf(sec, { lang: 'en' });
    assert.equal(z.id, 'mix', h); assert.equal(z.all, true, h); assert.deepEqual(sec.lines.map(l => voiceOf(l, z.id, z.all)), ['both', 'both', 'shout'], h);
  }
  assert.equal(styleOf(parse('[Verse 2 doubletime]\nfast', 'en')[0], { lang: 'en' }).id, 'rap');
  // Clean + Shout ohne jede Markierung: gleichzeitig, nicht „nicht messbar“
  const man = songCheck(analyze('[Chorus]\nStay a while\nDon\'t go', 'en', '', '4/4', 2), { lang: 'en', styles: { Chorus: 'mix' } });
  assert.equal(man.secs[0].all, true); assert.equal(st(man).layer.val, '2 Zeilen gleichzeitig');
  // Nur im Wechsel: geht, aber der Tipp schlägt einen Layer vor
  const alt = st(songCheck(analyze(ALT_EN, 'en', '146', '4/4', 2), { lang: 'en', bpm: 146 })).layer;
  assert.equal(alt.st, 'mid'); assert.match(alt.tip, /gleichzeitig/);
  // Eigene Scream-Zeile mit mehr Silben als die Clean-Zeile: Wörter verschwimmen
  const clash = st(songCheck(analyze('[Chorus]\nStay home\n(I WILL NEVER EVER LET THIS PLACE GO DOWN)\nGo slow', 'en', '', '4/4', 2), { lang: 'en' })).layer;
  assert.equal(clash.st, 'bad'); assert.match(clash.tip, /mehr Silben/);
  // Enge Vokale, wo beide Stimmen laufen
  const thin = st(songCheck(analyze('[Chorus layered]\nI set you free\nYou walk on through\nI keep it in', 'en', '', '4/4', 2), { lang: 'en' })).layer;
  assert.notEqual(thin.st, 'ok'); assert.match(thin.tip, /engen Vokal/);
});
