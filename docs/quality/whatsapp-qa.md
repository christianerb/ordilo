# Ordilo im WhatsApp-Familienchat testen

Mit Mara und Enno kannst du zwei getrennte Einzelchats in derselben Testfamilie führen. Tilda und Bo sind ihre Kinder. Tilda geht zur Lindenwaldschule, Bo in die Kita Seestern. Nur erfundene Angaben eingeben. Die Testoberfläche darf beide Chats lesen.

## Start

Einmal im Projekt mit Node 22 oder 24 und `npm ci` die Abhängigkeiten installieren. Der Schnelltest braucht keine weiteren Dienste.

```sh
npm run qa:whatsapp:quick
```

Für den kompletten Ablauf brauchst du außerdem Bash, Docker, jq und die Supabase-CLI (wie in der CI Version 2.75.0). Docker muss laufen. Auf einem frischen Linux-Cloud-Rechner (x86-64, Python ab 3.11 und curl) nach `npm ci` einmal `npm run qa:whatsapp:setup` ausführen. Der Befehl installiert die CLI bei Bedarf im Projekt. Beim Docker-Treiber `vfs` lädt er das festgelegte Postgres-Image mit unveränderter Laufzeitkonfiguration als eine Schicht in Docker, falls der Tag lokal fehlt. So passt das Image auf eine 32-GB-Cloud-Festplatte. Der erste Start lädt die übrigen Images und kann mehrere Minuten dauern. Auf demselben Rechner jeweils nur eine lokale WhatsApp-Testdatenbank starten, da der Test die Ports 57421 und 57422 belegt.

```sh
npm run qa:whatsapp
npm run qa:whatsapp -- "Mara:Familieneinkauf: Milch, Eier" "Enno:Einkaufsliste" "Enno:#1" "Mara:Einkaufsliste"
```

Ohne Argumente prüft der Lauf den Personenwechsel, Geburtstage, Schule, eine private Geschenknotiz, ihre Löschung, den geteilten Einkauf und einen wiederholten Klick. Er vergleicht die Antworten mit gespeicherten Daten. Mit eigenen Nachrichten prüft er die technische Verarbeitung. Lies die Antworten selbst auf Richtigkeit und Ton. `#1` tippt auf den ersten Button der letzten Antwort für diese Person.

Jeder Aufruf erzeugt eine neue lokale Supabase-Instanz mit den Projektmigrationen. Signierte Nachrichten durchlaufen den echten Webhook, die Warteschlange und den Worker. Ausgehende Meta-Nachrichten werden lokal abgefangen. Es gibt keine echte Nummer, keine Zustellung auf einem Handy und keine Messung der Meta-Laufzeit. Der Test beendet die Instanz beim normalen Schließen ohne Backup. Das bestehende `npm run eval:agent` prüft zusätzlich die SQL-Verträge und die 100 Fragen zum Familienwissen.

Im eingebauten Offline-Beispiel sind vier Modellentscheidungen festgelegt. Eigene Nachrichten und interaktive Läufe verwenden diese Antworten nicht. Auch für die 100 Familienfragen gibt es im Offline-Lauf vorgegebene Lesepläne. Damit lassen sich Rechte, Datenzugriff, Folgefragen und Ausgabe prüfen. Die Trefferquote beschreibt nicht die Modellqualität. Das höhere Anfragebudget gilt nur in diesem Test. Der [Vergleich der ersten Modellentscheidung](whatsapp-semantik.md) ist davon getrennt.

## Termine und Aufgaben zusammen prüfen

`npm run eval:agent` führt auch die [Kalendertests](../../src/app/api/whatsapp/__tests__/calendar-lab.test.ts) aus. Sie laufen bei jedem Pull Request in der WhatsApp-Prüfung. Je Fall gibt es eine neue Testfamilie und zwei getrennte Chats. Der Test liest nach jedem Schritt Termine und Aufgaben aus der Datenbank. Die Verläufe und die Ergebnisse stehen in `test-results/ordilo/calendar-lab.json`.

Die Fälle prüfen unter anderem zwei Aufträge mit unterschiedlichen Tagen, eine später genannte Uhrzeit, Adresssuche, Themenwechsel, abgelaufene Vorschläge und wiederholte Klicks. Ohne Uhrzeit bleibt der Termin ganztägig. Termin und Aufgabe haben getrennte Buttons. Eine Textantwort allein speichert nichts.

Die Modellantworten und Suchergebnisse sind vorgegeben. Einige enthalten absichtlich Fehler wie vertauschte Tage oder Öffnungszeiten als Terminzeit. Der Test prüft, wie Ordilo damit umgeht. Für eine Bewertung frei formulierter Antworten braucht es einen getrennten Lauf mit Modellzugang.

## Ergebnisse und Modell

Die CLI nennt den Pfad zum JSON-Bericht unter `test-results/ordilo/qa-*.json`. Darin stehen die synthetischen Gespräche, Antwortzeiten in Millisekunden, Prüfergebnisse und der gemeinsame Stand. Die Datei bleibt lokal und ist von Git ausgeschlossen. Wenn das System schon beim Start oder im Worker abbricht, kann der Bericht fehlen.

- `answered` bedeutet, dass genau eine nicht leere Antwort angekommen ist. Für inhaltliche Bewertungen die einzelnen `checks` und den Verlauf lesen.
- `model-blocked` bedeutet, dass eine Modellanfrage gesperrt wurde, etwa weil der Lauf offline ist oder das Limit erreicht wurde. Ein solcher Fall zählt nicht als bestanden.
- `provider-error`, `delivery-count` und `empty` kennzeichnen einen Anbieterfehler, eine unerwartete Zahl von Antworten oder eine leere Antwort.

Für [100 vorgegebene Dialoge](../../src/lib/ai/evals/family-stories.ts) eine Fallnummer von S001 bis S100 wählen. Viele freie Formulierungen erfordern das Modell. Die Wortprüfungen sind Warnsignale. Insbesondere Verneinungen, Zuständigkeiten und falsche Erfolgsmeldungen im Verlauf prüfen.

```sh
npm run qa:whatsapp -- --story S001
npm run qa:whatsapp -- --live 8 --story S001
```

Nur mit `--live N` und einem gesetzten `OPENAI_API_KEY` oder `OpenAIKey` sendet der Test synthetische Eingaben an OpenAI. Die Obergrenze von 1 bis 100 gilt pro Prozess für kostenpflichtige Anfragen, einschließlich Wiederholungen und Embeddings. Sie begrenzt keinen Geldbetrag. Meta bleibt simuliert. Für einen unabhängigen Stiltest siehe [Gespräche blind vergleichen](dialogue-review.md).

## Agenten über MCP

Ein Agent mit Shell-Zugang kann direkt die npm-Befehle nutzen. Für interaktives Testen den folgenden Eintrag in einem MCP-Client verwenden und den absoluten Pfad anpassen. Der Server läuft lokal über Standardein- und -ausgabe. Keine öffentliche URL und keine echten WhatsApp-Zugangsdaten erforderlich. Vor der ersten Verbindung einmal die CLI laufen lassen. Bei langsamer Docker-Umgebung den Start-Timeout auf 900 Sekunden setzen. Auf dem getesteten Cloud-Rechner dauerte der Start bei gleichzeitig laufendem Build knapp zehn Minuten. Die Verbindung anschließend für mehrere Tests wiederverwenden.

```json
{
  "mcpServers": {
    "ordilo-whatsapp-qa": {
      "command": "node",
      "args": ["/workspace/ordilo/scripts/whatsapp-qa.mjs", "--mcp"]
    }
  }
}
```

| Werkzeug | Beispiel oder Ergebnis |
| --- | --- |
| `send_message` | `{"who":"Mara","text":"Familieneinkauf: Milch, Eier"}` liefert die Nummer des Gesprächsschritts und die Buttons. |
| `tap_button` | `{"who":"Mara","turn":1,"button":1}` kann auch einen alten Button erneut anklicken. Beide Nummern beginnen bei 1. |
| `get_conversation` | Zeigt beide Einzelchats für die Auswertung. |
| `get_backend_state` | Liest gemeinsame Erinnerungen, manuell eingetragene Lebensmittel und Aufgaben aus der Datenbank. |
| `reset_conversation` | Wechselt zu einer frischen Familie. Das Modellbudget bleibt erhalten. |
| `run_test_suite` | `{}` für die Familienchecks oder `{"story":"S001"}` für eine Geschichte. Der laufende Chat bleibt erhalten. |

Eine MCP-Sitzung nutzt eine gemeinsame Warteschlange und führt die Befehle nacheinander aus. Nach einer Stunde endet der Test. Für unabhängige parallele Läufe getrennte Cloud-Umgebungen verwenden.

## Absicht und Sprache mit dem Modell prüfen

`npm run eval:behavior` prüft zwölf erfundene Äußerungen in sechs Sprachen mit dem
echten Gesprächsmodell. Mit `OPENAI_API_KEY` oder `OpenAIKey` entstehen Kosten
für höchstens 24 Modellanfragen inklusive Wiederholungen. Es gibt keine Werkzeuge,
echten Konten oder WhatsApp-Zustellungen. Die normale Testsuite prüft die Bewertung offline.

Der Bericht in `test-results/ordilo/behavior.md` zeigt die gewählte Sprache und
Absicht als gemeinsame Trefferquote. Beim Wunsch, nichts zu behalten, muss die
Entscheidung auch diese Einschränkung tragen. Drei technische Fehler in Folge
brechen den Test ab. Die Stichprobe misst weder die tatsächliche Speicherung
noch den Sprachstil. Dafür die signierten Tests und den Blindvergleich nutzen.

## Längere Gespräche und Sprachwechsel

Der reguläre Testlauf prüft 1.024 synthetische Verläufe in 32 Ausgangssprachen mit 20 bis 50 Nachrichten. Die insgesamt 35.616 Nachrichten durchlaufen die Auswahl des Gesprächskontexts. An der späten Rückfrage prüft der Test die Übergabe an den Assistenten, das Auslassen privater Antworten, Zeitablauf und geänderte Rechte. Die Entscheidungen sind simuliert. Der Test misst keine sprachliche Qualität.

Für die getrennte, verblindete Bewertung kann die bestehende [Gesprächsprüfung](dialogue-review.md) mit `ORDILO_DIALOGUE_SUITE=endurance` laufen. Jeder Fall hat mehrere Themen und Sprachen. Die Variante mit Modell braucht mindestens zwei Anfragen je Nachricht. Nur mit bewusst gewähltem Kostenlimit ausführen. Unvollständige Verläufe bleiben als Fehler sichtbar.
