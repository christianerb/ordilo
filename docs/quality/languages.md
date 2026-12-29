# Verstehen in jeder Sprache

Regel: **Das Modell versteht, der Code prüft.** Feste Muster bleiben nur für Eindeutiges, also Buttons, „Stopp“ und Befehle mit klarer Form wie „Merk dir: …“.

## Messung

Gemessen am Code, nicht an echten Nachrichten. Nutzungszahlen je Sprache gibt es nicht. Zwölf alltägliche Wünsche liefen je einmal durch die festen Muster: als deutscher Standardsatz, umgangssprachlich auf Deutsch und auf Englisch, Spanisch, Italienisch, Französisch, Türkisch und Polnisch.

| Wunsch | Deutscher Standardsatz | Deutsch, frei formuliert | Sechs andere Sprachen | Versteht das Modell ihn schon selbst? |
|---|---|---|---|---|
| Notiz merken, ändern, löschen, zeigen | ja | nein | 0 von 6 | **nein** |
| Alles vergessen | ja | nein | 0 von 6 | **nein** |
| Lernen ausschalten | ja | falsch: speicherte eine Notiz | 0 von 6 | **nein** |
| Kürzer antworten, keine Emojis | ja | nein | 0 von 6 | **nein** |
| Private Notiz | ja | ja | 0 von 6 | ja, privater Verlauf |
| Gedanken sortieren | ja | nein | 0 von 6 | nein |
| Morgenbriefing, Tagesüberblick | ja | nein | 0 von 6 | ja |

Zwei Fehler auf Deutsch kamen dazu. „Vergiss nicht, dass Mia morgen Turnen hat“ galt als Löschbefehl. „Merk dir bitte nichts mehr von allein“ wurde als Notiz gespeichert.

Deshalb kommt das Familiengedächtnis mit dem Antwortstil zuerst: acht der zwölf Wünsche, bisher ohne Weg über das Modell.

## So läuft es jetzt

1. Das Modell erkennt den Wunsch und zeigt auf Wörter aus der aktuellen Nachricht. Gespeicherte Notizen bekommt es dabei nicht.
2. Der Code prüft den Wortlaut, sucht die passende Notiz und lehnt Zugangsdaten und Nummern ab. Passt mehr als eine Notiz, fragt er nach.
3. Die Vorschau zeigt den genauen Text. Erst ein Tipp speichert oder löscht. Nur der Antwortstil ändert sich sofort.

Wer das automatische Lernen ausgeschaltet hat, behält diese Wahl auch nach „Vergiss alles“.

„Merk dir: …“ mit Doppelpunkt und „Vergiss“ mit dem genauen Text einer Notiz gehen weiter ohne Modell. Ohne Doppelpunkt entscheidet das Modell, was gemeint ist. Das zählt zum KI-Limit und braucht einen Tipp.

Noch nicht dabei: Sprachnachrichten, zitierte und weitergeleitete Nachrichten. Einzelne Angaben zu Personen, die Ordilo selbst gelernt hat, löscht man weiter in der App oder mit dem deutschen Befehl.

## Nächste Kandidaten

„Gedanken sortieren“ und „Meine Vorgänge“ haben nur deutsche Muster und keinen Weg über das Modell.

Die Sätze stehen in [family-note-cases.ts](../../src/lib/ai/evals/family-note-cases.ts). Ein Unit-Test hält die Trefferquote der Muster fest, der [Test mit dem echten Modell](model-checks.md) prüft dieselben Sätze.
