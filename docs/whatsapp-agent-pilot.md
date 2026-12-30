# Ordilo-Agent auf WhatsApp

> Für den aktuellen Betrieb gilt die [Startanleitung](whatsapp-launch.md). Die folgenden historischen Pilotschritte beschreiben frühere Freigaben und Tests. Fehlende Agentenfilter öffnen den Zugriff.

Für einen begrenzten Test alle Migrationen in Reihenfolge anwenden und die folgenden beiden Servervariablen **vor der ersten Bereitstellung** setzen. Fehlt noch eine Verbindungs-ID, zunächst mit `ORDILO_AGENT_WHATSAPP=0` bereitstellen. Erst nach der Verknüpfung die ID eintragen und den Agenten zusammen mit dem Filter neu bereitstellen.

- `ORDILO_AGENT_WHATSAPP=1`
- `ORDILO_AGENT_WHATSAPP_BINDINGS` enthält die freigegebenen Verbindungs-UUIDs, durch Kommas getrennt. Keine Telefonnummern oder Platzhalter verwenden.

Zum Abschalten den ersten Schalter auf `0` setzen und die Serverversion neu bereitstellen. Bestehende signierte Vorschläge behalten ihre normale Laufzeit. MCP und App verwenden weiterhin ihre bisherigen Dialoge.

## Abnahme

1. Zwei Testaufgaben für morgen anlegen. „Was steht morgen an?“ und „Was davon kann warten?“ senden.
2. „Die zweite auf Freitag“ muss die zweite angezeigte Aufgabe im Vorschlag zeigen. Vor dem Klick und nach „Ja“ bleiben die Daten unverändert.
3. Per Button bestätigen und in App und MCP das Datum prüfen. Mit einer neuen Liste auch Abbrechen und eine parallele Bearbeitung prüfen.
4. Eine frühere Liste zitieren. Nach 30 Minuten oder sechs neueren Antworten muss Ordilo nachfragen. Nach Entzug und erneuter Erteilung der Rechte darf der alte Bezug nicht zurückkommen.

Der Server speichert die angezeigte Reihenfolge, Filter und gegebenenfalls eine offene Auswahl verschlüsselt am vorhandenen Job. Nur erfolgreich versandte Antworten mit Nachrichtendigest sind referenzierbar. Der Hintergrundjob räumt abgelaufene Einträge minütlich auf. Keine Nachrichten, Schlüssel oder Verbindungsdaten in Logs kopieren.

Der lokale Test in `src/app/api/whatsapp/__tests__/local.test.ts` benötigt eine isolierte lokale Supabase-Instanz mit Migration 0108 und `ORDILO_WA_LOCAL=1`. Modell und Meta sind simuliert. Mit „doch Montag“ lässt sich ein einzelner offener Vorschlag korrigieren. Bei mehreren Vorschlägen direkt auf die passende Nachricht antworten. Erst der neue Button bestätigt die Änderung. Der alte Button wird schon beim Erstellen des Ersatzes ungültig.

## Persönliche Notizen und Antwortwünsche

Mit aktiver KI-Einwilligung und Lesefreigabe gelten diese Befehle nur für die freigeschaltete WhatsApp-Verbindung.

- „Merk dir: Die Schulmappe ist im Flur“ speichert eine von höchstens fünf Notizen mit je 160 Zeichen. Bitte keine Zugangsdaten senden. Der Filter erkennt nur einige typische Muster.
- „Was hast du dir gemerkt?“ zeigt Notizen und Antwortwünsche. „Vergiss Die Schulmappe ist im Flur“ entfernt die passende Notiz. „Vergiss alles“ löscht auch die Antwortwünsche. Bereits gesendete Nachrichten bleiben im Chat.
- Dasselbe geht frei formuliert und in [jeder Sprache](quality/languages.md), zum Beispiel „Oma mag keine Nüsse, merk dir das mal“. Ordilo zeigt dann zuerst eine Vorschau.
- „Antworte kurz“ und „Antworte wieder normal“ ändern die Bestätigung nach dem Speichern. „Ohne Emojis“ und „Mit Emojis“ steuern das Häkchen beim Abhaken. Titel bleiben unverändert.

Diese Befehle laufen lokal im Server ohne Modellaufruf. Die Notizen werden nur auf Nachfrage angezeigt. Sie lösen keine Aktionen oder zeitgesteuerten Nachrichten aus. Die Daten bleiben verschlüsselt in `wa_memory` über das 30-Minuten-Fenster hinaus gespeichert. Widerruf, Rollenwechsel oder Trennung löschen sie. Das Abschalten des Piloten allein löscht sie nicht. Vor einem Schlüsselwechsel den Speicher leeren. Alte Daten lassen sich ohne alten Schlüssel nicht mehr lesen.

## Hamburger Schulferien

Für die Ferienauskunft müssen Migration 0110, ein freigeschalteter Gesprächsagent, die Lesefreigabe und die KI-Einwilligung vorliegen. Ist das Server-Secret `ORDILO_WHATSAPP_PILOT_RECIPIENT` gesetzt, beschränkt es den Zugriff auf diese Empfängernummer. Die Auskunft selbst greift nur auf die öffentliche Quelle zu. Bei gemeinsamer Planung kann Ordilo freigegebene Termine und Fristen innerhalb des bestätigten Zeitraums prüfen. Die Quelle ist die [Ferienübersicht der Stadt Hamburg](https://www.hamburg.de/leben-in-hamburg/ferien-feiertage-termine-378818). Beim Abruf wird weder die Frage noch ein Familieninhalt übertragen.

„Wann sind die Herbstferien?“ sucht den nächsten veröffentlichten Zeitraum. Bei unbekanntem Ort fragt Ordilo nach dem Bundesland. Der Agent versteht die Ortsangabe auch in einer anderen Sprache. Der Server prüft, ob die Ortsfrage für diese Person noch offen ist, und übernimmt den ursprünglichen Auftrag und das Jahr. „Merk dir: Wir sind in Hamburg“ speichert den Ort auch für spätere Anfragen. „Vergiss Wir sind in Hamburg“ entfernt diese Notiz.

Für einen Vorschlag und erneut beim Bestätigen prüft der Server die Kalenderfreigaben `ORDILO_AGENT_CALENDAR_BINDING` und `ORDILO_AGENT_CALENDAR_WRITE_BINDING` sowie `tasks.read` und `tasks.propose`. „Trag bei uns mal bitte die ganzen Schulherbstferien ein“ liefert dann den Vorschlag mit beiden Grenztagen. Erst „Eintragen“ am zugestellten Vorschlag schreibt einen ganztägigen Kalendereintrag mit inklusivem Enddatum. „Abbrechen“ schreibt keinen Termin. Ein Vorschlag läuft nach 15 Minuten ab. Ein identischer Zeitraum mit dem Titel „Herbstferien“ oder „Herbstferien Hamburg“ wird beim Bestätigen erkannt. Keine automatische Wiederholung für andere Jahre.

Der Pilot unterstützt einzelne veröffentlichte Hamburger Herbst-, Weihnachts-, Frühjahrs-, Mai- und Sommerferien. Bei fehlenden oder widersprüchlichen Daten bleibt der Kalender unverändert. Andere Bundesländer und bewegliche schulinterne freie Tage sind noch offen. Öffentliche Websuche hat eine eigene Freigabe.

## Gesprächspilot mit AI SDK

Der Gesprächspilot ist separat schaltbar. Vor dem Einschalten die Migrationen 0111 und 0112 in Reihenfolge anwenden und die gesamte Serie bereitstellen. Die bisherige Freigabe der Einzelverbindung, gültige Rechte, KI-Einwilligung und ein funktionierender Meta-Versand bleiben erforderlich.

| Servervariable | Wirkung |
| --- | --- |
| `ORDILO_AGENT_LOOP=1` | Gesprächsführung, Ferienrecherche, Aufgaben, Rückmeldung zu einer offenen Dokumentfrage und bestätigte Einmalerinnerungen |
| `ORDILO_AGENT_CALENDAR_BINDING` | Optional nach Freigabe die genaue Verbindungs-ID setzen. Ordilo darf für bis zu 56 Tage die belegten Tage im Familienkalender prüfen. Titel, Orte und Teilnehmer bleiben außen vor. |
| `ORDILO_AGENT_WEB=1` | Öffentliche Websuche über eine separate Modellanfrage mit Quellen. Pro Nachricht höchstens eine Suche. |
| `ORDILO_BROWSER_SANDBOX=1` | Pro Seitenaufruf eine temporäre Vercel Sandbox im Ordilo-Projekt. Hat Vorrang vor WSS und benötigt ebenfalls die Hostliste. |
| `ORDILO_BROWSER_WS` | Optionaler geschützter WSS-Endpunkt eines isolierten Playwright-Chromium-Servers passend zu playwright-core 1.61.1. Kein Benutzerprofil verwenden. |
| `ORDILO_BROWSER_HOSTS` | Für die Sandbox erlaubt der einzelne Wert `public` wechselnde öffentliche Domains aus aktuellen Suchtreffern. Alternativ und bei WSS nur kommagetrennte exakte öffentliche Hosts. Ohne Liste oder ohne aktiven Browserdienst bleibt der Browser aus. |

Die Vercel-Variante verwendet die Projektidentität und eine nicht persistente MicroVM mit 38 Sekunden Laufzeit. Sie installiert Chromium und Playwright mit dem separaten Lockfile aus der npm-Registry ohne Installationsskripte. Danach ist nur der geprüfte Quellhost erlaubt. Jede VM prüft die IPv4-Antworten selbst und bindet ihre HTTPS-GETs an eine geprüfte Adresse. Die JSON-VM kann eine andere öffentliche Adresse desselben Hosts erhalten. IP-Literale, Sondernetze, Abfrageparameter außer entfernten UTM- und trk-Parametern und erkennbare Login- und Buchungspfade sind gesperrt. Der Browser öffnet keine frei eingegebenen URLs. HTTP-Folgelinks werden ausschließlich über HTTPS versucht. Der Abruf stoppt bei Weiterleitungen und bei mehr als 2 MB HTML. Aus statischem HTML werden bis zu zwölf gleichursprüngliche Skripte (.js oder .mjs bis je 750 kB, optional mit numerischem Versionsparameter v) vorgeladen. Erst nach Sperrung des Netzwerks führt Chromium Inline- und vorgeladene Skripte aus. Keine Formulare. Nur im Modus public dürfen zusätzlich aus den ersten 128 externen Verweisen bis zu sechs statisch eingebundene Bibliotheken von bis zu drei fremden HTTPS-Ursprüngen kommen. Separate VMs prüfen DNS, JavaScript-Inhaltstyp und CORS. Die Integritätsprüfung des Browsers bleibt aktiv. Dynamische Importe außerhalb des Caches bleiben gesperrt. Ordilo erkennt bis zu drei öffentliche JSON-GETs pro Seite aus beobachteten Fetch- und XHR-Anfragen (je 200 kB). Die Routen sind nicht auf feste Sammlungen begrenzt. Jede Zieladresse wird auf geschützte Pfade, Aktionen und zulässige Parameter geprüft. Im Modus public darf die Datenquelle auf einer anderen HTTPS-Domain liegen. Pro Ursprung lädt eine separate VM ohne Cookies und ohne übernommene Browser-Header. Fremde Antworten benötigen eine CORS-Freigabe für den Seitenursprung oder *. Die Prüfung erfolgt nach dem GET. Chromium bleibt offline und erhält die Antworten beim zweiten Rendern. Bis zu drei Seiten parallel, insgesamt 24.000 Zeichen Seitentext und 53 Sekunden für Recherche. Jeder Versuch nutzt eine eigene VM. Ordilo vergleicht Suchtreffer und kann geprüften Links aus den gerenderten Seiten per Nummer folgen. Keine Chatdaten oder Zugangsdaten in die VM kopieren. Ordilo prüft Quellen intern. Im Chat entfallen Quellenlisten, API-Hosts und Seitenangaben. Ordilo antwortet warm und direkt, mit einer konkreten Empfehlung, wenn eine Entscheidung ansteht. Nutzungsabhängige Kosten sind möglich. Zum Abschalten die Variable entfernen und erneut deployen.

Den externen WSS-Browserdienst in einem eigenen Netz ohne Zugriff auf interne Dienste, lokale Adressen und Cloud-Metadaten betreiben. Ausgehenden Verkehr auf freigegebene Hosts begrenzen und Ressourcenlimits am Dienst setzen. WSS liest nur zitierte HTML-Seiten ohne Linkverfolgung. Der Browser öffnet aufklappbare Texte und liest den Hauptinhalt. Skripte, Weiterleitungen, Formulare, Logins und Buchungen sind nicht vorgesehen.

Die Gesprächsschleife läuft bis zu vier Modellschritte mit einem Abbruchsignal nach 18 Sekunden, mit Browser bis zu neun Schritte und 65 Sekunden. Das Modell sieht die aktuelle maskierte Nachricht, höchstens einen kurzen vorherigen Austausch, Stilwünsche, gegebenenfalls Hamburg, die Anzahlen offener Vorschläge und gelisteter Aufgaben sowie die angefragten Ergebnisse. Gesprächsbezüge nutzen den vorhandenen verschlüsselten 30-Minuten-Speicher. Bei Kalenderabfragen wird von der Antwort nur der öffentliche Ferienzeitraum übernommen. Ein Wechsel der Notizversion entwertet den Bezug. „Vergiss alles“ löscht die persönlichen Notizen. Freie Notizen, Aufgabenlisten und das Dokumentarchiv werden der Gesprächsschleife nicht mitgegeben.

Die Websuche bekommt nur geprüfte Stichwörter aus der aktuellen Nachricht und einem kleinen öffentlichen Wortschatz. Der Filter für private Angaben kann freie Texte nie vollständig erkennen. Nach Webinhalten sind weitere private Lesezugriffe und Übergaben für Änderungen im selben Durchlauf blockiert. Die direkte Ferienquelle bleibt für Kalendervorschläge maßgeblich.

Wählt das Modell ein umformuliertes Stichwort, kann es die Auswahl einmal mit Wörtern aus der aktuellen Frage korrigieren. Dafür kann ein weiterer Modellschritt innerhalb des bestehenden Limits anfallen. Die Websuche erhält erst die vollständig geprüfte Auswahl. Gesperrte Namen und private Angaben bleiben geschützt. Fehlen bei mehreren Teilfragen öffentliche Stichwörter, fragt Ordilo nur einmal nach. Bereits beantwortete Punkte behalten ihre Nummern.

### Abnahme in einer isolierten Umgebung

1. „Wir müssen langsam die Herbstferien planen.“ Bei bekannter Stadt und Kalenderfreigabe Zeitraum, Quelle und belegte Tage prüfen. „Trag die bitte ein“ muss erneut nachschlagen und vor dem Schreiben eine Bestätigung verlangen.
2. PDF senden und vor Abschluss der Analyse auf die Ablagebestätigung antworten. Ohne erneute Frage muss nach der Analyse die belegte Antwort folgen. Kein Versand bei entzogenem Dateizugriff.
3. „Erinnere mich in einer Stunde an Koffer packen.“ Datum und Uhrzeit prüfen und per Button bestätigen. Die Vorschau gilt höchstens 15 Minuten. Der Auftrag gilt für die nächsten 23 Stunden. Ab Migration 0113 startet der Versand in den letzten 30 Sekunden vor dem Ziel. Alle zehn Sekunden prüft der Scheduler die Warteschlange. Nach der Zielzeit wird kein neuer Versand gestartet. Die Zustellung auf dem Gerät hängt von Meta und dem Netz ab. Für zeitkritische Alarme ungeeignet.
4. „Schau mal nach Familienhotels auf Mallorca.“ Aktuelle Quellen überprüfen. Bei fehlender Webfreigabe darf Ordilo keine Livepreise erfinden.

Dateien werden minütlich geprüft. Erinnerungen müssen mehr als 30 Sekunden vorher bestätigt werden. Der Scheduler ruft für wartende Erinnerungen den geschützten Endpunkt `/api/whatsapp/reminders` auf. Das ursprüngliche 24-Stunden-Fenster verlängert sich dadurch nicht. Zum Abschalten `ORDILO_AGENT_LOOP=0` setzen und neu bereitstellen. Bereits bestätigte normale Aufgaben- und Kalenderaktionen bleiben erhalten.

Die Tests `supabase/tests/whatsapp_documents.sql` und `supabase/tests/whatsapp_reminders.sql` brauchen eine isolierte, vollständig migrierte Datenbank. Der signierte lokale Test nutzt `ORDILO_WA_LOCAL=1` und simuliert externe Dienste. Der separate Test mit `ORDILO_BROWSER_LOCAL=1` benötigt lokal installiertes Chrome und verwendet Loopback und lokal simulierte HTML- und JavaScript-Antworten.

Mit Vercel-Projektidentität prüft `ORDILO_SANDBOX_TEST=1 npx vitest run src/lib/agent/__tests__/sandbox-live.test.ts` den vollständigen Browseraufruf in einer kurzlebigen VM. Er öffnet die öffentliche Preisseite des Miniatur Wunderlands und erwartet den Abschnitt „Schulgruppen“. Änderungen an der externen Seite können die Prüfung beeinflussen. Die VM verwendet das Standardabbild für amd64 und die mitgelieferten NSS-Bibliotheken und Schriftarten. Der Test läuft nur auf ausdrücklichen Aufruf und verwendet das Sandbox-Kontingent des Projekts.

## Sprachnachrichten und Dateisuche

Im Gesprächspiloten mit Leserecht für Aufgaben, gültiger Verbindung und KI-Einwilligung werden direkt aufgenommene WhatsApp-Sprachnachrichten als Fragen oder Aufträge behandelt. Die Aufnahme muss als Sprachnachricht gekennzeichnet sein und Ogg Opus enthalten. Höchstens 4 MB, zwei Minuten und 1.500 Zeichen nach der Transkription. Das gemeinsame Familienlimit liegt bei 50 Sprachversuchen am Tag. Meta-Metadaten, Hash, Größe, Stream und Berechtigung werden geprüft. Die Aufnahme geht zur Transkription an OpenAI und wird in Ordilo nicht als Datei abgelegt. Für das Transkript gelten die normalen Regeln des Textdialogs einschließlich verschlüsseltem Kontext. Für Notizen, Einstellungen oder Trennung bitte Text verwenden. Änderungen an Aufgaben, Erinnerungen und Termine brauchen weiterhin den passenden Button.

Ab Migration 0136 durchsucht „Suche in meinen Dateien nach Elternabend“ die eigenen weiterhin freigegebenen WhatsApp-Ablagen dieser Verbindung ohne Altersgrenze. Ein Treffer lässt sich direkt beantworten. Nach der wörtlichen Suche hilft bei Bedarf die semantische Suche. Die App und „Suche im Archiv nach Schulveranstaltung“ nutzen das Familienarchiv. Ohne KI-Einwilligung oder aktuelle Lesefreigabe gibt es keinen Zugriff. Zugangsdaten sind gesperrt. Eigene Dateien mit Korrekturen bleiben von der persönlichen Suche ausgenommen. Alte Uploads lassen sich einer Verbindung rückwirkend nur zuordnen, solange der Versandbeleg noch vorliegt. Bereits archivierte Dokumente bleiben über die Familiensuche auffindbar.

Unter `/admin?tab=whatsapp` sehen verifizierte Admins Zähler für das zurückliegende Tagesfenster. `whatsapp.job_processed` erfasst die Dauer eines Bearbeitungsschritts einschließlich Wiederholungen, keine Zustellbestätigung. Bei `whatsapp.voice_failed` nur die Verarbeitungsphase, die Dauer und bei einer Fehlerantwort der Spracherkennung den numerischen HTTP-Status erfassen. Keine Audioinhalte, Transkripte oder Suchbegriffe protokollieren.

Bei „Aufgabe für heute, um 15 Uhr das Paket holen“ bleibt die Zeit im Titel. Eine Benachrichtigung erfordert einen eigenen Wunsch und eine Bestätigung. Bei „Was steht heute auf meiner Liste und erinner mich daran um 15 Uhr“ nach dem konkreten Erinnerungswunsch fragen. Keine Erinnerung aus einem gelesenen Titel ableiten.

`whatsapp.voice_processed` misst Download, Transkription und die gesamte Sprachverarbeitung in Millisekunden. Die anschließende Planung und Zustellung sind darin nicht enthalten.

Für freigegebene Text-, Sprach- und Dateinachrichten setzt Ordilo beim ersten Versuch den Lesestatus und die Schreibanzeige parallel zur Verarbeitung. Die Nachrichten-ID bleibt im verschlüsselten Eingang. Bei Fehlern läuft die Bearbeitung weiter. `whatsapp.ack` enthält nur den HTTP-Status.
