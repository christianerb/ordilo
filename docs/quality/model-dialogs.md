# Gesprächsvergleich

Mit einem geschützten OPENAI_API_KEY und synthetischen Testdaten ausführen.

```sh
ORDILO_BENCH_DIALOG=1 ORDILO_MODEL_BASE=docs/quality/model-routing-v1.json npm run eval:agent:model
```

Die 40 Einzelanfragen und vier Gespräche mit je vier Nachrichten bekommen getrennte Berichte in test-results/ordilo. Vor dem nächsten Lauf dialogs.json sichern und über ORDILO_DIALOG_BASE auf die gesicherte Datei verweisen. Nur identische Falllisten und Modelle vergleichen. Bei einem Verlust den betroffenen Fall untersuchen, auch wenn die Gesamtzahl steigt.

Die erste Frage bestimmt die Person. Die zweite bezieht sich auf sie. Dann wechselt der Name und die letzte Frage muss sich auf die neue Person beziehen. Der Test verwendet die tatsächlich aufgelöste Person und kontrolliert auch, dass keine Angabe der anderen Person enthalten ist. Eine fehlende oder falsche Antwort kann Folgeschritte beeinflussen.

Der Modelltest umfasst die Planung und die lokale Antwort aus einem synthetischen Familienprofil. Er misst weder WhatsApp-Zustellung noch echte Nutzerdaten. Der separate Befehl npm run eval:agent prüft den signierten Kanal mit lokaler Datenbank und ohne externe Modellaufrufe.

## Signierte Familienfragen mit Modell

Mit lokalem Docker und Supabase sowie geschütztem OPENAI_API_KEY ausführen.

```sh
ORDILO_FAMILY_MODEL=1 bash scripts/test-whatsapp.sh
```

Der Lauf stellt alle 100 Fragen in der bestehenden Reihenfolge über den signierten Testkanal. Nur tatsächliche Modellübergaben während dieser Fragen nutzen OpenAI. Die Testfamilie ist synthetisch, die WhatsApp-Zustellung simuliert, die Websuche deaktiviert. Lokale Entscheidungen bleiben lokal. Die Ausgabe zeigt pro Fall den gewählten Weg und die Bewertung. Ein Modellaufruf verursacht Kosten.

Vor dem nächsten Durchlauf test-results/ordilo/family-model.json sichern und den gesicherten Stand über ORDILO_FAMILY_MODEL_BASE angeben. Identische Fälle mit gleichem Modell vergleichen. Der Lauf scheitert bei verlorenen Treffern, fehlenden Antworten, unzulässigen Details oder Modellfehlern. Die lokale Vergleichsreihe ohne Modell bleibt separat. Ein Treffer prüft die hinterlegten Kriterien, keine vollständige inhaltliche Richtigkeit.
