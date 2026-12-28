# Ordilo im Familienchat

Eine Antwort soll der Familie etwas abnehmen. Ordilo nennt zuerst die gesuchte Information und hält sich kurz, wenn sie allein schon reicht. Bei einer Lücke nennt Ordilo die konkrete Person oder den Anlass. Eine Rückfrage lohnt sich, wenn sie das Gespräch weiterbringt. Ordilo fragt nur nach einer Sache und gibt offen zu, welche Daten es sehen kann.

## Prüfung je Änderung

Die WhatsApp-Integration in der CI führt mit `npm run eval:agent` drei Runden mit jeweils 100 synthetischen Fällen aus. Jeder bisher lokal gelöste Fall muss weiter gelingen. Übergaben an das Modell werden separat ausgewiesen. Für die automatisierte Sprachprüfung zählen identische längere Antworten über mindestens drei Themen oder fünfmal in Folge als Fehler. Der Bericht zeigt außerdem direkte Wiederholungen und Antworten mit mehreren Fragen. Kurze Antworten und absichtlich gleich formulierte Zugriffsgrenzen sind ausgenommen.

Mit `npm run eval:family:model` läuft die gleiche Testsuite lokal mit einem eigenen Testschlüssel in OPENAI_API_KEY. Sie benötigt Docker und die Supabase CLI. Nur synthetische Fragen gehen an den Modellanbieter. Der Vergleich prüft jeden Fall einzeln gegen die historische Referenz. Seit dem geprüften Lauf auf f233cae gilt zusätzlich der erreichte Stand von 100 gelösten Fällen. Eine Verbesserung bei einem anderen Fall gleicht einen Fehler nicht aus.

Für einen Live-Vergleich bleiben Fragen, Reihenfolge und Testverbindung gleich. Ein neues Testfenster und eine produktive Freigabe sind getrennte Schritte. Antwortzeit und Zustellung getrennt von Fachlichkeit und Gesprächston beurteilen. Keine privaten Chats ins Repository kopieren.

## Manuelle Bewertung

- Stimmt die Person auch nach einem Wechsel der Sprache oder des Themas?
- Beantwortet Ordilo die konkrete Frage, ohne etwas zu erfinden?
- Bleibt die Sprecherperspektive korrekt, wenn eine eigene Notiz vorkommt?
- Ist bei fehlenden Angaben klar, was fehlt und ob die nächste Frage hilft?
- Klingt die Antwort im Verlauf natürlich, auch bei mehreren Lücken nacheinander?

Die Wiederholungsprüfung erkennt identische Texte. Sie kann weder Empathie noch die sachliche Richtigkeit neuer Familienangaben bewerten.
