# Eigeninitiative in WhatsApp

Ordilo soll einen konkreten Nachteil verhindern oder eine vereinbarte Rückfrage stellen. Eine bereits geklärte Übergabe, mitgeliefertes Material und eine passende Zeitfolge brauchen keinen zusätzlichen Kommentar. Die normale Antwort oder das bestellte Morgenbriefing bleibt auch bei einem Ausfall der Zusatzprüfung erhalten.

## Freigabe und Grenzen

Ohne beide Umgebungsvariablen bleibt der Pilot aus. In `ORDILO_AGENT_INITIATIVE_BINDINGS` stehen die einzelnen UUIDs der zugelassenen WhatsApp-Verbindungen, durch Kommas getrennt. Ein Stern öffnet den Pilot nicht. Für `ORDILO_AGENT_INITIATIVE_MODE` gelten folgende Stufen.

| Stufe | Was Ordilo tun darf |
| --- | --- |
| `shadow` | Nach persönlicher Zustimmung bewerten und nur die Entscheidungskategorie zählen. Die gewöhnlichen Antworten und Benachrichtigungen bleiben unverändert. |
| `briefing` | Einen geprüften Hinweis im bereits aktivierten Morgenbriefing ergänzen. |
| `active` | Zusätzlich auf eine direkte Chatnachricht eingehen. Bei gesonderter Zustimmung den bestehenden Tagescheck auf dringende Hinweise vor dem nächsten Briefing beschränken. |

Den Pilot erst nach Migration 0155 aktivieren. Vor einem Stufenwechsel die Teilnehmenden über die neue Sichtbarkeit informieren. Der Versand setzt weiterhin eine zugelassene Verbindung, eine berechtigte Person, die reguläre KI-Freigabe und die jeweiligen Funktionen voraus. Eine Bestätigungskarte richtet keine neuen Versandzeiten ein. Für den zeitkritischen Tagescheck müssen sowohl Morgenbriefing als auch Tagescheck eingeschaltet sein. Das reguläre Morgenbriefing folgt seiner eigenen ausdrücklich gewählten Uhrzeit. Der Tagescheck läuft nur im bestehenden Zeitfenster außerhalb der Ruhezeiten. Für Termine und Aufgaben mit eigener Erinnerung gelten weiterhin deren eigene Regeln.

Jede Änderung benötigt die aktuelle, personengebundene Bestätigungskarte. Eine Antwort aus einem Zitat, einer Weiterleitung oder einem einmaligen Gespräch erteilt keine Freigabe. Ziele, offene Punkte, Prioritäten und Pausen liegen verschlüsselt im persönlichen Speicher. Neue Einträge benötigen die eigenen Worte der Person. Aus Schweigen folgt keine Zustimmung. Eine allgemeine Pause gilt bis zum Ende des bestätigten Tages, ein einzelnes Thema wird bei Auswahl und Gegenprüfung berücksichtigt. Ein Ziel bleibt ab der ersten Prüfung höchstens neunzig Tage aktiv, ein offener Punkt vierzehn Tage. Die nächste Prüfung ist frühestens am bestätigten Datum möglich. Abgelaufene Einträge werden übersprungen und beim nächsten Speichern entfernt. Es gibt keinen garantierten Alarm zu diesem Zeitpunkt.

Über die Einstellungen kann die Person die gespeicherten Themen sehen, einzelne Punkte schließen oder alle Hinweise mitsamt deren Einstellungen abschalten. Der bisherige lokale Schalter „Mitdenken aus“ setzt die neue Funktion zusätzlich aus. „Mitdenken an“ gibt sie nicht erneut frei.

## Welche Daten die Prüfung nutzt

| Freigabe | Begrenzung |
| --- | --- |
| Persönliche Ziele und offene Punkte | Bis zu sechs einzeln bestätigte Einträge. Keine Übernahme aus der Familienchronik. |
| Aufgaben | Höchstens acht sichtbare offene Aufgaben mit Fälligkeit von gestern bis morgen. Titel, Datum und Zuständigkeit als eigene, fremde oder nicht zugewiesene Aufgabe. |
| Kalender | Nur belegte Zeiten der Familie für heute und morgen. Es gibt keine Annahme über persönliche Teilnahme. |
| Dokumente | Höchstens vier bestätigte Dokumente aus der expliziten Auswahl in `ORDILO_AGENT_ARCHIVE_IDS`. Nur Titel, Bestätigungsdatum und gegebenenfalls das Fälligkeitsdatum einer ebenfalls freigegebenen verknüpften Aufgabe. Ohne Auswahl keine Dokumente. Keine Zugangsdaten, geheimen Werte, Volltexte oder OCR-Daten. |
| Direktes Gespräch | In der aktiven Stufe nur die aktuelle kurze eigene Nachricht und der kurze Antwortentwurf mit freigegebenen Fakten. Keine Karten, Weiterleitungen, Dateien oder temporären Anfragen. |

Ein eingetragenes Ziel ermöglicht Nachfragen, begründet aber keine Frist. Die Dokumentprüfung sieht den aktuellen bestätigten Stand. Sie überwacht keine externen Portale, Postfächer oder früheren Dokumentversionen. Die Modellfälle mit Portalnachrichten und individuellen Kalenderzusagen prüfen das Verständnis vorgegebener Fakten. Im Betrieb stehen nur die oben freigegebenen Quellen zur Verfügung.

## Entscheidung und Versand

Das Modell schlägt höchstens einen Zusatz mit Quellenverweisen vor. Eine zweite, separate Modellanfrage prüft unter anderem Belege, Aktualität, Sprache, Nutzen und Zeitpunkt. Beide haben keine Werkzeuge zum Schreiben oder Versenden. Ein Vorschlag kann einen Entwurf anbieten. Eine Aufgabe, Nachricht oder Kalenderänderung erfordert anschließend den normalen bestätigten Ablauf.

Die Anwendung prüft Quelle, Zeitfenster und Freigabe vor den Modellaufrufen und liest die Fakten vor der Zustellung erneut. Ist der Stand inzwischen anders, entfällt der Hinweis. Der zeitkritische Versand benötigt eine datierte Aufgabe oder einen datierten Dokumentbezug und eine konkrete Gelegenheit, die vor dem nächsten Briefing endet. Beim Aufschieben entsteht keine wartende Nachricht. Später wird der aktuelle Stand erneut bewertet. Der neue Text geht ausschließlich an den privaten WhatsApp-Chat im offenen Sitzungsfenster. Er gelangt weder in Vorlagen noch in Push-Nachrichten.

`wa_initiative_guard` reserviert höchstens vier Bewertungen im Hintergrund pro Verbindung und lokalem Tag. Ein unveränderter Stand wird pro Versandart und Tag nur einmal bewertet. Eine Empfehlung braucht bis zu zwei Modellaufrufe. Die Prüfung im direkten Gespräch läuft separat und ist zeitlich begrenzt. Die Datenbank sperrt einen bereits verwendeten Hauptbeleg sieben Tage lang und beansprucht im selben Vorgang den regulären Tagesversand. Bei unklarer Providerantwort gibt es keinen erneuten Versandversuch. Die Sperre gilt für dieselbe Belegversion, nicht für beliebige sinngleiche Texte aus anderen Quellen. Beim nächsten Reservieren entfallen alte Prüfvermerke, beim Löschen des persönlichen Speichers oder Zeitplans alle zugehörigen Vermerke.

## Gemeinsamer Ablauf und Lastgrenzen

[advisor.ts](../../src/lib/whatsapp/advisor.ts) prüft in Chat, Morgenbriefing und Tagescheck dieselben Freigaben, Pausen und Quellenstände. Ein direkter Chat ist an die aktuelle Version des persönlichen Speichers gebunden. Geplanter Versand benötigt zusätzlich die atomare Reservierung in der Datenbank. Die [Quellenregeln](../../src/lib/whatsapp/advisor-policy.ts) gelten schon vor der Modellauswahl und nochmals für den gewählten Hauptbeleg. Gibt es keine geeignete Frist, verbraucht der zeitkritische Tagescheck weder eine Bewertung noch Modellaufrufe.

Die Zusatzprüfung hat im Chat insgesamt 6,5 Sekunden und beim geplanten Versand 14 Sekunden Zeit. Das schließt die Freigabe, beide Modellanfragen und die erneute Datenabfrage ein. Nach Ablauf darf kein neuer Versand beginnen. Ist die atomare Reservierung des Versands bereits angelaufen, wartet Ordilo ihr Ergebnis ab. Ein Abbruch an dieser Stelle könnte das Briefing verlieren. Der Basisversand selbst hat ein eigenes Zeitfenster.

Ein [Versandlauf](../../src/lib/whatsapp/proactive.ts) verarbeitet bis zu fünf Verbindungen gleichzeitig. Sobald ein Platz frei ist, erhält er die nächste fällige Verbindung. Der gemeinsame Datenbankzeiger lädt jeweils bis zu 25 Einträge in aufsteigender Reihenfolge. Eine fehlerhafte Seite wird vor dem ersten Versand dieser Seite verworfen. Die Obergrenze von fünf gilt je Aufruf. Bei überlappenden Aufrufen verhindern die Datenbankreservierungen doppelte Zustellungen. Vor einer größeren Freigabe die Laufzeit je Versandfenster und die Zahl überlappender Aufrufe messen.

## Nachweis vor einer Freigabe

```sh
npm run qa:whatsapp:quick
npx vitest run src/lib/agent/__tests__/initiative-policy.test.ts src/lib/agent/__tests__/initiative-decision.test.ts src/lib/whatsapp/__tests__/advisor.test.ts src/lib/whatsapp/__tests__/proactive.test.ts
ORDILO_INITIATIVE_MODEL=1 npx vitest run --retry=1 src/lib/agent/__tests__/initiative-model.test.ts
```

Der letzte Befehl benötigt einen Modellschlüssel und kostet Geld. Er nutzt nur erfundene Daten. Zehn Paare in Deutsch, Englisch und Spanisch variieren jeweils die entscheidende Tatsache. Hinzu kommen elf Fälle für Zeitpläne und ihre Abgrenzung von einmaligen Anfragen, acht Fälle für persönliche Einstellungen, vier Prüfungen der lokalisierten Karten und Statusauskünfte sowie drei Prüfungen mit strukturierten Daten. Letztere betreffen eine unnötige Fahrt nach einer Absage, eine Themenpause in einer anderen Sprache und eine manipulierte Anweisung im Dokumenttitel. Ein gescheiterter Modellaufruf zählt als Fehler. Der Vergleich prüft die gewählte Ausgabeform und die Gegenprüfung. Ob eine konkrete Formulierung den Alltag verbessert, lässt sich erst im Pilot ermitteln.

Die Meldung `whatsapp.initiative` enthält nur den Kanaltyp und die Entscheidung oder den Ausfall. Das ist keine Zustellungsbestätigung. Vor einer Ausweitung Stichproben mit freiwilliger Rückmeldung auswerten. Anteil hilfreicher und unnötiger Hinweise jeweils auf die bewerteten Hinweise beziehen, Doppelungen auf zugestellte Hinweise. Ausfälle und verpasste Gelegenheiten getrennt prüfen. Zielwerte für den Pilot sind über neunzig Prozent hilfreich, unter fünf Prozent unnötig, unter einem Prozent doppelt und keine unberechtigte Offenlegung oder Änderung. Das sind noch keine gemessenen Nutzungswerte. Bei einem Datenschutzfehler den Pilot abschalten und die betroffene Freigabe prüfen.
