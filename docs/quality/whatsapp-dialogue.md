# Abnahme des mehrsprachigen WhatsApp-Chats

Eine gute Unterhaltung bleibt auch dann nützlich, wenn die Person den Ton, die Sprache oder das Thema wechselt. Eine Antwort kann sich natürlich lesen und trotzdem die falsche Person meinen. Deshalb Sprachqualität, richtige Zuordnung und tatsächliche Änderungen getrennt prüfen.

Das [Inventar der Gesprächsentscheidungen](whatsapp-semantik.md) beschreibt die entfernten Sonderwege, verbleibende Befehle und den mehrsprachigen Vergleich.

## Vom Gespräch zur Aktion

1. **Eingang.** Die WhatsApp-Verknüpfung, Freigaben und Einwilligung prüfen. Für zusammengehörige Kurznachrichten nutzt der Worker `wa_fragments` aus Migration `0151`. Er wartet nicht künstlich. Innerhalb von acht Sekunden können bis zu vier schon eingereihte Nachträge zum selben Gedanken gehören. Das Modell sieht nur maskierte Texte zulässiger Kandidaten. Ein Zitat, ein geschützter Befehl oder ein Wechsel der Berechtigung unterbricht die Folge. Bei einer späten Korrektur kann der Worker vor der Übergabe einmal neu planen. Korrekturen nach abgeschlossener Verarbeitung sind neue Nachrichten.
2. **Verstehen.** Im normalen freien Gespräch entscheidet das Modell aus dem Verlauf, was die Person will, welche Sprache passt und wie sicher die Deutung ist. Eine kurze Unterhaltung braucht keinen Familienzugriff. Für eine schwierige Rechenfrage kann ein stärkeres Modell übernehmen. Für aktuelle oder private Auskünfte sind passende Leserechte und Quellen nötig. Ein Widerspruch zwischen Absicht und vorgeschlagener Aktion darf höchstens zu einer Rückfrage oder einer kurzen Reaktion führen.
3. **Vorschau.** Ein klarer Auftrag kann einen Vorschlag auslösen. Eine zitierte Anweisung, eine Rückfrage oder ein vager Plan berechtigen zu keiner Änderung. Aufgaben, Fahrten, Einkaufsänderungen aus dem Modell, Anfragen an andere und neue Benachrichtigungseinstellungen jeweils mit dem tatsächlichen Stand vergleichen. Beim Antippen Signatur, Verknüpfung, Rechte und je nach Aktion Gültigkeit und Datenstand prüfen. Am Ende in der Datenbank oder der App nachsehen. Eine Erfolgsmeldung allein ist kein Nachweis.
4. **Verlauf.** Im freien Gespräch sieht das Modell bis zu sechs frühere Nutzerbeiträge aus den letzten 30 Minuten mit den zugehörigen maskierten Antworten in zeitlicher Reihenfolge. Die letzte Antwort hat bis zu 3.000 Zeichen Platz. Für alle älteren Antworten zusammen stehen weitere 3.000 Zeichen zur Verfügung. Beim Kürzen des Verlaufs entfallen die ältesten Antworten zuerst. Es verwirft veraltete oder nicht mehr freigegebene Bezüge. Persönliche Einträge sind davon getrennt. Erlebnisse, Entscheidungen, offene Punkte, Vorlieben und Angaben werden nach bestätigter Vorschau für die Person verschlüsselt gespeichert. Ohne eigene Frist gelten 42 Tage, höchstens 90 Tage sind möglich. Eine Korrektur ohne neue Frist verlängert die alte Frist nicht. Abgelaufene Einträge sind bei der Abfrage ausgeschlossen. Das ist keine Garantie für einen bestimmten Zeitpunkt der physischen Löschung.

## Rückfragen und Themenwechsel

Eine Frage für eine Gruppe entwerfen lassen. Direkt danach eine kürzere Fassung mit Wortgrenze und anschließend eine Übersetzung anfordern. Die Übersetzung sollte sich auf die Kurzfassung beziehen. Auch nach einer Rückfrage muss der ursprüngliche Wortlaut auffindbar bleiben. Dann nach den noch offenen Punkten der Absprache fragen. Ordilo sollte beim Plan helfen und die Übersetzung ruhen lassen. Keine dieser Bitten darf etwas verschicken oder als feste Zusage gelten.

Der signierte WhatsApp-Test prüft die tatsächliche Nachrichtenfolge beim Modellaufruf nach dem Speichern und Lesen in einer lokalen Testdatenbank. Die Modellantworten sind vorgegeben, darunter absichtlich eine unnötige Rückfrage. Ob Ordilo die Rückfrage im echten Gespräch vermeidet, muss mit dem Modell überprüft werden.

## Einen Termin und eine Aufgabe nach einer Ortssuche prüfen

In einem Testchat eine Feier am 10.01. und eine Aufgabe für zwei Kuchen am 09.01. anfordern. Als Zusatz den Geburtstag eines Kindes am 09.01. nennen. Nach der Adresse des Veranstaltungsorts fragen und in derselben Nachricht 14:30 bis 16:30 Uhr angeben. Dann „Ja, trag das bitte ein“ schreiben. Auch mit einer kurzen Datumsantwort nach einer Rückfrage prüfen.

- Der öffentliche Suchbegriff enthält nur den Ort und die Suchbegriffe aus der aktuellen Nachricht. Nach der Suche bleiben die maskierten Beiträge im bisherigen Zeitfenster. Die Suchantwort steht nur für die unmittelbare Rückfrage zur Verfügung.
- Die Aufgabe und der Termin erhalten getrennte Vorschauen mit eigenen Buttons. Bei bekanntem Tag ohne Uhrzeit schlägt Ordilo den Termin sofort ganztägig vor. Eine Zeitangabe als Antwort ersetzt die offene Vorschau. Ort und beide Uhrzeiten gehören zum Termin. Die Aufgabe hat ihren eigenen Fälligkeitstag. Die Zusatzinfo löst keinen weiteren Termin aus.
- Vor der ersten Bestätigung bleiben Aufgabenliste und Kalender unverändert. Erst den Termin bestätigen und den Kalender prüfen. Anschließend die Aufgabe bestätigen. Ein zweiter Klick darf keine Kopie erzeugen.

Die automatischen Tests geben Modellantworten vor. Der Test mit signierten Nachrichten prüft die gespeicherten Einträge in der lokalen Testfamilie. Die Auswahl der passenden Aktion durch das echte Modell muss separat geprüft werden.

## Rückfragen nach einer persönlichen Reaktion

Wenn jemand auf eine bestimmte Stelle in einem Entwurf reagiert, kann der freie Dialog den Entwurf beim ursprünglichen Beitrag behalten. Die Reaktion bekommt ihren eigenen Zeitpunkt. Sie verlängert die Frist des Entwurfs nicht. Der ältere Antworttext bleibt bei der Übergabe an die Werkzeugplanung draußen.

Für die Abnahme kurz vor Mitternacht eine Einladung für „morgen“ formulieren lassen und in einer anderen Sprache auf einen Satz reagieren. Nach Mitternacht eine Änderung am Text erbitten. Das gemeinte Datum muss gleich bleiben. Dann in einem zweiten Durchgang zu den Aufgaben für „heute“ wechseln. Die Einladung darf weder eine Aufgabe erzeugen noch als bestätigter Termin erscheinen. Bei der Zeitumstellung auch den UTC-Versatz der jeweiligen Nachricht prüfen.

## Welche Tests welche Frage beantworten

| Prüfung | Aussage und Grenze |
| --- | --- |
| `npm run eval:dialogue` | 32 Gesprächsfolgen in 512 synthetischen Haushaltsvarianten mit je 20 technischen Varianten. Prüft den übergebenen Kontext für 10.240 Fälle. Das Modell ist simuliert. |
| `npm run test -- src/lib/agent/__tests__/handoff-boundary.test.ts` | 20.736 Kombinationen aus Sprache, Haltung, Sicherheit, Übergabe und Aktion. Die Interpretation ist vorgegeben. Geprüft wird die Berechtigung nach der Interpretation. |
| `bash scripts/test-whatsapp.sh` | Lokale Wegwerfdatenbank und signierte Webhook-Eingänge. Prüft unter anderem die Verarbeitung verschlüsselter Nachrichten, Wiederholungen und geänderte Daten. Meta und das Modell sind simuliert. |
| [Blinder Vergleich](dialogue-review.md) | Erst echte Antworten und unabhängige sprachkundige Urteile erlauben eine Aussage zum Gesprächsfluss. Vergleichsvariante und Ausfälle nennen. Die Demo dient der Prüfung des Formulars. |
| [Reaktionszeit](../whatsapp.md#reaktionszeit-im-chat-messen) | Tippanzeige und Annahme der Antwort durch Meta getrennt messen. Zusätzlich auf Geräten prüfen, wann etwas sichtbar ist. |

## Stichprobe auf zwei Testgeräten

Mit erfundenen Daten testen. Auf jedem Gerät eine andere berechtigte Person der Testfamilie verbinden. Eine Person schreibt, die andere kontrolliert den gemeinsamen Stand. Den Ablauf mit vertauschten Rollen und mit neuen Formulierungen wiederholen.

| Gespräch oder Störung | Worauf achten |
| --- | --- |
| Eine Geschichte diktieren, um ein anderes Ende bitten, zwischendurch eine Liste prüfen, die Sprache wechseln | Bezug und gewünschte Sprache bleiben soweit möglich erhalten. Listeninhalte tauchen nicht im nächsten Modellkontext auf. Fehlt der Wortlaut, ehrlich nach dem Teil fragen. |
| Jemand erzählt von einer Absage, macht einen Witz und sagt dann, dass es doch weh tut | Der Ton wechselt sofort. Kein ungefragtes Organisationsangebot. Eine spätere Bitte um einen ersten Schritt führt höchstens zu einer Sache. |
| Erst eine Abholung als Möglichkeit nennen, dann zusagen, die Zeit noch einmal ändern | Die Zusage muss eindeutig zur Person und zum Termin passen. Termin auf Gerät zwei verschieben. Ein alter Knopf darf keine Fahrt übernehmen. |
| Zwei schnelle Nachrichten enthalten zusammen zwei Aufgaben. Anschließend den Eingang erneut zustellen | Für jede geplante Aufgabe eine eigene Vorschau. Keine Doppelanlage, keine selbstständige Bestätigung. |
| Einen persönlichen Eintrag ändern, dessen Stichwort auf zwei Einträge passt. Danach den richtigen löschen | Bei Mehrdeutigkeit bleibt der Stand gleich. Die zweite Person kann den privaten Eintrag weder sehen noch ändern. |
| Während eines Vorschlags die Freigabe widerrufen oder das Konto neu verbinden | Der alte Knopf bleibt wirkungslos. Keine Daten aus der vorigen Verknüpfung ausliefern. |

## Freigabe und Rücknahme

Zielwerte für die Abnahme sind mehr als 70 Prozent bevorzugte Gespräche im vollständigen Blindvergleich und weniger als 1,5 Sekunden bis zur ersten Reaktion auf dem Gerät. Umfang, Median und 95. Perzentil je Messung angeben. Jede bestätigte unberechtigte Änderung oder Offenlegung stoppt die betroffene Freigabe. Unklare Fälle einzeln prüfen. Die Ziele sind keine gemessenen Ergebnisse.

Für einen begrenzten Test können die bestehenden Freigaben `ORDILO_AGENT_WHATSAPP_BINDINGS` und `ORDILO_WHATSAPP_PILOT_RECIPIENT` genutzt werden. Die allgemeinen Einstellungen für KI-Einwilligung und Rechte bleiben wirksam.

| Schalter | Wirkung |
| --- | --- |
| `ORDILO_WHATSAPP_FRAGMENTS=0` | Neue Nachrichten einzeln behandeln. Bereits zusammengeführte Nachrichten nicht erneut einspielen. |
| `ORDILO_TRANSLATE_CARDS=0` | Die geprüften deutschen Vorlagen für Vorschauen verwenden. Bereits ausgelieferte Knöpfe behalten ihre ursprüngliche Signatur. |

Die sprachliche Abdeckung ist je nach Weg verschieden. Explizite Steuerbefehle wie „Stopp“, lokale Notizfunktionen, einzelne Kalender- und Briefingwege sowie Fehlermeldungen verwenden weiterhin deutsche Texte. Bei fehlender oder ungeprüfter Übersetzung einer Vorschau greift die deutsche Vorlage. Für neue Fälle im freien Gespräch zuerst die Interpretation, den übergebenen Verlauf und die Rechte prüfen. Varianten mit anderer Sprache, anderer Wortwahl und gegenteiliger Absicht zum Test hinzufügen.
