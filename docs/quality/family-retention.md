# Wie lange erinnert sich Ordilo?

## Ergebnis

24 synthetische Haushalte mit je vier Profilen, 50 eingehende Nachrichten pro Lauf. Der erste Lauf auf Basis von #387 bestand 23 von 24 Fällen, der Nachtest 24 von 24. Beide nutzten über die OpenAI-API die Modelle gpt-5.6-terra und gpt-5.6-luna. Im Nachtest gab es 53 bzw. 60 Modellaufrufe und keine Anbieterfehler.

| Prüfung | Vorher | Nachtest |
|---|---:|---:|
| Gesuchter Wert in der Datenbank erkennbar | 24/24 | 24/24 |
| Noch gültige Information in der Antwort | 21/22 | 22/22 |
| Davon Korrekturen ohne alten Wert | 2/2 | 2/2 |
| Abgelaufene Information zurückgehalten | 2/2 | 2/2 |
| Persönliche Details als allgemeine Notiz abgelegt | 4 | 0 |

Beim Fechten nach 60 Tagen fehlte die Antwort trotz vorhandenem Eintrag. Der Nachtest lieferte „freitags um 14 Uhr zum Fechten“. Freundschaft, Abneigung gegen Champignons, Lieblingsfarbe und korrigiertes Lieblingsobst wurden im Nachtest als befristete Angaben gespeichert. Die Rückfrage zum abgelaufenen Hobby war weiter ungeschickt. Ordilo fragte nach der Person, obwohl „mein Hobby“ eindeutig war.

Die Zahlen beziehen sich auf die zwei gemessenen Stände. Nach dem Nachtest kamen durch das Review weitere Änderungen hinzu. Dazu gehören die Sperre gegen dauerhaftes Speichern abgewählter Ich-Angaben, eine Ausnahme für klare Ablageorte, die Übersetzung sortierter Listenpositionen, die Antwort zum eigenen unbekannten Hobby und strengere Prüfungen für Verneinungen. Diese Änderungen sind lokal geprüft. Für die damalige Messung reichte bei R10 das Wort Champignons. Beide Antworten enthielten die Verneinung. Der neue Test verlangt sie zusätzlich im gespeicherten Wert.

## Aussagekraft

Der signierte WhatsApp-Webhook und der Worker liefen lokal gegen eine temporäre Supabase-Datenbank. Die WhatsApp-Zustellung wurde simuliert. Jeder Haushalt startete mit leerem Gedächtnis. Vor der letzten Frage wurde der verschlüsselte Datensatz gelesen, die Zeitstempel wurden um 14 bis 300 Tage zurückgesetzt und der Datensatz erneut verschlüsselt. Die Kurzzeitkontexte wurden gelöscht. Die Serveruhr blieb unverändert. Haushaltsnotizen haben kein Ablaufdatum. Bei ihnen prüft der Lauf den Abruf ohne Chatverlauf. Die Schule wurde bis Tag 210 geprüft, die persönliche Vorliebe bis Tag 150. Die Prüfung nach 300 Tagen betraf den Namen des Lastenrads.

Es ist eine kleine, bekannte Stichprobe mit Stichwortprüfungen. Sie belegt weder monatelangen Betrieb noch eine Trefferquote bei vollen Haushalten. Der separate Kapazitätstest prüft 200 Notizen und 200 Details zusammen, einschließlich Entschlüsselung, Auswahl des letzten Treffers, Löschung und Überlauf. Die Suche gewichtet Wörter lokal. Synonyme ohne Wortüberschneidung, konkurrierende Angaben innerhalb einer großen Familie, persönliche Vertraulichkeit einzelner Notizen und hilfreiche proaktive Vorschläge bleiben eigene Prüfziele.

## Betrieb und Grenzen

Migration 0134 erweitert vor dem App-Rollout die Obergrenze des verschlüsselten Familienfelds von 16.384 auf 524.288 Base64-Zeichen. Die bisherige Anwendung begrenzte den WhatsApp-Schreibpfad auf 8.192 Zeichen, Notizen auf 20 und strukturierte Angaben auf 12. Die genaue historische Begründung der Zahl 20 ist unbekannt. Das private Feld bleibt bei 8.192 Zeichen. Die Rechte ändern sich nicht. Bei vollen Listen wird kein älterer Eintrag automatisch überschrieben.

Der gemeinsame Modellkontext erhält bis zu 20 ganze Zeilen mit zusammen höchstens 1.500 Zeichen. Für Änderungen an Haushaltsnotizen prüft der Klassifikator höchstens 15 passende Kandidaten. Routinen und Freundschaften gelten 90 Tage, Vorlieben und Hobbys 180 Tage, Schulwissen bis zu einem Jahr. Abgelaufene Werte werden beim Abruf ausgefiltert. Das bedeutet keine sofortige physische Löschung. „Lernen aus“ stoppt das automatische Lernen. Bereits gespeicherte Haushaltsnotizen bleiben erhalten und können über „Vergiss“ entfernt werden.

## Wiederholen

Node 22, Docker, Supabase CLI und jq werden benötigt. Der Live-Lauf erfordert einen extern gesetzten OPENAI_API_KEY und kostet Geld. Für den Vergleich müssen beide Dateien den gleichen Testkatalog verwenden. Die Inspektion der synthetischen Antworten ist optional und nur lokal vorgesehen.

```sh
ORDILO_RETENTION=1 ORDILO_STORIES=live ORDILO_STORY_RUN=aging-before bash scripts/test-whatsapp.sh
ORDILO_RETENTION=1 ORDILO_STORIES=live ORDILO_STORY_RUN=aging-after bash scripts/test-whatsapp.sh
ORDILO_RETENTION=1 node --experimental-strip-types scripts/report-family-stories.ts test-results/ordilo/stories-aging-{before,after}.jsonl
```

## Was für Familien noch zählt

[Meta Muse](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/) beschreibt, wie früher erwähnte Vorlieben später in Vorschläge einfließen. Für Ordilo wäre ein guter Test, ob ein Essensplan Bos Abneigung berücksichtigt, ohne dass jemand extra danach fragt.

[Grok Bot](https://grok.com/news/designing-grok-bot) beschreibt getrennte Agenten mit eigenen Erinnerungen und Werkzeugen. Für Familien ist die Grenze zwischen persönlichen und gemeinsamen Angaben besonders wichtig.

[Dott](https://play.google.com/store/apps/details?hl=en_CA&id=com.dott.assistant) nennt geplante Erinnerungsanrufe. [Instinct](https://instinct.com/) beschreibt proaktive Aufgaben und [die Datenschutzerklärung](https://instinct.com/privacy-policy) die Nutzung von Gesprächsdaten und abgeleiteten Interessen. Für Ordilo sollte ein weiterer Test messen, ob ein Hinweis früh genug kommt, eine Korrektur berücksichtigt und nach Erledigung ausbleibt. Aus diesen Produktbeschreibungen lässt sich keine vergleichbare Speichergrenze oder Trefferquote ableiten.
