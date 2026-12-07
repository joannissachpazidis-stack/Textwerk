# Textwerk – Leitfaden für Claude Code

Textwerk ist eine Songwriting-Werkstatt als Web-App. Sie analysiert Songtexte (Silben, Betonung, Reime, Klang, Sinn) und Demo-Aufnahmen (Tempo, Tonart, Energie, Struktur). Sie misst Texte an den Regeln von Metalcore, Hardcore, Deathcore, Trap, Rap und Pop, ohne dass man ein Genre wählt: Die Person mischt Genres, deshalb bekommt jeder Abschnitt einen Stil (Rap, Clean, Clean + Shout, Shout) und wird an dessen Handwerk gemessen. Schwerpunkt ist Modern Metalcore auf Englisch (Make Them Suffer, Landmarks, Sleep Token, Bad Omens): Refrains meist mit Clean und Scream gleichzeitig (Layer), damit sie größer und breiter wirken, ab und zu ein Wechsel als Akzent, manchmal nur clean. Englisch ist deshalb die Standardsprache. Außerdem erkennt sie KI-typische Floskeln. Ein KI-Coach schlägt Zeilen, Reime und Hooks vor, nach Regeln gegen KI-Klang. Die Oberfläche ist komplett auf Deutsch und wird vor allem auf dem iPhone genutzt.

Die Live-App läuft als **claude.ai-Artifact** („Textwerk Songwriting“). Dieses Repo ist die Quelle dafür.

## Aufbau

```
index.html        Markup: Kopfleiste, Schreiben, Dock (Flow, Check, Coach, Demo), zwei Sheets
styles.css        Gestaltung, Hell/Dunkel über light-dark()
src/app.js        Oberfläche, Speicher, Coach, Mitlesen mit Klick (DOM)
src/text.js       Textanalyse, Stile, Messlatte, KI-Vibe – reine Funktionen, kein DOM
src/audio.js      Audioanalyse – reine Funktionen auf Float32Array, kein DOM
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
- `sample`: der KI-Coach. Der Prompt muss alles enthalten (er hat kein Gedächtnis), Antworten werden gestreamt. Den Fehlercode `not_granted` (keine Freigabe) und den Fall `rate_limited` behandeln.

Regeln der Artifact-Seite: keine Netzwerkanfragen außer Google Fonts und den CDNs cdnjs, jsdelivr und unpkg. Kein `alert`, `confirm` oder `prompt`, stattdessen eigene Dialoge im Seitenlayout. Kein `<a download>`. Mikrofon und Kamera sind gesperrt, Datei-Eingaben gehen. Werte aus Speicher oder KI **nie** ungeprüft als HTML einsetzen, immer über `esc()` bzw. `textContent`.

## Oberfläche

- Kopfleiste (schwarz): Song-Liste als Sheet, Speicherstatus, Song-Einstellungen als Sheet (Sprache, Tempo mit Tap, Takt, Tonart, Thema, Löschen). Es gibt bewusst keine Genre-Auswahl.
- Schreiben: Titel, Song-Pills (öffnen das Sheet am passenden Feld), Text / Notizen / Versionen. Der Beispielsong „Pick Up“ ist englischer Modern Metalcore: Refrain mit Scream-Layer und einem Wechsel als Akzent. Im Spiegel steht neben einer Layer-Zeile „Scream“. `SECTIONS` liefert die Abschnittsnamen zum Einfügen je Sprache.
- Editor: transparente Textarea über einem Spiegel-Layer `#bd` in derselben Grid-Zelle. Der Spiegel zeichnet Silben-Rand, Reimbuchstaben, aktuelle Zeile und Floskel-Markierungen. Beide müssen exakt gleich umbrechen (gleiche Schrift, gleiches Padding). Bricht es doch anders um, gleicht `fitCheck()` erst die 3 px iOS-Innenabstand aus (`.fix3`) und schaltet sonst den Spiegel ab (`.plain`).
- Zeilen-Radar über dem Editor: Werte der Zeile mit dem Cursor, Stimme (Clean, Shout, Clean + Scream), „+ Scream“ legt in Refrain-Teilen und Clean + Shout-Abschnitten die Zeile in Großbuchstaben und Klammern darunter, „Scream weg“ entfernt sie (`setLine`), Ziel der nächsten Zeile (`nextTarget`), Reime aus dem eigenen Wortschatz (`ownRhymes`), Abschnitte zum Einfügen. Knöpfe dort nehmen der Textarea den Fokus nicht weg.
- Handy: Dock unten. Beim Tippen (`body.typing`) verschwindet es, und das Radar klebt oben. Ab 900 px: Schreiben links fest, die Werkzeuge rechts als Tabs.
- Klassennamen: Kurze generische Klassen (`.g`, `.i`, `.sec`, `.off`, `.empty`) sind schon belegt. Vor neuen Klassen in styles.css nachsehen, sonst greifen fremde Regeln.

## Datenmodell (ein Song)

```
{ title, lang: 'de'|'en', bpm, meter: '4/4'|'3/4'|'6/8', bars, key, mood,
  lyrics, ideas, updated,
  coach:    [{ t, a, at, k, slot }],               // letzte Coach-Antworten
  vars:     { '<Abschnitt>#<Zeile>': { alts: [{ t, at, src }] } },   // Zeilen-Varianten
  versions: [{ at, label, lyrics }],               // Textstände, neueste zuerst
  styles:   { '<Abschnittsname>': 'rap'|'sung'|'mix'|'shout' },   // Stil von Hand, sonst erkannt
  audio:    { file, dur, bpm, keyName, mode, alt, conf, energy[], loud[], range, segs[], feeling,
              struct: [{ a, b, cl, label }] } }    // erkannte Abschnitte in Sekunden
```

Varianten hängen an der **Position** (Abschnittsname + Zeilennummer, siehe `analyze()` in text.js), nicht am Wortlaut. Kleine Änderungen an der Zeile behalten so ihre Varianten. Identische Wiederholungen (zweiter Refrain) teilen sich den Slot, und „Einsetzen“ ersetzt die Zeile in allen Wiederholungen.

## Heuristiken und bekannte Schwächen

- Betonung: erste Silbe, außer bei Präfixen (be-, ge-, ver- …) und Endungen (-ieren, -tät, -ion …). „Erinnerung“ wird falsch betont, weil „er“ vor einem Vokal nicht als Präfix erkannt wird.
- Englische Betonung: Präfixe (a-, be-, re-, un- …) nur vor Konsonant; „a“ zählt nur, wenn danach ein gültiger Silbenanfang folgt (away, attack, aber nicht anger, after), „under“ nie. Stummes -e am Wortende zählt keine Silbe (smile, whole), -le schon (table).
- Englische Vokalklassen (`enCls`, `EN_CLS`): Wortliste für Ausnahmen (love, blood, one → mittel; move, do, through → geschlossen; heart → offen), dazu Regeln für i/y (offen vor gh, nd, ld, Konsonant + e und am Ende), u, ea, ie und ew. Bleibt grob, weil die Schreibung die Aussprache schlecht wiedergibt. Die Anzeige zeigt im Englischen deshalb das Wort („night“, offen) statt des Buchstabens.
- Schreibweise der Stimmen: Clean-Zeilen normal. Eine Zeile ohne Kleinbuchstaben mit mindestens zwei Großbuchstaben ist `caps` = nur geschrien (Ad-libs in Klammern zählen nicht). (GROSSBUCHSTABEN in Klammern) sind ein Scream-Layer gleichzeitig zur Zeile, in der Zeile oder als eigene Zeile direkt darunter: `layer` (Wörter), `lli` (Zeilennummer der Layer-Zeile, sonst -1), `layerSyl()`. Für einen ganzen Abschnitt: Überschrift mit layer, dual, gleichzeitig, clean + scream … (`LAYER_KW`). `voiceOf(l, stil, all)` liefert clean, shout, both (gleichzeitig) oder rap; in Rap- und Shout-Abschnitten gilt der Stil, sonst die Schreibweise. Die KI-Vibe-Heuristik für großgeschriebene Wörter ignoriert caps-Zeilen.
- Das Tempo landet manchmal beim halben oder doppelten Wert. Dafür gibt es die Knöpfe ½ und ×2.
- Strukturerkennung (`structureOf`): Akkordmerkmale pro Takt, Neuheitskurve, Prominenz-Spitzen, Einrasten auf 2er- und 4er-Takte, Gruppieren nach Ähnlichkeit, Benennen. Auf den synthetischen Testsongs ist sie zuverlässig, auf echten Aufnahmen weniger. Die Namen lassen sich in der App von Hand korrigieren.
- Ad-libs: Text in (Klammern) zählt nicht zu Silben, Betonung und Reim. Eine Zeile nur aus Klammern hängt an der Zeile davor.
- Abschnittstypen (`secType`): Strophe, Pre-Chorus, Refrain, Post-Chorus, Bridge, Breakdown, Intro, Outro, Solo. „Part“ zählt als Strophe, „Hook“ als Refrain.
- Reimdichte (`rhymeDensity`): Vokalfolgen der Wörter (`vseq`, Schwa = `@`). Für jedes Wort zählt die längste gleiche Vokalfolge mit einem Wort der letzten zwei Zeilen. Mehrsilber ab drei gleichen Vokalen. Kalibriert: Prosa etwa 0,24, Pop 0,26, deutscher Rap-Part 0,71.
- Punch (`punchOf`): Anteil betonter Silben mit Plosiv am Anfang (b, d, g, k, p, t). Grenzen in `LIMITS`.
- KI-Vibe (`lexLine`, `vibeOf`): Wortlisten in `LEX` (KI-Lieblingswörter, abgegriffen, abstrakt, Gefühlswörter, Personifikationsverben, konkret) und gewichtete Floskel-Muster. Wert = min(100, 100·Gewicht/(Zeilen·0,6+2)); unter 20 niedrig, ab 50 hoch. Jeder Fund trägt eine Frage, die das Spezifische herausholt. Schwächen: Ironie und bewusste Genre-Zitate werden mitgezählt; ein konkreter, aber erfundener Text fällt nicht auf.
- Konkretheit: Wortliste, Zahlen, im Deutschen großgeschriebene Nomen ohne Abstrakt-Endung, im Englischen Eigennamen und „my/your + Nomen“. Grob, aber auf den Proben stabil.
- Stile (`STYLES`, `styleOf`): Rap (Regeln aus Rap und Trap), Clean (`sung`: Pop, Clean-Refrains), Clean + Shout (`mix`: Modern Metalcore), Shout (Metalcore, Hardcore, Deathcore). Reihenfolge: von Hand gesetzt (`styles` im Song), Stichwort in der Überschrift ([Part 1], [Verse 2 Rap], [Bridge Scream], [Chorus clean], [Chorus layered] oder [Chorus clean + scream] → mix mit allen Zeilen gleichzeitig), Schreibweise (alle Zeilen caps → Shout, einige caps oder Scream-Layer → Clean + Shout; nicht, wenn der Abschnitt nach Rap aussieht), Typ (Breakdown → Shout, Refrain-Teile → Clean), sonst aus dem Text: Reimdichte ab 0,65 (oder ab 0,5 bei mindestens 3,5 Silben pro Sekunde) oder ab 4 Silben pro Sekunde → Rap, kurze harte Zeilen → Shout, sonst Clean. Gut gereimte gesungene Strophen liegen bis etwa 0,56, deshalb die hohe Schwelle.
- Messlatte (`songCheck`): Faustregeln, keine Chart-Statistik. Jedes Kriterium gilt dort, wo es hingehört (`scope`): Reimtechnik, Flow-Wechsel, Wortschatz in Rap-Parts; im Refrain mit Clean-Anteil Reim, Breite (Ø Silben der Clean-Zeilen, bis 8 gut, bis 10 mittel, mehr als 1,4 Silben pro Schlag höchstens mittel) und Sangbarkeit (offene Zeilenenden plus `holdOf`, der Anteil haltbarer Vokale auf betonten Silben); Clean + Scream (`layer`): wo beide Stimmen gleichzeitig laufen, mindestens die Hälfte offene Zeilenenden, eine eigene Scream-Zeile höchstens eine Silbe länger als die Clean-Zeile; nur Wechsel ohne Layer ist `mid` mit Tipp zum Layer; Zeilen im Wechsel länger als die Cleans `mid`. Layer-Zeilen zählen zu Breite und Sangbarkeit, nicht zu Punch und Callout; die gelten für alle Zeilen nur im Scream, auch im gemischten Refrain. Ein Clean + Shout-Abschnitt ohne jede Markierung gilt als ganz gleichzeitig (`all`); Flow-Dichte je Abschnitt im Bereich seines Stils; Hook, Kontrast, Bildsprache, Zeigen statt sagen, KI-Vibe, Stolperstellen überall. Ein Kriterium ohne Daten (z. B. Flow-Dichte ohne BPM) ist `na` und zählt nicht mit; Kriterien eines Stils, der im Song nicht vorkommt, fehlen ganz.
- Coach: `rules()` enthält den Szene-Maßstab `SCENE` (Schwerpunkt Modern Metalcore, dann alle sechs Genres nach Stil sortiert), die Referenzbands `REFS` und den Block `ANTI` gegen KI-Klang. Der Kontext nennt den Stil jedes Abschnitts und dass Zeilen in Großbuchstaben Shouts sind. Varianten einer Zeile richten sich nach ihrer Stimme (`voiceOf`). Antworten laufen zusätzlich durch `lexLine`. Wörter in `ANTI` und `LEX` zusammen pflegen.
- Neue Heuristiken immer mit einem Test in `tests/` absichern. Für Audio synthetische Songs aus `tests/synth.mjs` verwenden.

## Konventionen

- Texte in der Oberfläche und Code-Kommentare auf Deutsch.
- Mobile first: ab 360 px Breite nichts breiter als der Bildschirm, Touch-Ziele 44 px, Eingaben 16 px (sonst zoomt iOS).
- Reine Logik gehört in text.js bzw. audio.js, damit sie testbar bleibt. app.js bleibt die dünne Schicht für DOM und Speicher.

## Veröffentlichen

Claude Code kann das Artifact nicht selbst veröffentlichen. Nach Änderungen geht man so vor:

1. `npm test` muss grün sein.
2. Lokal mit `npm run serve` prüfen, schmal (390 px) und breit.
3. In einem Claude-Chat mit Artifact-Werkzeugen die Dateien `index.html`, `styles.css`, `src/app.js`, `src/text.js` und `src/audio.js` erneut veröffentlichen. Das geht mit `publish_files` im Modus `patch` auf das Artifact „Textwerk Songwriting“ (slug `58181ed8-3695-4427-9cfc-2a70bb5fb78f`). Die Fähigkeiten `db`, `user` und `sample` sind dort schon deklariert.

## Ideen für später

- Mitlesen synchron zur Demo statt zum Klick, mit Versatz pro Abschnitt aus der Struktur
- Gesangsspur analysieren: Silben-Einsätze erkennen und mit dem Text abgleichen
- Akkorde über den Zeilen, als Lead Sheet für die Probe exportieren
- Band-Modus: Songs teilen, einzelne Zeilen kommentieren
- Stil-Profil über alle Songs (wiederkehrende Bilder und Wörter)
- Messlatte an eigenen Referenzsongs kalibrieren: Lieblingstexte einfügen, Werte vergleichen, Grenzen pro Person anpassen
- Flow-Wechsel genauer erkennen (Triolen, Pausen), heute zählt nur die Streuung der Zeilenlängen
