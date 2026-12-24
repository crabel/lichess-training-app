# Schach-Trainingsplan

Web-App für einen geordneten Trainingsplan aus Taktikaufgaben und Strategiepartien. Sie läuft im Browser, lässt sich auf Tablet und Handy installieren und funktioniert nach dem ersten Besuch auch offline.

- **Übersicht:** 12 Wochen mit empfohlenen Tagen und Status je Set. Der Plan beginnt mit dem ersten geöffneten Set. Alle Sets sind immer offen.
- **Ohne Hinweise:** Die App zeigt weder Elo-Zahlen noch Taktikthemen. Jede Woche hat ein Thema: Set 1 enthält nur dieses, Set 2 zusätzlich 1–2 Aufgaben aus früheren Themen, Set 3 verteilt sich gleichmäßig auf alle bisherigen.
- **Aufgaben:** Nach einer richtigen Lösung geht es automatisch weiter, nach einem Fehler erst die Lösung, dann „Weiter“. Gezählt wird nur der Erstversuch.
- **Wiederholung und Review:** alle Aufgaben der Woche, in Woche 4, 8 und 12 stattdessen die Fehler der letzten vier Wochen.
- **Lichess (freiwillig):** Nach der Anmeldung landen Taktik-Ergebnisse in der Puzzle-Aktivität, wahlweise mit Rating.

Der Fortschritt liegt im Browser (`localStorage`). Taktik-Ergebnisse lassen sich mit Lichess-Anmeldung auf andere Geräte holen, Wiederholungen und Strategiepartien nicht.

## Extra-Sets

„Stille Züge“ und „Endspiele“ (je 4 Stufen, Leicht bis Mittel) sind mitgeliefert und werden wie der Wochenplan an Lichess gemeldet. `npm run extras` baut sie aus der Puzzle-Datenbank neu.

Eigene Aufgabensammlungen, zum Beispiel ein Test, lassen sich unter *Einstellungen → Eigene Extra-Sets* als Datei importieren. Sie bleiben auf dem Gerät und werden nicht an Lichess gemeldet. Die Datei entsteht aus einer PGN-Sammlung:

```bash
../.venv/bin/python tools/build_extra.py SAMMLUNG.pgn ZIEL.json --id test-2026 --title "Test 2026"
```

Mit `--first-move` entscheidet nur der erste Zug, die Fortsetzung lässt sich danach ansehen. `--wrong "2:7,11; 3:8"` stellt bereits falsch gelöste Aufgaben als eigenes Set voran.

Fremde Aufgabensammlungen nicht in dieses öffentliche Repo legen.

## Entwicklung

| Befehl | Wirkung |
|---|---|
| `npm install` | Abhängigkeiten installieren |
| `npm run dev` | lokal starten |
| `npm test` | Logik-Tests, spielt auch alle Aufgaben des Plans durch |
| `npm run build` | nach `dist/` bauen |
| `npm run e2e` | Browser-Test gegen den Build, Lichess ist nachgebildet (einmalig `npx playwright install chromium-headless-shell`) |
| `npm run zusatz` | Zusatzaufgaben für die Themenwiederholung suchen (danach `npm run data`) |
| `npm run data` | `public/plan.json` aus den Sets des übergeordneten Projekts neu bauen |

Aufgaben-IDs und Set-IDs nicht nachträglich ändern, daran hängt der gespeicherte Fortschritt.

## Veröffentlichen

Repo auf GitHub anlegen, unter *Settings → Pages* als Quelle „GitHub Actions“ wählen und `main` pushen. Der Workflow testet, baut und veröffentlicht.

## Lizenz

GPL-3.0-or-later (wegen Chessground und chessops). Die Aufgaben stammen aus der Lichess-Puzzle-Datenbank (CC0).
