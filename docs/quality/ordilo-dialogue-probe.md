# Ordilo im Alltagsgespräch

Die wichtigste Frage für die Gesprächsprobe lautet „Hat mir das gerade etwas abgenommen?“ Eine korrekte Antwort kann trotzdem zu spät, zu förmlich oder unpassend sein.

## Ablauf

Die Probe in `src/app/api/whatsapp/__tests__/local.test.ts` heißt `follows an informal conversation`. Sie benötigt die lokale Wegwerfdatenbank aus dem WhatsApp-Test, die Modellfreigabe für synthetische Daten und `ORDILO_DIALOGUE_PROBE=1`. Kein echter WhatsApp-Versand. Pro Durchlauf eine neue Testidentität verwenden. Die Freigaben für Pläne, Hinweise und Hobbys sind getrennt. Testdaten nur in der isolierten Umgebung verwenden.

Die automatischen Prüfungen erkennen fehlende Antworten, ausgewählte falsche oder veraltete Fakten und erfundene Uhrzeiten. Sie erkennen weder jede Verneinung noch jede falsche Zuordnung. Deshalb den ganzen Verlauf zusätzlich lesen und prüfen, ob eine Antwort auch dann hilfreich bleibt, wenn die nächste Nachricht nur aus einem Halbsatz besteht.

## Beobachtungen aus der Entwicklung

Zwei Ausschnitte aus der gleichen synthetischen Folge mit 27 Nachrichten, einmal vor und einmal während der Änderungen. Die Modellantworten schwanken. Die Beispiele sind keine Antwortvorlagen.

| Eingabe | Erster Durchlauf | Späterer Durchlauf | Einschätzung |
|---|---|---|---|
| „Und wie kommen wir da jetzt hin?“ | „Mir fehlt der Zusammenhang. Um welchen Plan oder Gegenstand geht’s?“ | „Ihr kommt mit der Fähre nach Norderney hin. Die Uhrzeit ist noch offen.“ | Der Bezug stimmt. Die offene Uhrzeit ist für die Fahrt am Folgetag hilfreich. |
| „Wann genau geht der?“ nach dem Wechsel auf einen Flug | Gleiche Rückfrage wie zuvor | „Für den Flieger nach Norderney ist keine genaue Abflugzeit angegeben.“ | Inhalt passt, klingt noch nach Auskunftsschalter. „Die genaue Abflugzeit weiß ich noch nicht“ wäre direkter. |
| „Ich hab am Samstag zwei Stunden für mich. Hast du eine Idee, was ich machen könnte?“ | Liste mit Kino, Café und weiteren Optionen | „Für deine zwei Stunden am Samstag wäre Töpfern eine schöne kleine Auszeit nur für dich.“ | Greift nach dem Themenwechsel das neue Hobby auf. Könnte kürzer sein. |
| „Ist Porto eigentlich schon fest?“ | Dieselbe allgemeine Rückfrage | „Nein, Porto war nur eine Idee für das Frühjahr – fest beschlossen ist es noch nicht.“ | Idee und Beschluss sind klar getrennt. |

In diesen beiden Läufen lag der Median der 19 freien Nachrichten bei 3,44 und 3,18 Sekunden. Dabei zählen weder Einstellungen noch Speicherübersichten. Gemessen wurde die lokale Verarbeitung inklusive Modell und Test-Worker, ohne Meta-Transport. Aus je einem Lauf lässt sich kein verlässlicher Geschwindigkeitsgewinn ableiten.

## Kontrollfragen für die nächste Runde

- Ist ein Detail nach einem Themenwechsel noch abrufbar, auch wenn es nicht mehr im kurzen Gesprächsverlauf steht?
- Bleibt ein altes Detail nach einer Korrektur draußen, etwa der Treffpunkt eines inzwischen verworfenen Ausflugs?
- Reagiert Ordilo auf eine Erfolgsmeldung mit ehrlicher Anteilnahme? Geht ein Scherz auf Kosten der Person?
- Wechselt Ordilo nach einer abgelehnten Idee die Richtung? Erfindet es dabei etwas, das die Person angeblich schon lange beschäftigt?
- Bleiben sachfremde Informationen, Aussagen über andere Personen und gelöschte Details aus der Antwort heraus?
