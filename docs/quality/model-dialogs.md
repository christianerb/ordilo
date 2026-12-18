# Gesprächsvergleich

Mit einem geschützten OPENAI_API_KEY und synthetischen Testdaten ausführen.

```sh
ORDILO_BENCH_DIALOG=1 ORDILO_MODEL_BASE=docs/quality/model-routing-v1.json npm run eval:agent:model
```

Die 40 Einzelanfragen und vier Gespräche mit je vier Nachrichten bekommen getrennte Berichte in test-results/ordilo. Vor dem nächsten Lauf dialogs.json sichern und über ORDILO_DIALOG_BASE auf die gesicherte Datei verweisen. Nur identische Falllisten und Modelle vergleichen. Bei einem Verlust den betroffenen Fall untersuchen, auch wenn die Gesamtzahl steigt.

Die erste Frage bestimmt die Person. Die zweite bezieht sich auf sie. Dann wechselt der Name und die letzte Frage muss sich auf die neue Person beziehen. Der Test verwendet die tatsächlich aufgelöste Person und kontrolliert auch, dass keine Angabe der anderen Person enthalten ist. Eine fehlende oder falsche Antwort kann Folgeschritte beeinflussen.

Der Modelltest umfasst die Planung und die lokale Antwort aus einem synthetischen Familienprofil. Er misst weder WhatsApp-Zustellung noch echte Nutzerdaten. Der separate Befehl npm run eval:agent prüft den signierten Kanal mit lokaler Datenbank und ohne externe Modellaufrufe.
