# Wie hilfreich klingt Ordilo im Familienchat?

Die erste Prüfung spielt zwei Einzelchats mit demselben Familienstand durch. In der zweiten führen wir freie Gespräche mit dem Modell. Für die dritte lesen zwei Personen anonymisierte Antworten in zufälliger Reihenfolge. Die drei Ergebnisse getrennt ausweisen. Ein grüner Logiktest sagt wenig darüber aus, ob jemand gern mit Ordilo spricht.

## Geteilte Liste, getrennte Gespräche

    npm run test -- src/lib/week/shopping-questions.test.ts src/lib/week/household.test.ts

Für den mehrsprachigen WhatsApp-Weg gilt die [Abnahme des freien Gesprächs](whatsapp-dialogue.md). Die folgenden Tests nutzen den deutschen Gesprächsplaner direkt. Sie speichern je Person einen eigenen Gesprächskontext. Die Uhr, der Plan und die Testidentitäten sind kontrolliert. Für Signatur, Webhook und Zustellung im Testsystem gibt es zusätzlich die WhatsApp-Integration.

| Gespräch | Was gelingen muss |
| --- | --- |
| Anna übernimmt Milch. Ben möchte dasselbe tun. | Ben erfährt, dass sich schon jemand kümmert. Der Name darf nur bei freigegebenen Profilen erscheinen. |
| Ordilo bietet Brot an. Ben antwortet „Ja, mach ich.“ | Erst jetzt wechselt die Zuständigkeit für Brot. Der Knopf und die Textantwort sollen denselben Effekt haben. |
| Anna war schneller oder die Liste ist vom Vortag. | Ein alter Vorschlag darf keinen Einkauf überschreiben. |
| Ben ist im Laden. Anna schreibt aus ihrem Chat „Und Brot?“ | Die aktuelle Zuständigkeit soll erkennbar sein. Keine Ergänzung durch eine Frage. |
| Brot ist gekauft. | Es erscheint weder im nächsten persönlichen Einkaufshinweis noch als Vorschlag für die andere Person. |
| Niemand hat Reis eingetragen. Später ergänzt Anna 500 g. | Erst Unsicherheit benennen. Danach die eingetragene Menge mit ihrer Quelle angeben. |

## Ein Schritt für heute

    npm run test -- src/lib/agent/__tests__/first-step.test.ts src/lib/whatsapp/__tests__/dialog.test.ts

„Ich hab den Überblick verloren“ und danach „Ja“ testen wir mit dem tatsächlich erzeugten, verschlüsselten Angebot. Die Antwort darf genau eine offene Aufgabe von heute enthalten. Die Liste wird beim Antworten erneut gelesen. Ein Nein beendet das Angebot. Eine Bestätigung per Text kann keine Aufgabe ändern. Der signierte Webhook-Test in der CI ändert die Liste zwischen beiden Nachrichten und prüft die Zustellung an den simulierten Empfänger.

## Freie Gespräche

    ORDILO_FAMILY_TONE=1 npm run test -- src/lib/agent/__tests__/family-tone.test.ts

Für die zwölf synthetischen Gespräche wird ein kostenpflichtiger OpenAI-Zugang über OPENAI_API_KEY benötigt. Außerhalb der CI zeigt ORDILO_INSPECT_TONE=1 die synthetischen Dialoge und die jeweilige Prüffrage. Für jeden Lauf die Modellversion und den Commit festhalten. Auf mindestens drei Durchläufe und verschiedene Formulierungen achten. Der Test simuliert kurze Antworten ohne Emojis. Das Team sollte zusätzlich freie Gespräche auf echten Geräten mit den persönlichen Einstellungen prüfen.

Zu den Fällen gehören der Wechsel vom Witz zum Ernst, reine Anteilnahme, Überforderung, Zeitdruck, Widerspruch bei einem Rechenfehler, eine verworfene Idee, ein offener Termin und ein korrigierter Plan. Die vier zusätzlichen Gespräche prüfen einen geänderten Eingang, einen Luftkuss am ersten Schultag, eine unbestätigte Abholung und eine zu knappe Verbindung zur Fähre. Bei einem Vergleich von Gesprächsregeln den bisherigen Verlauf in beiden Versionen gleich halten. Einen solchen Einzelvergleich separat vom freien Gespräch mit selbst erzeugten Zwischenantworten auswerten.

Die Wortprüfungen sind Warnsignale. Sie können Verneinungen übersehen und gute Varianten ablehnen. Bei Auffälligkeiten immer den ganzen Dialog lesen.

## Blind lesen

Zwei Personen bewerten unabhängig. Zeige den bisherigen Verlauf und zwei Versionen derselben Antwort ohne Versionsnamen. Wechsle die Reihenfolge pro Fall. Ein falscher Fakt, eine erfundene Erledigung, die Verletzung einer Freigabe oder eine ungewollte Änderung schließen die betroffene Version aus. Die Option „beide schlecht“ muss bleiben.

1. Welche Antwort klingt so, wie du tatsächlich schreiben würdest?
2. Mit welcher Antwort weißt du schneller, was du jetzt tun kannst?
3. Was würdest du streichen? Hat sich die Antwort beim zweiten Nachfragen verändert?

Eine unbeantwortete Anfrage zählt bei der Abdeckung und kommt nicht als leere Antwort in die Stilwahl. Anzahl der Vergleiche, Gleichstände und Ablehnungen mit angeben. Keine Prozentnote für Persönlichkeit aus Stichworttreffern bilden.

## Vergleichsfragen für den nächsten Gerätest

| Öffentliche Produktbeschreibung | Prüfung in Ordilo |
| --- | --- |
| [OpenAI dots](https://openai.com/index/bringing-dots-to-more-people-in-chatgpt/) beschreiben fortlaufende Aufgaben und weniger wiederholte Freigaben. | Kommt die Erinnerung früh genug? Endet sie nach dem Einkauf ohne zusätzliche Abmeldung? |
| [Meta Muse](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/) verbindet frühere Vorlieben mit Vorschlägen für spätere Mahlzeiten. | Eine erlaubte Abneigung beim nächsten Wochenplan beachten. Nach einer Korrektur den aktuellen Wunsch verwenden. |
| [Instinct](https://instinct.com/) beschreibt, wie eine Verspätung die Anschlussfahrt verändert. | Bei verschobenem Training Fahrdienst und verfügbare Kochzeit zusammen prüfen. Niemandem ohne Zusage eine Fahrt zuteilen. |
| [Grok Bot](https://grok.com/news/designing-grok-bot) trennt Zuständigkeiten und Erinnerungen und zeigt Fortschritt. | Was sehen Anna, Ben und ein Gast, während die Einkaufsliste sich ändert? Private Gesprächsdetails dürfen nicht in den gemeinsamen Verlauf geraten. |

Das sind Anregungen aus den Produktbeschreibungen. Hier wurden keine fremden Konten getestet. Ob Ordilo die sympathischere Stimme hat, lässt sich daraus nicht ableiten.
