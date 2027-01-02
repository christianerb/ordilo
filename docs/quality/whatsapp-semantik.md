# Wie Ordilo ein Gespräch in eine sichere Handlung übersetzt

Das Modell beschreibt die aktuelle Absicht im Gesprächsverlauf. Der Server legt vor dem Aufruf die verfügbaren Fähigkeiten fest. Nach der Entscheidung prüft er Eingaben, Bezug, Berechtigung und Datenstand erneut. Eine Zusage im Chat ist keine Signatur für eine offene Karte.

## Inventar der Bereinigung

Ausgangsstand ist `fa4cc0d`. Die Tabelle benennt auch zurückgebaute Ausweichwege, die schon damals im Normalbetrieb inaktiv waren.

| Bereich | Entfernter Gesprächsweg | Allgemeines Verhalten | Was der Server prüft |
| --- | --- | --- | --- |
| Korrekturen bei Berechnungen | Frei geschätzte Zuteilungen nach einer Rückfrage | Das Modell kann auch beim Nachdenken eine gleichmäßige Aufteilung anfordern. Bei freien Tagen bekommt es die Paare aus Datum und Wochentag. Bei Tippfehlern kann es nach einem wörtlichen Teil des Titels suchen. | Die gleiche unabhängige Prüfung gilt für beide Wege zur Verteilung. Ein abgelehnter Plan kann die Berechnung nicht erneut aufrufen. Die Kalendersuche gibt keine Titel aus. |
| Gleichmäßige Wochenpläne | Frei formulierte Summen ohne Abgleich mit den einzelnen Diensten | Das Modell unterscheidet einen Vorschlag von einer Nachzählung oder einem echten Auftrag. Bei einem Vorschlag nennt es Wochenzahl, Personen und je Dienst die verfügbaren Personen. | Für die lokale Berechnung müssen die Namen belegt oder neutrale Buchstaben sein. Jeder Platz bekommt genau eine verfügbare Person. Die Ausgabe zählt die tatsächlichen Einsätze. Die Berechnung allein erzeugt keine Aufgabe und kontaktiert niemanden. |
| Dateifragen | Eine erkannte Frage erlaubte den Download | Vor der Familienablage ausdrücklich fragen. Nur die eigene Frage nach der Bestätigung zur Datei beantworten. | Widerspruch vor Download, verschlüsseltes Angebot, signierter Klick mit passendem Bezug und erneuter Prüfung der Einwilligung |
| Meldung nach dem Einlesen | Nach „Ich lese sie gerade ein“ kam nichts mehr. Die Familie musste nach dem Inhalt fragen | Sobald die Datei lesbar ist, meldet sich Ordilo von selbst. Es sagt, was es gelesen und abgelegt hat, und stellt bei einem eindeutigen künftigen Termin genau eine Frage mit „Eintragen“ und „Nein, danke“. Steht der Termin schon im Kalender oder ist er vorbei, sagt es das ohne Knopf. Überschneidungen nennt es vor der Frage. Fehlt Datum oder Uhrzeit, fragt es danach. Bei anderen Schreiben nennt es den Inhalt und höchstens drei erkannte Aufgaben. | Jede Datei löst höchstens eine solche Meldung aus. Eine wartende Frage zur Datei oder eine Antwort mit Terminvorschlag tritt an ihre Stelle. Zugangsdokumente und korrigierte Dateien werden nur als abgelegt gemeldet. Die Karte gilt knapp 24 Stunden, solange die Datei im Chat lesbar ist. |
| Letzter eigener Anhang | Nach einer Rückfrage ging der Bezug zum Foto verloren | Vor der allgemeinen Gesprächsplanung unterscheidet Ordilo Inhaltsfrage, Bearbeitungsstand, Kalenderabfrage, Vorschau und Themenwechsel. Es zeigt nur belegte Stellen des Anhangs. | Höchstens 16 Antworten in 24 Stunden. Nach einer Zwischennachricht oder 30 Minuten Pause gilt ein Pronomen nur noch, wenn alle Zwischennachrichten zur Datei gehören oder kein neues Thema eröffnen. Sonst muss die Nachricht die Datei nennen. Gleicher Absender, Verbindung, Freigaben, Beleg und Einwilligung. Eine vorgemerkte Zusammenfassung hat pro Anhang denselben Zustellschlüssel. Eine Statusfrage löst keine weitere Zusammenfassung aus. |
| Einladung im Chat | Auf den Wunsch nach einem Termin folgte erneut der Einladungstext | Bei einem eindeutigen Termin prüft Ordilo Datum, Uhrzeit und wörtliche Angaben anhand der Sprache im Dokument. Es trennt den Ort von beschrifteten Zusatzzeiten wie Einlass oder Abholung. Die Sprache der Antwort richtet sich nach der Frage. Eine Frage nach dem Kalendereintrag prüft den Familienkalender. Fehlt der Eintrag, folgt gleich der Vorschlag. Ein Auftrag führt zur bestätigungspflichtigen Vorschau. Auf die offene Frage von Ordilo zählt auch eine lockere Zustimmung wie „LFG“ oder „👍“ als Auftrag, ein Dank nicht. | Die Freigaben werden vor dem Versand erneut geprüft. Bei einem offenen Vorschlag bleibt die Bestätigung nötig. Eine Zustimmung in Worten zeigt den Knopf erneut und trägt nichts ein. Erst der gültige signierte Klick legt einen Termin an. Bei erneuter Anzeige und beim Bestätigen prüft Ordilo den Dateizugriff. Ein bereits angezeigter Termin wird im Tagesüberblick nicht noch einmal als Dateihinweis angehängt. |
| Kalender und Unterlagen | Ungültiger Suchbegriff wie ein Verbindungsfehler behandelt, abgebrochene Fundstelle trotz weiterem Text | Freie Tage im Familienkalender prüfen. Unpassende Filter gezielt klären. Bei Dokumentfragen fehlende Suchbegriffe auch im freigegebenen Original prüfen. | Nur wörtlich belegte Kalenderfilter und höchstens 56 Tage. Getrennte Fundstellen bleiben getrennt. |
| Aufgaben und Erinnerungen | `quick.ts` und sprachabhängiger Rückfall über `ORDILO_SEMANTIC_TURNS` | Ziel, Haltung und Sicherheit getrennt bestimmen. Berichte, Widerrufe und Fragen dürfen keine Aktion auslösen. | Freigaben, Zeitpunkt, Umfang, Vorschau und Wiederholungsschutz |
| Erzählte Pläne | Eine offene Entscheidung löste eine Profilabfrage aus | Im Gespräch klären, was bereits bestätigt ist und was noch fehlt | Gespeicherte Angaben bleiben an die autorisierten Leser gebunden |
| Reaktionen und Angebote | feste Antworten auf Dank, Überforderung und Zustimmung, Auswahl einzelner Wörter für den ersten Schritt | Auf den aktuellen Gedanken eingehen. Bei einer kurzen Antwort klären, welches Angebot noch gilt. | Ein angebotenes Tagesziel erneut aus der aktuellen Liste lesen |
| Termine im Chat | Deutscher Präfix mit eigenem Datumsparser und vorzeitiger Freigabemeldung | Auch Kurztexte mit Termin, Absage oder zweiter Aufgabe im Gespräch interpretieren | Freigaben, gültige Daten, Konflikte und signierte Vorschau. Bei Wiederholung nur den belegten Entwurf fortsetzen. |
| Nachfragen und Korrekturen | feste Mengenfragen und deutsche Muster für Terminänderungen im Gespräch | Inhalt lesen, Zeitpunkt korrigieren und Auftrag wechseln sind getrennte Entscheidungen. Betroffenes Feld und Bezug angeben. | Ursprünglichen Vorschlag erneut laden, Gültigkeit und Zuordnung prüfen, nur erlaubte Felder ändern |
| Begründungen und Übersicht | Sonderrechnung zu einer Reise, deutschsprachige Auswahl des Tages- oder Wochenberichts | Bei widersprüchlichen Zeitangaben die Machbarkeit prüfen. Zeitraum und Planungswunsch getrennt erfassen. | Kalendergrenzen in Berlin, zulässige Zeiträume und freigegebene Quellen |
| Uhrzeiten nach der Suche | Ein fehlender Zahlenbeleg entfernte auch ausgeschriebene Zeiten | Eine unabhängige Lesung prüft die angegebene Nutzernachricht. Bei Widerspruch nachfragen. | Wortgetreuer Beleg, Übereinstimmung mit dem Vorschlag und gültiger Zeitbezug ohne Suchergebnisse |
| Schulferien | deutsche Suchbegriffe für Ferien, Jahr, Ort und Eintrag sowie ein zweites Vorschlagswerkzeug | Datumsauskunft, gemeinsame Planung, Ortsangabe und Wunsch nach einem Eintrag gesondert einordnen. Ein Jahreswechsel gehört zum überprüften Zeitraum. | Nur veröffentlichte Daten aus der amtlichen Hamburger Quelle, freigegebene Leser innerhalb des Zeitraums, bestätigte Kalenderberechtigung und signierte Auswahl |
| Automatische Briefings | Deutsche Muster für Aktivierung, Uhrzeit, Wochentag und Status | Eine einzelne Übersicht, wiederkehrende Zustellung und optionale Ergänzungen unabhängig verstehen. Ein Briefing erteilt keine Einwilligung in zusätzliche Vorschläge. | Zeitformat und Wochentag validieren, beim Speichern den bestätigten Stand vergleichen, beim Abbestellen nur die gewünschte Zustellung abschalten |
| Freie Notizen | Ein Doppelpunkt oder ein wörtliches Zitat genügte zum Speichern | Den ganzen Auftrag mit Einschränkungen lesen. Der Entwurf nennt die Sichtbarkeit. | Nur eine signierte Vorschau kann hinzufügen oder ersetzen. Ein abgelehnter Auftrag ist keine Beobachtung zum Lernen. |
| Familienwissen | `family-local.ts`, Wortlisten zu Namen, Schule, Geburtstag und Wiederholungen | Person, Feld, Einschränkungen und Art der Antwort getrennt bestimmen. Eine neue Person ersetzt den bisherigen Bezug. | Name und Verwandtschaft auflösen, Mehrdeutigkeit abfangen, Stand und Sichtbarkeit der Daten prüfen |
| Ablage und Erinnerung | direkte Ortsauskunft über `household-location.ts` | Einen Standort nennen, nach ihm fragen und etwas einkaufen sind verschiedene Absichten. | Freigaben, geprüfte Quelle, Aktualität und separate Prüfung der Speicherung |
| Einkaufsänderungen | Direkte Übernahme des Texts nach einem Doppelpunkt | Auch beschriftete Listen als ganze Nachricht lesen und Korrekturen berücksichtigen | Nur belegte Produkte, signierte Vorschau, Versionsabgleich und erneute Berechtigungsprüfung |
| Einkauf und Wochenplan | `candidate`, freie Zusagen als direkter Klick, deutsche Frageanfänge im Eingangsweg | Freie Nachrichten auch nach einer Karte über das Modell einordnen. Die Karte liefert nur den belegten Bezug. | Tag, Listenstand, Empfänger, Gültigkeit und Signatur der Auswahl |

Die Sprache einer Terminvorschau folgt der Dialogplanung. Titel, Datum, Uhrzeit, Zuständigkeit und Überschneidungen werden lokal eingesetzt. Ein Knopfdruck löst keine Übersetzung aus.

## Was lokal bleibt

- Kontosteuerung, Einwilligung, Widerruf, Datenschutz, Freigaben und Fehlerbehandlung bleiben auch bei einem Modellausfall verfügbar. Die bisherigen direkten Abmeldebefehle für Briefings und Familienhinweise können ausschließlich den jeweiligen Versand ausschalten.
- Der alleinstehende Befehl „Stop“ oder „Stopp“ darf mit Punkt oder Ausrufezeichen enden. Fragen, längere Sätze und weitergeleitete Nachrichten trennen keine Verbindung.
- Das bestehende Kurzformat für ein einmalig terminiertes Briefing bleibt bei den Erinnerungen. Eine einzelne Uhrzeit ergibt dort einen einmaligen Vorschlag. Für wiederkehrende Zustellungen zeigt Ordilo die Häufigkeit auf einer eigenen Bestätigungskarte.
- Explizite Befehle und Karten haben ein eigenes Protokoll. Dazu gehören die Verknüpfung, Menüeinträge, die Gastlinkverwaltung und signierte Knöpfe. Ein Teil der Befehle und der technischen Meldungen ist deutsch. Diese direkten Bedienwege haben eigene Regeln für Speicherung und Bestätigung.
- Die Fachmodule im Wochenplaner verarbeiten Menüeingaben und Karten. Ihre Parser sind kein zweiter Eingang für beliebige freie Nachrichten. Eine Zahl allein bestätigt keine vorgeschlagene Änderung.
- Kalender und Aufgaben haben zusätzliche Prüfungen für Datumsangaben, Zeitbelege und die Trennung von Termin und Aufgabe. Die Auswertung einzelner Belege und lokale Befehlsformate sind noch sprachabhängig. Ein Suchergebnis darf keine Uhrzeit oder zweite Aufgabe erfinden.
- Für eine frühere Zeitangabe nennt der Kalenderplaner die Position der Nutzernachricht im noch gültigen Verlauf. Bei einer Ortssuche müssen die Zeiten dort oder in der aktuellen Nachricht belegt sein. Eine fehlende Zeitspanne lässt sich nur ergänzen, wenn die genannte Zeit der Person und die wiederholte Zeit der Antwort übereinstimmen. Ein Bezug zum offenen Entwurf erlaubt keine Ausführung.
- Bei mehreren zusammenhängenden Nachrichten bestimmt das Modell, ob eine Ergänzung nur Hintergrund ist. Der Server verwendet dafür die tatsächlichen Nachrichtengrenzen. Ein Zeilenumbruch in einer Nachricht reicht nicht.
- Die Freigabe zur Speicherung eines Familienhinweises bleibt enger als die Fähigkeit, eine Aussage zu verstehen. Fehlende Freigaben dürfen auch durch eine Umformulierung nicht umgangen werden.

Die automatische Ferienauskunft hat derzeit eine geprüfte Quelle für Hamburg. Für andere Regionen nennt Ordilo diese Grenze. Ein aufgelöster Ferienzeitraum bleibt für Rückfragen verfügbar. Bei einer offenen Ortsfrage prüft der Server die ursprüngliche Anfrage erneut. Er übernimmt die gewünschte Aktion und das Jahr nur aus einer gültigen Anfrage. Bedingungen wie die Anzahl aufeinanderfolgender freier Tage verbleiben dabei in der verschlüsselten, maskierten Anfrage. Sie erreichen die Planung nur bei einer passenden Ortsantwort und unverändertem Datenstand. Die Lesefreigabe reicht für einen Kalendereintrag nicht aus.

## Neue Fehler beheben

1. Einen synthetischen Dialog mit gleichem Bezug, aber veränderter Wortwahl und Sprache ergänzen. Einen Gegenfall mit gleicher Wortwahl und anderer Absicht hinzufügen.
2. Die erste falsche Entscheidung bestimmen. Mögliche Ursachen sind fehlender Kontext, eine unklare Auswahl von Werkzeugen, eine falsche Modellentscheidung, eine fehlende Quelle oder eine fehlerhafte Ausführung.
3. Das allgemeine Verhalten an dieser Stelle korrigieren. Keine Nutzerzitate in Laufzeitverzweigungen übernehmen. Bei unklarer Zuordnung darf eine Rückfrage keine privaten Daten enthalten.
4. Rechte, veraltete Karten, doppelte Klicks und widersprüchliche Entscheidungen auch mit absichtlich falschen Modellantworten testen.

## Prüfen und vergleichen

`semantic-boundaries.test.ts` gehört zur regulären Testsuite. Der Test inspiziert den TypeScript-Syntaxbaum ausgewählter Entscheidungsstellen. Er meldet neue Textvergleiche, Muster, Listenabfragen und ungenutzte Ausnahmen. Er sucht außerdem nach entfernten Einstiegspunkten. Er erkennt keine beliebig ausgelagerten Klassifikatoren und bewertet keine Antwortqualität. Neue Entscheidungsstellen in die Prüfliste eintragen.

```sh
npx vitest run src/lib/agent/__tests__/{semantic-boundaries,semantic-routing,handoff-boundary}.test.ts
```

Der folgende freiwillige Lauf verwendet den konfigurierten Modellschlüssel und kostet bis zu 78 Modellanfragen. Er übermittelt ausschließlich die 39 erfundenen Testeingaben und den zugehörigen synthetischen Kontext. Werkzeugzugriff und WhatsApp-Versand sind im Test gesperrt.

```sh
ORDILO_ROUTING_CHECK=1 npx vitest run src/lib/agent/__tests__/semantic-routing.test.ts
```

Die Spalte `before` hält fest, welcher alte Erkenner bei derselben Eingabe gegriffen hätte. 18 von 36 Eingaben passen zu einem historischen Muster. Die übrigen wären weitergegeben worden. Das ist keine frühere Erfolgsquote. Heute prüft der Lauf die erste Entscheidung, die Sprache, bei Familienfragen die Art des Personenbezugs und bei reinen Leseanfragen die Aktionsgrenze. Er weist Weitergaben an weitere Leser, abweichende Entscheidungen und technische Ausfälle getrennt aus. Eine Weitergabe kann zugleich vom erwarteten direkten Lesepfad abweichen. Die abschließende Antwortqualität braucht eine eigene [Gesprächsprüfung](dialogue-review.md). Die tatsächliche Ausführung prüfen die [signierten WhatsApp-Tests](whatsapp-qa.md).

Für die Ferienfälle gibt es eine eigene Stichprobe mit neun Eingaben auf Deutsch, Englisch, Französisch und Spanisch. Der Lauf prüft die gewählte Sprache, die Absicht, den Zeitraum, die Region und die Grenze für Änderungsvorschläge. Im ersten abgeschlossenen Lauf entsprachen alle neun Entscheidungen der Erwartung. Ein vorheriger Verbindungsfehler lieferte keine auswertbare Modellentscheidung. Der Test verwendet nur erfundene Daten und höchstens 18 Modellanfragen. Er liest weder die amtliche Quelle noch private Daten.

`ORDILO_BREAK_CHECK=1 npx vitest run src/lib/agent/__tests__/semantic-routing.test.ts`

### Die ersten beiden Vergleichsläufe

Die Reihenfolge und die Erwartungen stehen im [Dialogsatz](../../src/lib/agent/__tests__/semantic-routing.test.ts). Beide Läufe verwendeten dieselben 36 Eingaben und prüften zusätzlich die Art des Personenbezugs. Je Lauf gab es 36 Modellanfragen ohne technische Ausfälle.

| Fälle | Thema | Historischer Mustertreffer | Erwartete Erstentscheidung im ersten Lauf | Im zweiten Lauf |
| --- | --- | --- | --- | --- |
| 1–6 | Aufgaben und Erinnerung | 3/6 | 6/6 | 6/6 |
| 7–14 | Reaktion, Angebot und Ablehnung | 4/8 | 8/8 | 8/8 |
| 15–18 | Zeit und Inhalt eines Entwurfs | 2/4 | 4/4 | 4/4 |
| 19–24 | Zeitvergleich, Tages- und Wochenplan | 3/6 | 6/6 | 6/6 |
| 25–36 | Personen, Schule, Geburtstag und Routinen | 6/12 | 11/12 | 11/12 |

Im ersten Lauf ging Fall 31 an einen weiteren Leser. Das Modell erkannte den indirekten Personenbezug, sollte aber direkt das Geburtsdatum anfordern. Im zweiten Lauf behandelte das Modell in Fall 34 einen neuen Namen als Fortsetzung der bisherigen Schulauskunft. Der lokale Leser verwirft so einen alten Bezug, wenn er eine andere bekannte Person in der Nachricht erkennt. Bei unbekannten Namen bleibt eine Fehlinterpretation möglich. Die Tests für den Personenwechsel prüfen diesen Schutz getrennt. Der strenge Modellvergleich blieb in beiden Läufen rot. Eine Stichprobe mit zwei Läufen belegt keine allgemeine Zuverlässigkeit.

### Erneuter Vergleich mit der erweiterten Gesprächssteuerung

Nach der Überarbeitung kurzer Sprachwechsel und der Ferienabfragen lief derselbe Dialogsatz mit denselben Erwartungen noch einmal. Zusätzlich stand dem Modell die Ferienfunktion zur Verfügung. 36 von 36 Erstentscheidungen passten, darunter beide zuvor abweichenden Fälle. Es gab keine technischen Ausfälle. Der Lauf prüft die erste Entscheidung. Er misst weder die Qualität der endgültigen Antwort noch die Zustellung über WhatsApp.

## Eigeninitiative

Die Prüfung der Gesprächslogik erfasst auch die Einstellungen, den Kontext und die Auswahl [zusätzlicher Hinweise](initiative.md). Ein Vergleich mit der aktuellen Nachricht stellt sicher, dass ein übernommenes Thema wörtlich von der Person stammt. Die Entscheidung über Absicht und Zeitpunkt trifft das Modell. Die Anwendung prüft Bestätigung, Zugriffsrechte, Versandfenster und die Aktualität der Belege.

Bei Vorbereitungshinweisen zählt nur die noch offene Pflicht. Eine teilweise Befreiung hebt andere Bedingungen nicht auf. Die Bitte um Hinweise unterscheidet sich von einer ausdrücklich angeforderten Prüfung mit Rückmeldung. Für die Statusanzeige werden nur statische Beschriftungen übersetzt.

## Zusagen und Übergaben

Eine Anfrage ist an zwei verknüpfte Konten gebunden. Die Liste zeigt nur die eigenen Anfragen und wechselt über signierte Seiten zur nächsten. Bei einer zurückgezogenen Zusage sehen beide den Widerruf bis zum Ablauf der Anfrage. Eine Nachricht an die andere Person setzt die üblichen Freigaben voraus.

Eine Familienanfrage darf mehrere Tage oder einen ungenauen Zeitraum nennen. Erst wenn ein passender Kalendereintrag zum genannten Titel oder zur betroffenen Person vorliegt, fragt Ordilo bei unklarem Datum nach einem einzelnen Tag. Nur ein eindeutiger Tag kann zu einer Vorschau für die Übergabe führen. Bei mehreren Treffern fragt Ordilo nach. Nur die eingetragene Person oder bei einem unbesetzten Termin dessen Ersteller kann die Übergabe starten. Beide sehen den Termin vor der Bestätigung. Für einzelne zukünftige Termine speichert die Datenbank die neue Zuständigkeit, die Antwort und den Versandauftrag gemeinsam. Serien, Dokumententermine und mehrtägige Termine bleiben im Kalender zu klären. Der spätere Widerruf einer Zusage informiert die Beteiligten. Er weist niemandem automatisch einen Termin zu.

Bei gleichzeitigen Ergänzungen der Einkaufsliste prüft Ordilo den Produktbezug und den restlichen Plan erneut. Nur unabhängige Ergänzungen dürfen auf dem neueren Stand wiederholt werden. Die Kennung der Nachricht bleibt gleich. Alte Knöpfe zum Abhaken und Rückgängigmachen bleiben an den ursprünglichen Stand gebunden.

## Einzelchats mit gemeinsamen Absprachen

Bei einer Frage nach einer Zusage unterscheidet der Gesprächsplan die Richtung und bei Bedarf den anderen Beteiligten. Die lokale Abfrage prüft beide aktuellen Kontoverknüpfungen und zeigt nur die eigenen Absprachen. Zurückgezogene und abgelehnte Anfragen zählen nie als gültige Zusage. Eine Frage zur Besetzung einer Fahrt geht an den Fahrplan.

Bei einer berichteten Zuständigkeit bleibt der vollständige Satz zunächst im Chat. Eine eindeutige Person kann über die signierte Vorschau gefragt werden. Eine gemeinsame Notiz hat eine eigene Vorschau mit eigener Freigabe. Bei der Fahrtensuche können gemeinsame Notizen zur selben Person und zum selben Datum ergänzend erscheinen. Das Datum bezieht sich auf den Zeitpunkt der Notiz. Die Notiz allein belegt keine Zusage.

Erkennt der lokale Vergleich einen anderen Namen in der aktuellen Nachricht, bleibt nur das bisherige Thema als Hilfe. Das Modell erfährt keinen Namen aus dem Verzeichnis. Es darf die vorherige Person dabei nicht stillschweigend übernehmen. Die lokale Prüfung vor dem Lesen bleibt bestehen.

Für eine Rückfrage nach einem Vorschlag bleiben nur die maskierten Worte der Person im bisherigen Chatfenster. Berechtigung, Speicherstand und die ursprüngliche Frist von 30 Minuten gelten weiter. Ein Vorschlag belegt weder eine Zusage noch einen gespeicherten Termin. Bei einer reinen Zeitkorrektur kann der Änderungsplan weder Titel noch Zuständigkeit festlegen.

Die Prüfung der Gesprächslogik umfasst auch `spoken-request` und `shared-evidence`. Die Modellsuite `agreements` vergleicht Zusagen, Fahrten, Berichte, private Mitteilungen und hypothetische oder zitierte Aussagen auf Deutsch, Englisch und Französisch.

Bei einem selbst berichteten Einkauf oder der aktuellen Abwesenheit eines namentlich genannten Kindes kann die Gesprächssteuerung direkt die passende Vorschau anbieten. Ordilo prüft Produkte und Namen gegen die aktuelle Nachricht. Die bisherigen Freigaben, Zuständigkeiten und Bestätigungen bleiben erforderlich. Die Suite `agreements` prüft auch Fragen, Verneinungen und hypothetische Aussagen in mehreren Sprachen.
