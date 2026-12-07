# Textwerk

Eine Songwriting-Werkstatt im Browser, gemacht fürs Handy und für den Mac.

**Text.** Du schreibst mit Abschnitten wie `[Strophe]`, `[Refrain]` und `[Bridge]`. Textstände kannst du als Versionen sichern, mit dem aktuellen Text vergleichen und zurückholen.

**Flow: Rhythmus.** Jede Zeile wird als Silbenmuster mit geschätzter Betonung angezeigt. Dazu kommen Reimschema, Silben pro Schlag und Warnungen, wenn Parallelzeilen nicht auf dieselbe Melodie passen. Beim Mitlesen mit Klick läuft die aktuelle Zeile im Takt mit.

**Flow: Klang.** Die Vokale auf betonten Silben werden eingefärbt (offen, mittel, geschlossen), mit eigenem Hinweis auf den Endvokal jeder Zeile. Außerdem zeigt die App Stolperstellen durch Konsonantenhäufung, Alliterationen, Binnenreime und Vokalketten.

**Varianten.** Für jede Zeile sammelst du Alternativen, eigene oder vom Coach. Ein A/B-Vergleich zeigt jeweils Silben, Vorlage, Reim, Endvokal und Stolperstellen. Mit einem Tipp setzt du eine Variante ein, und die alte Fassung bleibt als Variante erhalten.

**Audio.** Die App erkennt in deiner Demo Tempo, Tonart, Energieverlauf und laute Passagen. Sie findet auch die **Struktur** (Intro, Strophe, Pre-Chorus, Refrain, Bridge, Outro) und ordnet ihr deine Textabschnitte zu, mit Takt-Passung („8 Takte, Text braucht 8 – passt“). Aus der Struktur kann sie ein Gerüst für einen neuen Song anlegen. Die Analyse läuft nur auf deinem Gerät.

**Coach.** Er prüft Flow und Klang und vergleicht das Feeling von Text und Musik. Er schlägt Hooks, Bilder, Titel, Reime und Zeilen-Varianten vor und hilft, wenn du festhängst.

**Ideen.** Ein Notizbuch mit Schreibimpulsen.

## Entwickeln

```
npm test          # Tests
npm run serve     # http://localhost:8080
```

Hinweise für die Arbeit mit Claude Code stehen in [CLAUDE.md](CLAUDE.md).
