# Pflichttests mit dem echten Modell

Simulierte Tests zeigen nur, ob der Code mit einer vorgegebenen Antwort umgehen kann. Ob das Modell eine geänderte Anweisung versteht, zeigt nur ein echter Aufruf.

Die Einkaufsprüfung startet mit `ORDILO_SHOPPING_MEANING_MODEL=1 npx vitest run src/lib/agent/__tests__/shopping-meaning-model.test.ts`. Sie prüft Korrekturen und Einschränkungen in erfundenen mehrsprachigen Nachrichten ohne Schreibzugriff.

Bei jedem Pull Request läuft deshalb der CI-Job „Real model checks“. Er vergleicht die geänderten Dateien mit der [Zuordnung](../../src/lib/ai/evals/model-suites.ts) und startet nur die passenden Tests.

| Lage | Ergebnis |
|---|---|
| Keine Anweisung geändert | Grün, kein Modellaufruf, keine Kosten |
| Anweisung geändert, alle Fälle bestanden | Grün |
| Anweisung geändert, ein Fall zweimal falsch | Rot |
| Anweisung geändert, Schlüssel fehlt | Rot. Ein nicht gelaufener Test gilt nie als bestanden |
| Sprache, Live-Gespräch oder Websuche geändert | Warnung. Dafür gibt es keinen verlässlichen automatischen Test |

Bestandene Tests werden im selben Pull Request nicht noch einmal bezahlt, solange Anweisungen und Testfälle gleich bleiben.

Die Gruppe [Eigeninitiative](initiative.md) prüft die Auswahl zwischen Schweigen, Chat, Briefing, Aufschub und einem zeitkritischen Hinweis sowie die persönlichen Einstellungen.

### Uhrzeiten nach einer Ortssuche

`ORDILO_APPOINTMENT_TIME_MODEL=1 npx vitest run src/lib/agent/__tests__/calendar-evidence-model.test.ts` prüft gesprochene Zeiten, Korrekturen und Gegenbeispiele. Nur bei fehlendem Zeitbeleg nach einer Websuche prüft Ordilo die maskierte Nutzernachricht separat. Das Modell erhält keine Suchergebnisse und keine vorgeschlagene Uhrzeit.

## Einrichten

1. In GitHub unter Settings → Secrets and variables → Actions das Secret `OPENAI_API_KEY` anlegen. Am besten ein eigener Schlüssel mit Ausgabenlimit nur für Tests.
2. In der Regel für `main` den Check „Real model checks“ als Pflicht eintragen.

Pull Requests aus Forks und von Dependabot bekommen das Secret nicht. Ändern sie Anweisungen, bleibt der Check rot und jemand aus dem Team übernimmt den Lauf.

### Nachfragen zu erzählten Plänen

`ORDILO_REPORTED_PLANS_MODEL=1 npx vitest run src/lib/agent/__tests__/reported-plans-model.test.ts` prüft offene Entscheidungen, nachträglich bestätigte Pläne und den Wechsel vom Gespräch zur direkten Profilfrage. Die Testfamilien sind erfunden.

## Lokal

Die App und dieser Modelltest lesen `OPENAI_API_KEY`. Die lokale WhatsApp-Simulation akzeptiert bei `--live` zusätzlich `OpenAIKey`. Umgebungsvariablen aus der Entwicklungsumgebung oder dem App-Deployment stehen GitHub Actions nicht automatisch zur Verfügung. Beim Fehler `OPENAI_API_KEY is missing` die Freigabe des Actions-Secrets für den aktuellen Job prüfen. Den Schlüsselwert dabei weder ausgeben noch ins Repository kopieren.

```sh
npm run eval:changed:model   # nur, was sich gegenüber origin/main geändert hat
npm run eval:all:model       # alles, zum Beispiel nach einem Modellwechsel
```

Beide Befehle brauchen `OPENAI_API_KEY` und verursachen Kosten. Alle Testdaten sind erfunden.

## Antworten im Kontext prüfen

Die [Zweitprüfung der Familiengeschichten](family-stories.md) vergleicht 13 richtige und 13 irreführende Antworten in getrennten Modellaufrufen. Der CI-Test nutzt ausschließlich synthetische Beispiele. Der Lauf gegen gespeicherte Testantworten ist separat und freiwillig.

## Neue Anweisung

Datei in `model-suites.ts` eintragen und mindestens einen eindeutigen Fall ergänzen, zum Beispiel in `prompts-model.test.ts`. Ein normaler Unit-Test schlägt fehl, wenn eine Datei ein Modell aufruft und nirgends eingetragen ist.

### Rückfragen zum letzten WhatsApp-Anhang

`ORDILO_UPLOAD_MODEL=1 npx vitest run src/lib/agent/__tests__/upload-dialogue-model.test.ts` prüft die Auswahl der Quelle und der belegten Zeilen in `upload-excerpts.ts`. Die Beispiele umfassen Sprachnachrichten als Transkript, einen Sprachwechsel, eine Unterbrechung und einen Themenwechsel. Die Suite `uploadDialogue` prüft die Absicht, die Belege und die Übersetzung der festen Beschriftungen.

- `upload_reference` erhält die maskierte Nachricht und die Information, ob der Anhang aktuell ist, ob noch eine Antwort aussteht und ob Ordilo gerade gefragt hat, ob es den Termin eintragen soll. Nach einer Unterbrechung kommen die eigenen maskierten Zwischennachrichten dazu, aber nur vollständig. Eine kurze Zustimmung zählt nur bei offener Frage. Es unterscheidet Inhaltsfrage, Bearbeitungsstand, Kalenderabfrage und Wunsch nach einer Vorschau. Die ausdrückliche Ablehnung des Lesens hat Vorrang. Nach einem Themenwechsel reicht ein Pronomen nicht. Eine hypothetische Frage oder ein neuer Zahnarzttermin darf keine Vorschau aus dem Foto auslösen.
- `upload_excerpts` erhält maskierte Textstellen und liefert Zeilennummern und wörtliche Ausschnitte. Bei einer Zusammenfassung nennt es zusätzlich, ob einem angekündigten Termin das Datum oder die Uhrzeit fehlt. Die Sprache im Dokument kann von der Sprache der Frage abweichen. `upload-event.ts` prüft Termine mit den Monatsformen und Ziffern des Quellgebiets und den vorhandenen Belegprüfungen. Beschriftete Zusatzzeiten behalten ihre Bezeichnung aus dem Dokument. Nur ein belegtes Ende der Teilnahme kann ein fehlendes Ende im Vorschlag ersetzen. Die Beispiele prüfen einen Workshop mit früherem Einlass, eine Einladung mit handschriftlicher Abholung, eine Absage und ein Rechnungsdatum.
- Für `attachment` und `fileCalendar` übersetzt `card_copy` nur die festen Oberflächentexte. Die bestehende zweite Prüfung vergleicht ihre Bedeutung mit der Vorlage. Weder Dokumentinhalte noch Termine durchlaufen diese Übersetzung. Die Tests enthalten unter anderem französische Meldungen sowie Fragen auf Japanisch, Polnisch und Portugiesisch.

`ORDILO_UPLOAD_MODEL=1 npm run eval:agent` prüft den Verlauf zusätzlich mit signierten Nachrichten und einer lokalen Datenbank. Die Einladung ist erfunden. Das Profil enthält bereits eine private Notiz. Der Test prüft die einmalige Nachlieferung, den Bearbeitungsstand, die Trennung von Vorschlag und Eintrag und einen doppelten Bestätigungsklick. Ein zweiter Verlauf prüft die Meldung nach dem Einlesen, eine lockere Zustimmung, die Nachfrage nach dem Eintrag und den einen Klick. Die Notiz bleibt lokal. Texterkennung, Transkription und WhatsApp-Versand sind simuliert. Ohne die Variable läuft auch die Gesprächsentscheidung in diesem Test lokal mit vorgegebenen Antworten.

Bei mehr als 100 Textstellen gibt die Rückfrage zum letzten Anhang keine Auszüge aus. So kann eine Korrektur am Ende eines langen Dokuments eine frühere Angabe nicht unbemerkt überholen.

### Terminvorschauen

`ORDILO_APPOINTMENT_COPY_MODEL=1 npx vitest run src/lib/agent/__tests__/appointment-copy-model.test.ts` prüft englische, spanische und französische Vorschauen. Das Modell sieht statische Texte mit Platzhaltern. Ordilo setzt die Kalenderangaben erst nach der Prüfung ein. Ohne bestätigte Übersetzung gilt die deutsche Vorlage.

### Korrektur übersetzter Beschriftungen

Jeder Text und jede Schaltfläche brauchen eine eigene Bewertung. Fehlt eine oder ist die Bedeutung unklar, reicht die Freigabe der Karte allein nicht aus. Bei genau einer beanstandeten Beschriftung darf die Prüfung für diese einen Ersatz vorschlagen. Ordilo prüft die ganze Karte noch einmal lokal und mit einem unabhängigen Aufruf von `card_check` im bisherigen Zeitbudget. Der zweite Aufruf erhält nur die statischen Texte und die übersetzte Karte. Bei einer erneuten Ablehnung bleibt Deutsch aktiv. Die Suite `prompts` prüft echte Übersetzungen. Die lokalen Tests prüfen unter anderem ungültige Platzhalter und eine zweite Ablehnung.

### Kurze Terminwünsche

`ORDILO_CALENDAR_LANGUAGE_MODEL=1 npx vitest run src/lib/agent/__tests__/calendar-language-model.test.ts` prüft Zeit, Titel und Absicht in mehreren Sprachen. Die Fälle enthalten Korrekturen und Widerrufe. Die Prüfung verwendet erfundene Texte ohne WhatsApp-Versand oder Kalenderzugriff.
