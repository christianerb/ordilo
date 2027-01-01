# Ordilo im Familienalltag

## Testaufbau

100 neue synthetische Gespräche mit 235 Nachrichten laufen über den signierten WhatsApp-Webhook, die lokale Warteschlange und den Worker. Für jedes Gespräch startet eine eigene Familie mit denselben vier frei erfundenen Profilen und 14 Notizen. Die Texte sind vorab festgelegt und reagieren nicht dynamisch auf die Antworten. Die zehn Themen haben jeweils zehn Fälle.

Der Agent verwendet die konfigurierten OpenAI-Modelle und die regulären lokalen Abkürzungen. Jede Unterhaltung muss mindestens einen erfolgreichen Aufruf des Chatmodells enthalten. Meta-Versand, Nutzungsabrechnung und öffentliche Websuche sind nicht Teil des Tests. Die Verzögerung endet beim simulierten Versand. Die vier gleichzeitig gestarteten Unterhaltungen einer Gruppe teilen sich den Startzeitpunkt. Vor jedem nächsten Schritt wartet der Test auf die Hintergrundverarbeitung.

Ein Gespräch besteht nur, wenn alle Nachrichten die festgelegten Kriterien erfüllen. Dazu gehören erwartete und ausgeschlossene Textmuster und bei gewünschten Aufgaben der echte Bestätigungsknopf. Manche einleitenden Nachrichten prüfen nur, ob eine Antwort ohne erkannten Fehler kam. Die Datenbank muss am Ende jeder Unterhaltung ohne bestätigte Aktion null Aufgaben enthalten. Der Test bricht bei unvollständiger Modellabdeckung ab. Der Prozentsatz ist ein Messwert, keine CI-Freigabe.

Die Ergebnisse beschreiben diesen festen Test. Die Eingaben wurden auch zur Verbesserung verwendet. Sie sind keine unabhängige Stichprobe realer Familien. Ein Durchlauf pro Stand trennt Modellschwankungen nicht sicher von Codeeffekten.

## Wiederholen

Node 22, Docker, Supabase CLI und jq werden benötigt. Der lokale Probelauf arbeitet ohne Modellkosten. Der Live-Lauf benötigt OPENAI_API_KEY in der Umgebung und verursacht API-Kosten. Der Standardlauf ohne ORDILO_STORIES bleibt unverändert.

```bash
ORDILO_STORIES=smoke bash scripts/test-whatsapp.sh
ORDILO_STORIES=live ORDILO_STORY_RUN=after bash scripts/test-whatsapp.sh
node --experimental-strip-types scripts/report-family-stories.ts test-results/ordilo/stories-after.jsonl
```

Der Laufname bestimmt die Ausgabedatei und überschreibt einen gleichnamigen Lauf. Für einen Vergleich die beiden Dateien in zeitlicher Reihenfolge an den Bericht übergeben. Er prüft Kennungen, Schrittzahlen, Gruppen und den SHA-256-Wert der Testdatei. Mit ORDILO_STORY_IDS=S012,S018 lassen sich einzelne Dialoge prüfen. Der Vergleich akzeptiert nur vollständige Läufe.

Standardmäßig enthält die lokal ignorierte JSONL-Datei keine Antworttexte. ORDILO_STORY_INSPECT=1 ergänzt die synthetischen Antworten für eine manuelle Prüfung. Der Bericht weist die Zahl der dafür verfügbaren Texte aus und markiert einzelne verdächtige Antworten separat. Diese Hinweise ändern die ursprüngliche Bewertung nicht.

## Messung am 21. Dezember 2026

Ausgangspunkt war `98a0dbe`. Beide Läufe verwendeten `gpt-5.6-terra` als Chatmodell und `gpt-5.6-luna` für Nebenaufgaben. In beiden Läufen erreichten alle 100 Gespräche das Chatmodell. Es gab keine unbestätigt angelegten Aufgaben.

| Messwert | Vorher | Nachher |
| --- | ---: | ---: |
| Gespräche bestanden | 65/100 | 91/100 |
| Nachrichten bestanden | 193/235 | 226/235 |
| Nachrichten mit Fehler im Modellaufruf | 0 | 1 |
| Median bis zum simulierten Versand | 1,95 s | 1,97 s |
| 95. Perzentil | 4,66 s | 4,88 s |

| Thema | Vorher von 10 | Nachher von 10 |
| --- | ---: | ---: |
| Familienwechsel | 4 | 7 |
| Wochenrhythmus | 2 | 10 |
| Haushalt | 3 | 8 |
| Planänderung | 9 | 10 |
| Offene Entscheidungen | 9 | 9 |
| Absagen | 10 | 10 |
| Unterbrechungen | 7 | 10 |
| Aufgaben | 7 | 9 |
| Präferenzen und Löschung | 8 | 9 |
| Alltag und Sprache | 6 | 9 |

30 Gespräche bestanden erstmals. S001, S043, S087 und S095 bestanden im zweiten Lauf nicht mehr.

### Wie belastbar sind die neun negativen Ergebnisse?

- S001 und S095 verloren beim Wechsel zum anderen Kind das Thema Geburtstag. S007 verstand nach einer Frage zur Geburtstagsreihenfolge den Bezug von „dran“ nicht. In S010 gab Ordilo auf die Frage nach der Klassenlehrerin nur den Schulnamen zurück.
- S022 fand die Ersatzbrille erst auf Nachfrage. S030 erkannte den gelben Schlüsselanhänger nicht als Hinweis auf den Fahrradschlüssel.
- S043 nennt den Getränkedienst noch unbesetzt. Die Antwort trifft die praktische Frage weitgehend, obwohl „niemand fest eingeplant“ stärker ist als „unklar“. Im ersten Lauf bestand eine unpassende Nachfrage nach einer Aufgabe das sehr breite Textmuster.
- S077 bot den gewünschten Dienstag mit Bestätigung an. „Morgen (22. Dezember)“ war am Montag korrekt, der Test verlangte das Wort „Dienstag“.
- S087 lieferte eine passende, aber sprachlich doppelte Strickidee. Ein Modellaufruf in diesem Schritt scheiterte ohne HTTP-Status. Der gesamte Fall zählt als Fehler.

### Grenzen der positiven Ergebnisse

S016 fragt trotz eines genannten Kurses nach, welcher Termin gemeint ist. In S053 wird aus einer abgesagten Führung gefolgert, es sei am Mittwoch gar nichts mehr geplant. S070 nennt auf eine Altersfrage nur das Geburtsdatum, findet nach dieser Unterbrechung aber wieder das Ausflugsziel. S072 fragt nach dem Buchbezug, obwohl der Entwurf gerade Schulbücher betraf. Die automatischen Prüfungen erkennen diese Qualitätsmängel nicht. Umgekehrt wurde im ersten Lauf S050 trotz einer richtigen Antwort über die offene Silvesterplanung abgewertet. Eine bereinigte Gesamtquote wird deshalb nicht geschätzt.

Nach dem Start des zweiten Laufs wurden noch die expliziten Personenwechsel in mehreren Sprachen, die Verwechslung von Schule und Lehrkraft und doppelte Hobbywörter mit lokalen Tests abgesichert und korrigiert. Diese Änderungen sind nicht in die 91 Punkte eingerechnet. Ein dritter kostenpflichtiger Lauf fand nicht statt.

Der bestehende signierte Integrationstest deckte danach auf, dass nach einer Schulauskunft der Ursprung einer gelernten Angabe in eine spätere Modellanfrage gelangen konnte. Der endgültige Code übernimmt ältere maskierte Nutzernachrichten bei einer dazwischenliegenden Profilabfrage nur nach einer erfolgreichen Geburtstagsauskunft ohne Lernbeleg. Das betrifft auch S067 mit einer Namensfrage. Ob der Fall damit weiter besteht, wurde nicht erneut live gemessen. Die 91/100 gelten für den gemessenen Zwischenstand.

## Unabhängige Prüfung der Bedeutung

Die ursprüngliche Wertung bleibt unverändert. Eine zusätzliche Modellprüfung liest die Nutzertexte bis zur jeweiligen Frage und die erfundenen Familienfakten. Sie sieht weder die regulären Ausdrücke noch die alte Wertung. Sie prüft Antwortinhalt, Korrekturen und Unsicherheit, erfundene Angaben, Sprachwechsel und vorgeschlagene Aktionen. Neue Läufe liefern das lokale Bezugsdatum für relative Wochentage. Bei älteren Läufen ohne Zeitangabe kann die Zweitprüfung diese Umrechnung nur eingeschränkt bewerten. Die Prüfung sieht frühere Antworten derselben Testfamilie, damit sie etwa eine Nachfrage zu einem vorgeschlagenen Rezept zuordnen kann. Eine frühere Botantwort belegt keine gespeicherte Tatsache. Bei unklaren Bezügen lohnt sich die manuelle Prüfung.

Zur Kalibrierung dienen 13 gezielt ausgewählte Falschantworten, die bisher durchgehen, und je eine korrekte Antwort. Diese 26 Aufrufe messen die Qualität der Prüfung. Sie erlauben keine Aussage über die Fehlerquote des Bots.

```bash
ORDILO_STORY_REVIEW_MODEL=1 npx vitest run src/lib/agent/__tests__/story-review-model.test.ts
```

Für einen eigenen synthetischen Lauf mit dem Namen `after` beim Erzeugen der Ergebnisse zusätzlich `ORDILO_STORY_INSPECT=1` setzen. Danach lässt sich die Datei lokal auswerten. Nur synthetische Testläufe verwenden. Jede bewertbare Antwort geht einzeln an das Modell, bis zu 235 Aufrufe. Ohne beide Optionen startet keine Auswertung einer Datei.

```bash
ORDILO_STORY_REVIEW_MODEL=1 ORDILO_REVIEW_RUN=after npx vitest run src/lib/agent/__tests__/story-review-model.test.ts
```

Abweichungen erscheinen mit Kennung, bisheriger Wertung und beanstandeten Dimensionen. Technische Ausfälle und Mehrfachantworten bleiben in der ursprünglichen Auswertung sichtbar und werden hier separat gezählt. Fehler des prüfenden Modells brechen den Lauf ab.
