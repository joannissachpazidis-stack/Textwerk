# Textwerk – Leitfaden für Claude Code

Textwerk ist eine Songwriting-Werkstatt als Web-App. Ein Song beginnt mit der Demo (meist ein WAV-Bounce aus Logic): Analyse, dann Einschätzung und Setting, dann Texten mit der Demo im Deck über dem Text, Loops und Zeilen auf der Zeitachse. Sie analysiert Songtexte (Silben, Betonung, Reime, Klang, Sinn) und Demo-Aufnahmen (Tempo, Tonart, Energie, Form und was im Mix passiert: Schlagzeug-Feel, Gitarren, Chugs, Flächen, Low End, Breite, Akkorde, Stimmung). Die Demos sind fast immer reine Instrumentals; Stimmen darin sind Stilmittel und werden nicht ausgewertet. Takt 1 ist immer der Anfang der Datei, so wird aus Logic gebounct. Sie misst Texte an den Regeln von Metalcore, Hardcore, Deathcore, Trap, Rap und Pop, ohne dass man ein Genre wählt: Die Person mischt Genres, deshalb bekommt jeder Abschnitt einen Stil (Rap, Clean, Clean + Shout, Shout) und wird an dessen Handwerk gemessen. Schwerpunkt ist Modern Metalcore auf Englisch (Make Them Suffer, Landmarks, Sleep Token, Bad Omens): Refrains meist mit Clean und Scream gleichzeitig (Layer), damit sie größer und breiter wirken, ab und zu ein Wechsel als Akzent, manchmal nur clean. Englisch ist deshalb die Standardsprache. Außerdem erkennt sie KI-typische Floskeln. Ein KI-Coach schlägt Zeilen, Reime und Hooks vor, nach Regeln gegen KI-Klang. Die Oberfläche ist komplett auf Deutsch und wird vor allem auf dem iPhone genutzt.

Die Live-App läuft als **claude.ai-Artifact** („Textwerk Songwriting“). Dieses Repo ist die Quelle dafür.

## Aufbau

```
index.html        Markup: Kopfleiste, Schreiben mit Deck, Dock (Demo, Schreiben, Flow, Check, Coach), zwei Sheets
styles.css        Gestaltung, Hell/Dunkel über light-dark(); das Deck ist immer Gehäuse-Schwarz
src/app.js        Oberfläche, Speicher, Ablauf Demo → Setting → Texten, Coach, Mitlesen mit Klick (DOM)
src/deck.js       Deck: Wiedergabe (WebAudio), Übersicht, Detail mit Takt-Lineal, Loops, Einklopfen (DOM, Canvas)
src/text.js       Textanalyse, Stile, Messlatte, KI-Vibe – reine Funktionen, kein DOM
src/audio.js      Audioanalyse – reine Funktionen auf Float32Array, kein DOM: Tempo, Tonart, Energie, Form
src/mix.js        Mix-Analyse – reine Funktionen: Schlagzeug, Schichten, Bass, Akkorde, Stimmung, Beschreibung; analyzeAll bündelt alles
src/song.js       Text ↔ Demo: Takt-Raster, Zeitplan der Zeilen, Einschätzung, Setting-Listen – reine Funktionen
src/worker.js     Web Worker: ruft analyzeAll auf, meldet Schritte für den Fortschritt
tests/            node:test-Tests, synthetisches Audio in tests/synth.mjs
```

Keine Abhängigkeiten, kein Build-Schritt. ES-Module direkt im Browser.

## Befehle

- `npm test`: alle Tests (Node 20+)
- `npm run serve`: lokaler Server auf http://localhost:8080. ES-Module laden nicht über `file://`.

Lokal gibt es kein `window.claude`. Die App speichert dann nur in localStorage, und der Coach ist ausgeschaltet. Das ist gewollt und muss so funktionieren.

## Artifact-Laufzeit (window.claude.use)

Die App nutzt drei deklarierte Fähigkeiten. Jede kann `null` liefern, also immer einen Fallback vorsehen:

- `db`: Songs liegen privat pro Person unter `data/users/<uid>/<songId>`. Pro Dokument gelten höchstens 256 KiB, deshalb die Grenzen `MAX_VERSIONS = 12`, `MAX_ALTS = 12` und `MAX_COACH = 6` in app.js. Pro Dokument immer nur ein Schreibvorgang auf einmal (`dbWrite` reiht sie ein).
- `user`: liefert `id()` für den Pfad.
- `sample`: der KI-Coach. Der Prompt muss alles enthalten (er hat kein Gedächtnis), Antworten werden gestreamt. Den Fehlercode `not_granted` (keine Freigabe) und den Fall `rate_limited` behandeln. Deklariert mit `images: true`: Die Einschätzung hängt ein Spektrogramm als PNG an (`specPng`), aber nur, wenn `sample.limits()` Bilder erlaubt.

Regeln der Artifact-Seite: keine Netzwerkanfragen außer Google Fonts und den CDNs cdnjs, jsdelivr und unpkg. Kein `alert`, `confirm` oder `prompt`, stattdessen eigene Dialoge im Seitenlayout. Kein `<a download>`. Mikrofon und Kamera sind gesperrt, Datei-Eingaben gehen. Werte aus Speicher oder KI **nie** ungeprüft als HTML einsetzen, immer über `esc()` bzw. `textContent`.

Die Demo-Datei passt weder in `db` (256 KiB) noch in Assets (kein Audio). Sie bleibt auf dem Gerät: IndexedDB `textwerk`, Store `demos`, Schlüssel Song-ID, höchstens vier Dateien (Liste in localStorage `textwerk.demos`), alles in try/catch. Fehlt sie, zeigt das Deck „Datei wählen“ (`#dkLink`). Eine Datei mit gleicher Länge und gleichem Namen oder gleicher Größe wird nur verbunden. Eine neue Fassung mit gleicher Länge wird neu analysiert, behält aber Form, Loops und eingeklopfte Zeiten. Neben der Datei liegt dort das Spektrogramm (`spec`, `specHz`, 48 × 480 Werte), weil es für `db` zu groß wäre. Abspielen startet nur aus einem Klick (AudioContext); `navigator.audioSession.type = 'playback'` lässt iOS auch bei Stummschalter spielen. Der Worker wird aus der eigenen Datei erzeugt (`new URL('./worker.js', import.meta.url)`), schlägt das fehl, läuft `analyzeAll` im Haupt-Thread. Keine Lookbehind-Regex (älteres Safari).

## Oberfläche

- Ablauf: Ein neuer Song (und jeder ohne Text und ohne Setting, `homeTab`) öffnet den Reiter Demo mit drei Schritten (`step`: demo, set, write).
  - Demo (`renderDemo`): Drop-Zone, Analyse im Worker mit Fortschritt (`PSTEPS`: Lesen, Tempo, Tonart, Energie, Schlagzeug, Instrumente, Akkorde, Form, Wellenform). Danach Werte (Tempo mit ½/×2, Tonart, tiefster Riff-Ton mit Stimmung, Länge), die Karte „Was im Song passiert“ (`arrHTML`: Überblick in Sätzen, Abschnitts-Streifen, Spuren Schlagzeug, Low End, Gitarren, Stakkato, Flächen, Höhen, Breite als Balken pro Takt, Spektrogramm; Tipp liest den Takt ab) und der Form-Editor (`formHTML`, `renderForm`): ein Streifen mit Wellenform, Abschnitten als Blöcken und Griffen an den Grenzen (`feDown`: Griff in 22 px Nähe ziehen, auf Takte gerastet; sonst wählt ein Tipp den Abschnitt), darunter der gewählte Abschnitt (`formSel`) mit ▶ zum Loopen, ‹ › für Anfang, Ende und Verschieben um einen Takt, Art und Text-Zuordnung als Auswahl, Teilen (am Playhead, sonst in der Mitte), Verbinden mit dem vorherigen oder nächsten, und die Liste aller Abschnitte mit einem Satz pro Abschnitt (Tipp wählt aus). Jede Änderung läuft über `commitStruct` und lässt sich mit „Rückgängig“ zurücknehmen (`undoOf`, bis zu 30 Schritte pro Song, nur im Speicher). Die Rechnerei steckt in song.js (`moveEdge`, `nudgeSeg`, `splitSeg`, `mergeSeg`, `edgeNear`). ½/×2 analysiert mit dem neuen Tempo neu (`reanalyze`), behält aber die Form.
  - Setting (`renderSet`): Einschätzung aus `assess()` (Genre-Nähe, Hinweise, Textplan), dazu der Coach mit `ASSESS`. Er startet einmal von selbst, danach über „Neu einschätzen“. Darunter die Abfrage `#brief` mit Feeling (`FEELS`, bis 3; Punkt = Vorschlag), Stil-Zutaten (`GENRES`), Refrain (`VOICES`), Perspektive (`PERSP`), Sprache, Thema (= `mood`) und Absicht.
  - „Setting übernehmen“ (`startWriting`): Ist der Text leer, entsteht aus der Form ein Gerüst (`skeletonOf`). Der Cursor springt in den ersten Abschnitt mit Text, und dessen Stelle loopt.
- Deck (deck.js, `createDeck(top, body, hooks)`): `#dkTop` klebt (Transport mit Takt.Schlag, Zeit, laufender Zeile, Loop, Übersicht mit Abschnitts-Knöpfen). `#dkBody` scrollt mit (Detail mit Takt-Lineal, Loop ziehen, Griffe, Zeilen-Balken, gemerkte Stellen, Einklopfen). Beide liegen in `.dk-slot` mit `display: contents`, damit `position: sticky` im langen Panel greift.
  - `mountDeck()` hängt sie auf dem Handy im Reiter Demo nach `#dkDemo`, sonst nach `#dkHome`.
  - Die Höhe von `#dkTop` steht in `--dkh` (ResizeObserver), und das Radar klebt darunter.
  - Beim Tippen auf dem Handy schrumpft das Deck, und `#dkBody` verschwindet.
  - Hooks: `onLine` (laufende Zeile im Spiegel `.bl.pl`, das Blatt folgt, solange die Textarea keinen Fokus hat), `onSync`, `onLoops`, `onPill`, `onSelect`, `onNeedFile`, `onToast`.
  - Tasten: Leertaste spielt, L schaltet den Loop.
- Kopfleiste (schwarz): Song-Liste als Sheet, Speicherstatus, Song-Einstellungen als Sheet (Sprache, Tempo mit Tap, Takt, Tonart, Thema, Löschen). Es gibt bewusst keine Genre-Auswahl. Das Tempo im Song ist das Tempo der Demo.
- Schreiben: Titel, Song-Pills (öffnen das Sheet am passenden Feld), Text / Notizen / Versionen. Der Beispielsong „Pick Up“ ist englischer Modern Metalcore: Refrain mit Scream-Layer und einem Wechsel als Akzent. Im Spiegel steht neben einer Layer-Zeile „Scream“. `SECTIONS` liefert die Abschnittsnamen zum Einfügen je Sprache.
- Editor: transparente Textarea über einem Spiegel-Layer `#bd` in derselben Grid-Zelle. Der Spiegel zeichnet Silben-Rand, Reimbuchstaben, aktuelle Zeile und Floskel-Markierungen. Beide müssen exakt gleich umbrechen (gleiche Schrift, gleiches Padding). Bricht es doch anders um, gleicht `fitCheck()` erst die 3 px iOS-Innenabstand aus (`.fix3`) und schaltet sonst den Spiegel ab (`.plain`).
- Spiegel und Demo: An jeder Überschrift steht, wann der Abschnitt in der Demo beginnt (`.tc`, absolut positioniert, damit der Umbruch gleich bleibt). Beim Abspielen hat die laufende Zeile `.pl` und ihre Überschrift `.plh`.
- Zeilen-Radar über dem Editor: Zeit und Takt der Zeile in der Demo (der Tag loopt die Stelle), Silben-Ziel aus dem Platz in der Demo (`aimOf`), Werte der Zeile mit dem Cursor, Stimme (Clean, Shout, Clean + Scream), „+ Scream“ legt in Refrain-Teilen und Clean + Shout-Abschnitten die Zeile in Großbuchstaben und Klammern darunter, „Scream weg“ entfernt sie (`setLine`), Ziel der nächsten Zeile (`nextTarget`), Reime aus dem eigenen Wortschatz (`ownRhymes`), Abschnitte zum Einfügen, Schalter „Vorschläge“. Knöpfe dort nehmen der Textarea den Fokus nicht weg. Das Radar schreibt in `#rdIn`, damit das Vorschlagsfeld darunter stehen bleibt.
- Vorschläge am Cursor (`#nx`, `renderNx`, `nxFetch`, `nxUse`): drei Zeilen vom Coach, wie der Text an der Stelle des Cursors anfängt oder weitergeht. Handy: im Radar über dem Text, Karten zum Wischen. Ab 900 px: rechts neben dem Text, klebt unter den Reitern (`mountNx`). Die Stelle bestimmt `writeSpot` in text.js (leere Zeile in einem Abschnitt, leere Überschrift, Zeile mit Text, Lücke zwischen Abschnitten), eingesetzt wird mit `placeLines` (danach steht der Cursor auf einer leeren Zeile für die nächste), die Antwort liest `nextLines` (Format `1) Zeile || Richtung`, ein Scream-Layer in (GROSSBUCHSTABEN) am Ende kommt als eigene Zeile darunter). Automatisch auf einer leeren Zeile (nach 0,35 s) und am Ende der letzten Zeile eines Abschnitts nach einer Denkpause (1,8 s), nur mit Fokus im Text, höchstens alle 2 s, nach `rate_limited` eine Minute Pause. Auf einer Zeile mit Text: „Wie geht es weiter?“ und „Varianten dieser Zeile“ (ersetzt die Zeile, die alte landet als Variante `vorher`). Ergebnisse liegen im Speicher (`nxCache`, Schlüssel aus dem Text vor der Stelle), deshalb trifft Enter nach einer Zeile denselben Vorschlag wie „Wie geht es weiter?“. Der Prompt (`nxPrompt`) enthält `SCENE`, `REFS`, `ANTI`, Setting, Tempo, die Demo an dieser Stelle (Abschnitt, Zeit, Satz aus `describe`), Stimme des Abschnitts (`nxStyle`), Silben-Ziel, Parallelzeile und Reim (`nxAim`), den ganzen Text mit ⟨HIER⟩ und Notizen. `textwerk.nx` in localStorage: on, off oder noch nicht gefragt (dann holt erst ein Klick auf „Einschalten“ den ersten Vorschlag).
- Handy: Dock unten. Beim Tippen (`body.typing`) verschwindet es, und das Radar klebt oben. Ab 900 px: Schreiben links fest, die Werkzeuge rechts als Tabs.
- Klassennamen: Kurze generische Klassen (`.g`, `.i`, `.sec`, `.off`, `.empty`, `.sy`, `.pr`, `.ins`, `.st`) sind schon belegt. Das Deck nutzt nur `dk-`-Klassen, der Form-Editor `fe-`, die Vorschläge `nx-` (`.sug` ist schon belegt). Vor neuen Klassen in styles.css nachsehen, sonst greifen fremde Regeln.

## Datenmodell (ein Song)

```
{ title, lang: 'de'|'en', bpm, meter: '4/4'|'3/4'|'6/8', bars, key, mood,
  lyrics, ideas, updated,
  coach:    [{ t, a, at, k, slot }],               // letzte Coach-Antworten
  vars:     { '<Abschnitt>#<Zeile>': { alts: [{ t, at, src }] } },   // Zeilen-Varianten
  versions: [{ at, label, lyrics }],               // Textstände, neueste zuerst
  styles:   { '<Abschnittsname>': 'rap'|'sung'|'mix'|'shout' },   // Stil von Hand, sonst erkannt
  audio:    { file, size, at, dur, bpm, t0, keyName, mode, alt, conf, energy[], loud[], range, segs[], feeling,
              peaks: [600 Werte 0..100],           // grobe Wellenform für die Übersicht
              struct: [{ a, b, cl, label, txt }],   // Abschnitte in Sekunden; txt: Text-Vorkommen von Hand ('Name@n', '-' = ohne Text)
              mix: { bpm, bpb, S, k[], s[], h[], dr[], lo[], gt[], ck[], pd[], hi[], e[], w[]|null, ch[], bs[] },   // pro Takt, siehe Mix-Analyse
              tune: { hz, midi, note, tune, share } | null },   // tiefster Riff-Ton und Stimmung; t0 ist immer 0
  brief:    { feel[], feelTxt, genres[], voice: 'layer'|'clean'|'alt'|'shout', persp, note, ai, aiAt, done },   // Setting
  loops:    [{ a, b, name }],                      // gemerkte Stellen, höchstens 12
  sync:     { '<Abschnitt>@<n>#<Zeile>': Sekunde } }   // eingeklopfte Zeilenanfänge
```

Zeitplan (`timeline` in song.js): Takt-Raster aus `bpm` und `t0`. Die Demo-Abschnitte bekommen Text-Vorkommen (`occurrences`, `mapSegs`, von Hand vor automatisch). Die Zeilen eines Abschnitts beginnen im Abstand „Takte pro Zeile“; passen sie nicht hinein, rücken sie gleichmäßig zusammen. Eingeklopfte Zeiten gelten nur innerhalb ihres Abschnitts, die Zeilen danach laufen von dort weiter. Ein leerer Refrain singt die Zeilen des ersten Refrains; eine leere Strophe oder ein leerer Part bleibt leer (noch nicht geschrieben).

Varianten hängen an der **Position** (Abschnittsname + Zeilennummer, siehe `analyze()` in text.js), nicht am Wortlaut. Kleine Änderungen an der Zeile behalten so ihre Varianten. Identische Wiederholungen (zweiter Refrain) teilen sich den Slot, und „Einsetzen“ ersetzt die Zeile in allen Wiederholungen.

## Heuristiken und bekannte Schwächen

- Betonung: erste Silbe, außer bei Präfixen (be-, ge-, ver- …) und Endungen (-ieren, -tät, -ion …). „Erinnerung“ wird falsch betont, weil „er“ vor einem Vokal nicht als Präfix erkannt wird.
- Englische Betonung: Präfixe (a-, be-, re-, un- …) nur vor Konsonant; „a“ zählt nur, wenn danach ein gültiger Silbenanfang folgt (away, attack, aber nicht anger, after), „under“ nie. Stummes -e am Wortende zählt keine Silbe (smile, whole), -le schon (table).
- Englische Vokalklassen (`enCls`, `EN_CLS`): Wortliste für Ausnahmen (love, blood, one → mittel; move, do, through → geschlossen; heart → offen), dazu Regeln für i/y (offen vor gh, nd, ld, Konsonant + e und am Ende), u, ea, ie und ew. Bleibt grob, weil die Schreibung die Aussprache schlecht wiedergibt. Die Anzeige zeigt im Englischen deshalb das Wort („night“, offen) statt des Buchstabens.
- Schreibweise der Stimmen: Clean-Zeilen normal. Eine Zeile ohne Kleinbuchstaben mit mindestens zwei Großbuchstaben ist `caps` = nur geschrien (Ad-libs in Klammern zählen nicht). (GROSSBUCHSTABEN in Klammern) sind ein Scream-Layer gleichzeitig zur Zeile, in der Zeile oder als eigene Zeile direkt darunter: `layer` (Wörter), `lli` (Zeilennummer der Layer-Zeile, sonst -1), `layerSyl()`. Für einen ganzen Abschnitt: Überschrift mit layer, dual, gleichzeitig, clean + scream … (`LAYER_KW`). `voiceOf(l, stil, all)` liefert clean, shout, both (gleichzeitig) oder rap; in Rap- und Shout-Abschnitten gilt der Stil, sonst die Schreibweise. Die KI-Vibe-Heuristik für großgeschriebene Wörter ignoriert caps-Zeilen.
- Das Tempo landet manchmal beim halben oder doppelten Wert. Dafür gibt es die Knöpfe ½ und ×2. Nach dem groben Tempo misst `refineTempo` auf 0,01 BPM genau nach (Phase fest bei 0, ±1,5 BPM); eine ganze Zahl gewinnt, außer eine krumme passt mehr als 4 % besser.
- Takt 1 ist immer der Anfang der Datei (`t0 = 0`, auch für ältere Songs beim Laden). Es gibt keine Erkennung und keinen Knopf dafür.
- Einschätzung (`assess`): Genre-Nähe aus Tempo, Tongeschlecht, Dynamik, Form und dem Mix (Gitarren, Half-Time-Refrain, Breakdown, Blasts, tiefe Stimmung, Trap-Beat mit 16tel-Hats und 808, Flächen; ohne Gitarren −3 für die Metal-Genres). Feeling-Vorschläge aus Tongeschlecht und Tempo. Textplan pro Abschnitt: Stimme nach Energie relativ zum Refrain und nach dem Mix (Blast, Double-Time, Breakdown → Shout; ohne Drums und Gitarren → Clean), Silben nach `AIM` pro Schlag, dazu bis zu drei Mix-Stichworte. Der Mix zählt nur, wenn sein Raster zum Tempo passt (`describe` prüft `mix.bpm`).
- Mix-Analyse (mix.js, nur Stereosumme, keine Einzelspuren):
  - `framesOf`: Spektrum in Frames (1024 Punkte, Hop 256, über 30 kHz halbiert), Bandenergien (`BANDS`), Anschläge in Kick-, Body-, Crack- und Hat-Band, Flachheit 1–5 kHz, Helligkeit (oben gegen unten), Stabilität, dazu das Spektrogramm 48 × 480.
  - `barsOf`: pro Takt Kick, Snare und Hats als Bitmuster in 16teln (`stepsOf`), Schwellen relativ zum Song; Schichten 0–9 relativ zum Song: `dr` Drums, `lo` Low End, `gt` Gitarren (Mitten × Verzerrung), `ck` Stakkato (Verzerrung × Pausen zwischen Anschlägen), `pd` Flächen (Mitten ohne Verzerrung, gehalten), `hi` Höhen, `e` Energie, `w` Breite (nur mit Seitensignal).
  - `bassOf`: tiefster Ton pro Takt aus Harmonischen-Summe über gebleichtem Spektrum (MIDI 27–55) mit Oktav-, Quint- und Quart-Gegenprobe. In Takten mit Stakkato ≥ 5 bleibt er offen (−1), weil Chugs auf der Kick den Grundton verdecken.
  - `chordsOf`, `chordName`: Grundton aus dem Bass; verzerrt → Powerchord (`A5`), sonst Dur/Moll aus dem Chroma. `tuneOf`: tiefster häufiger Riff-Ton unter Gitarren → Stimmung (`TUNE`, Standard E bis Drop E 8 Saiten).
  - `describe`: pro Abschnitt Feel (`FEEL`: Half-Time, Backbeat, Double-Time, Blastbeat, sparsam, ohne Drums, wechselnd), Kick und Hats pro Takt, Schichten, Akkordfolge (`progression`), Ereignisse (Riser, Drop, Pause davor, Stop, Fill), Breakdown (Stakkato auf der Kick) und Stichworte; `sentence`, `overview` machen Sätze daraus.
  - `timbre` liefert Klangfarben-Merkmale pro Takt für `structureOf`, `relabel` benennt danach Breakdown und Intro ohne Drums.
  - Schwächen: auf synthetischen Songs getestet, nicht an echten Mixes kalibriert. Halbes oder doppeltes Tempo verschiebt das Feel (Half-Time wird Backbeat). Chugs exakt auf der Kick verdecken den Grundton. Flächen unter einer Gitarrenwand gehen unter. Kick und Chugs auf demselben tiefen Ton sind schwer zu trennen. Stimmen in der Demo können als Fläche zählen.
- Strukturerkennung (`structureOf`): Akkordmerkmale pro Takt, Klangfarbe aus dem Mix (`timbre`, gewichtet), Neuheitskurve, Prominenz-Spitzen, Einrasten auf 2er- und 4er-Takte, Gruppieren nach Ähnlichkeit, Benennen. Ein Intro mit den Akkorden der Strophe, aber ohne Drums wird so ein eigener Abschnitt. Auf den synthetischen Testsongs ist sie zuverlässig, auf echten Aufnahmen weniger. Die Namen lassen sich in der App von Hand korrigieren.
- Ad-libs: Text in (Klammern) zählt nicht zu Silben, Betonung und Reim. Eine Zeile nur aus Klammern hängt an der Zeile davor.
- Abschnittstypen (`secType`): Strophe, Pre-Chorus, Refrain, Post-Chorus, Bridge, Breakdown, Intro, Outro, Solo. „Part“ zählt als Strophe, „Hook“ als Refrain.
- Reimdichte (`rhymeDensity`): Vokalfolgen der Wörter (`vseq`, Schwa = `@`). Für jedes Wort zählt die längste gleiche Vokalfolge mit einem Wort der letzten zwei Zeilen. Mehrsilber ab drei gleichen Vokalen. Kalibriert: Prosa etwa 0,24, Pop 0,26, deutscher Rap-Part 0,71.
- Punch (`punchOf`): Anteil betonter Silben mit Plosiv am Anfang (b, d, g, k, p, t). Grenzen in `LIMITS`.
- KI-Vibe (`lexLine`, `vibeOf`): Wortlisten in `LEX` (KI-Lieblingswörter, abgegriffen, abstrakt, Gefühlswörter, Personifikationsverben, konkret) und gewichtete Floskel-Muster. Wert = min(100, 100·Gewicht/(Zeilen·0,6+2)); unter 20 niedrig, ab 50 hoch. Jeder Fund trägt eine Frage, die das Spezifische herausholt. Schwächen: Ironie und bewusste Genre-Zitate werden mitgezählt; ein konkreter, aber erfundener Text fällt nicht auf.
- Konkretheit: Wortliste, Zahlen, im Deutschen großgeschriebene Nomen ohne Abstrakt-Endung, im Englischen Eigennamen und „my/your + Nomen“. Grob, aber auf den Proben stabil.
- Stile (`STYLES`, `styleOf`): Rap (Regeln aus Rap und Trap), Clean (`sung`: Pop, Clean-Refrains), Clean + Shout (`mix`: Modern Metalcore), Shout (Metalcore, Hardcore, Deathcore). Reihenfolge: von Hand gesetzt (`styles` im Song), Stichwort in der Überschrift ([Part 1], [Verse 2 Rap], [Bridge Scream], [Chorus clean], [Chorus layered] oder [Chorus clean + scream] → mix mit allen Zeilen gleichzeitig), Schreibweise (alle Zeilen caps → Shout, einige caps oder Scream-Layer → Clean + Shout; nicht, wenn der Abschnitt nach Rap aussieht), Typ (Breakdown → Shout, Refrain-Teile → Clean), sonst aus dem Text: Reimdichte ab 0,65 (oder ab 0,5 bei mindestens 3,5 Silben pro Sekunde) oder ab 4 Silben pro Sekunde → Rap, kurze harte Zeilen → Shout, sonst Clean. Gut gereimte gesungene Strophen liegen bis etwa 0,56, deshalb die hohe Schwelle.
- Messlatte (`songCheck`): Faustregeln, keine Chart-Statistik. Jedes Kriterium gilt dort, wo es hingehört (`scope`): Reimtechnik, Flow-Wechsel, Wortschatz in Rap-Parts; im Refrain mit Clean-Anteil Reim, Breite (Ø Silben der Clean-Zeilen, bis 8 gut, bis 10 mittel, mehr als 1,4 Silben pro Schlag höchstens mittel) und Sangbarkeit (offene Zeilenenden plus `holdOf`, der Anteil haltbarer Vokale auf betonten Silben); Clean + Scream (`layer`): wo beide Stimmen gleichzeitig laufen, mindestens die Hälfte offene Zeilenenden, eine eigene Scream-Zeile höchstens eine Silbe länger als die Clean-Zeile; nur Wechsel ohne Layer ist `mid` mit Tipp zum Layer; Zeilen im Wechsel länger als die Cleans `mid`. Layer-Zeilen zählen zu Breite und Sangbarkeit, nicht zu Punch und Callout; die gelten für alle Zeilen nur im Scream, auch im gemischten Refrain. Ein Clean + Shout-Abschnitt ohne jede Markierung gilt als ganz gleichzeitig (`all`); Flow-Dichte je Abschnitt im Bereich seines Stils; Hook, Kontrast, Bildsprache, Zeigen statt sagen, KI-Vibe, Stolperstellen überall. Ein Kriterium ohne Daten (z. B. Flow-Dichte ohne BPM) ist `na` und zählt nicht mit; Kriterien eines Stils, der im Song nicht vorkommt, fehlen ganz.
- Coach und Demo: Der Kontext sagt „Takt 1 = Anfang der Datei“ und dass die Demo ein Instrumental ist, und er enthält den Block „WAS IN DER DEMO PASSIERT“ (Überblick, pro Abschnitt Satz, Akkorde, Schichten, Kick und Hats pro Takt). Die Einschätzung (`ASSESS`) bekommt zusätzlich das Spektrogramm als Bild mit Abschnitten, Zeiten, Takten und Hz-Achse.
- Coach: `rules()` enthält den Szene-Maßstab `SCENE` (Schwerpunkt Modern Metalcore, dann alle sechs Genres nach Stil sortiert), die Referenzbands `REFS` und den Block `ANTI` gegen KI-Klang. Der Kontext (`context()`) nennt das Setting, die Audio-Analyse, den Zeitplan der Demo (Abschnitt, Zeit, Takte, Text), den Stil jedes Abschnitts und dass Zeilen in Großbuchstaben Shouts sind. `context(true)` hängt für die Einschätzung zusätzlich die Schätzung aus `assess()` an; danach steht ein Auszug der Coach-Einschätzung in jedem Kontext. Varianten einer Zeile richten sich nach ihrer Stimme (`voiceOf`). Antworten laufen zusätzlich durch `lexLine`. Wörter in `ANTI` und `LEX` zusammen pflegen.
- Neue Heuristiken immer mit einem Test in `tests/` absichern. Für Audio synthetische Songs aus `tests/synth.mjs` verwenden.

## Konventionen

- Texte in der Oberfläche und Code-Kommentare auf Deutsch.
- Mobile first: ab 360 px Breite nichts breiter als der Bildschirm, Touch-Ziele 44 px, Eingaben 16 px (sonst zoomt iOS).
- Reine Logik gehört in text.js, audio.js, mix.js bzw. song.js, damit sie testbar bleibt. app.js und deck.js bleiben die dünne Schicht für DOM, Wiedergabe und Speicher.

## Veröffentlichen

Claude Code kann das Artifact nicht selbst veröffentlichen. Nach Änderungen geht man so vor:

1. `npm test` muss grün sein.
2. Lokal mit `npm run serve` prüfen, schmal (390 px) und breit, mit einer WAV (synthetisch aus `tests/synth.mjs`).
3. In einem Claude-Chat mit Artifact-Werkzeugen die Dateien `index.html`, `styles.css`, `src/app.js`, `src/text.js`, `src/audio.js`, `src/mix.js`, `src/song.js`, `src/deck.js` und `src/worker.js` erneut veröffentlichen. Das geht mit `publish_files` im Modus `patch` auf das Artifact „Textwerk Songwriting“ (slug `58181ed8-3695-4427-9cfc-2a70bb5fb78f`). Die Fähigkeiten `db`, `user` und `sample` (mit `images: true`) sind dort schon deklariert. Eine neue Fähigkeit erst deklarieren, dann den Code veröffentlichen, der sie nutzt.

## Ideen für später

- Mix-Analyse und Form an echten Bounces kalibrieren (WAVs in `samples/`, Schwellen in mix.js nachziehen)
- Stems aus Logic (Drums, Bass, Gitarren, Synths) optional einlesen: jede Spur einzeln statt aus der Summe geschätzt
- Arrangement-Marker oder MIDI aus Logic einlesen: Abschnittsnamen und Grenzen exakt statt geschätzt
- Akkorde über den Zeilen, als Lead Sheet für die Probe exportieren
- Band-Modus: Songs teilen, einzelne Zeilen kommentieren
- Stil-Profil über alle Songs (wiederkehrende Bilder und Wörter)
- Messlatte an eigenen Referenzsongs kalibrieren: Lieblingstexte einfügen, Werte vergleichen, Grenzen pro Person anpassen
- Flow-Wechsel genauer erkennen (Triolen, Pausen), heute zählt nur die Streuung der Zeilenlängen
