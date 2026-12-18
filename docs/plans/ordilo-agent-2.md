# Ordilo Agent 2.0

## Ziel und Ausgangspunkt

Eine beiläufige Aussage soll Tage später helfen. Eine Frage, Vermutung oder weitergeleitete Nachricht darf dabei kein neues Familienwissen erzeugen. Das Gespräch bleibt im Vordergrund. Auf eine Geschichte vom ersten Schultag darf Ordilo reagieren, ohne das Speichern zu kommentieren.

Stand #351. Die 100 kontrollierten Fälle sind grün. Im echten Verlauf auf #350 gab es 26 identische längere Antworten und einen Median von 4,27 Sekunden. Zustellung ist kein Beleg für richtige Antworten. Nach #351 wurde dieser Live-Test noch nicht wiederholt.

## Reihenfolge

1. **Messgrundlage.** Neue, getrennte Tests für Aussagen, Lücken, Korrektur, Mehrdeutigkeit und unerwünschtes Lernen in vier Sprachen. Personen und Werte austauschen. Den bisherigen Notizpfad als Referenz messen. Die 100 bestehenden Fälle unverändert lassen.
2. **Erkennung im Testbetrieb.** Das Modell klassifiziert die aktuelle Äußerung und liefert belegte Textstellen. Nur eindeutig zugeordnete Vorschläge zulassen. Einen kurzen Nachtrag nur an eine offene, aktuelle Frage binden. Keine Datenbankänderung und keine zusätzliche Modellanfrage im Live-Chat. Start mit Bildungseinrichtungen als begrenztem Testbereich.
3. **Privater Speicher und Kontrolle.** Den verschlüsselten WhatsApp-Speicher in eine kanalunabhängige Schnittstelle überführen. Eigene Freigabe je Person, Familie und Verbindung, standardmäßig aus. Einmalig erklären und aktivieren, danach keine Bestätigung pro alltäglichem Fakt. Schule und andere Angaben zu Kindern separat freigeben. Eigene Erinnerungen bleiben privat. Freigabe für eine ganze Familie ist eine eigene Entscheidung. Herkunft, Gültigkeit, Widerruf, Anzeigen und Löschen einschließlich abgeleiteter Indizes testen. Bestehende Notizen bleiben erhalten.
4. **Lernen nach der Antwort.** Im Worker nach dem Versand verarbeiten, mit eindeutiger Ereignis-ID, erneuter Freigabeprüfung und begrenzten Wiederholungen über die bestehende Queue. Eine zwischenzeitliche Löschung darf nichts wiederherstellen. Text und bestätigte Transkripte getrennt bewerten. Dokumente, Webseiten, Zitate und Modellausgaben sind keine persönlichen Aussagen. Keine Passwörter, Gesundheitsdaten oder Standortverläufe übernehmen. Fehler blockieren keine Antwort.
5. **Beziehungen und Zeit.** An Mitglieds-IDs aus family-graph binden. Schulwechsel ersetzt den aktuellen Stand mit Zeitbezug. Konflikte offenlassen, keine Verwandtschaft aus Alter oder Partnerschaft ableiten. Rollen, wiederkehrende Aktivitäten und Präferenzen nacheinander mit eigenen Negativfällen ergänzen. Ereignisse wie der erste Schultag bekommen ein eigenes Ablaufdatum.
6. **Abruf und Gespräch.** family-focus und family-evidence um berechtigte, aktuelle Erinnerungen ergänzen. Erst Rechte und Person, dann Relevanz und Aktualität prüfen. Bei „Woher weißt du das?“ die konkrete Herkunft nennen. Mit simuliertem Tageswechsel, Namensgleichheit, Sprachwechsel, Korrektur und Vergessen testen. Fremde Familien dürfen auch über semantische Suche nie erreichbar sein.
7. **Stimme und Dialog.** voice.ts, family-dialogue und Aktionsantworten über gemeinsame Gesprächsregeln verbinden. Intention, geklärte Punkte und kürzliche Antworten berücksichtigen. Fakten und Zusagen gegen Werkzeuge prüfen. Bestätigungen für echte Aktionen bleiben erhalten. Keine zusätzliche serielle Modellrunde für einfache Antworten. Fünf ähnliche Fragen am Stück und verstreut testen. Blindvergleich von Wärme, Direktheit, hilfreicher Initiative und störenden Rückfragen.
8. **Proaktivität und Pilot.** Vorhandene Briefings und Erinnerungen nutzen. Erst auf Wunsch Vorschläge machen, Ruhezeiten, Wiederholschutz und Abschalten testen. Kein automatischer Versand an Dritte. Zunächst auf eine freigegebene Verbindung begrenzen. Auswertung je Gruppe ohne private Texte, bei Fehlern Lernen und Abruf getrennt deaktivieren. Danach kontrollierter WhatsApp-Vergleich mit gleicher Reihenfolge und separater Freigabe für echte Schreibtests.

## Messung und Freigabe

Je PR Lint, Typprüfung, Tests, Build, drei lokale Durchläufe und Modellvergleich mit der unveränderten Familienreferenz über ORDILO_FAMILY_MODEL_BASE. Fehler je Fall untersuchen, Gewinne dürfen keine Verluste ausgleichen. Neue Testreihe separat ausweisen. Keine falsche Person, keine unzulässige Übernahme und keine nach Löschung wiederhergestellte Erinnerung zulassen. Fehlgeschlagene Modellaufrufe zählen als Fehler, nie als korrektes Schweigen.

Vor Pilotstart müssen auch Abruf nach Neustart, konkurrierende Korrekturen, Rechtewechsel und Widerruf grün sein. Für den Live-Vergleich separat Median, P95, Anteil unter fünf Sekunden, Ausfälle, Wortwiederholungen, sinngleiche Rückfragen und sachliche Fehler erfassen. Lokale Modellzeiten sind keine WhatsApp-Zustellzeiten. Keine Namen, Chattexte oder Rohantworten in Berichten.

## Reproduzierbare Lernmessung

Mit einem lokalen Testschlüssel in OPENAI_API_KEY startet `npm run eval:memory:model` die isolierte Erkennung. Die 36 Fälle laufen mit zwei verschiedenen Paaren aus Person und Schule. Der Modellaufruf erhält nur die synthetische Nachricht und die Information, ob eine passende Rückfrage offen ist. Die Zuordnung zu einer Mitglieds-ID passiert danach lokal. Jede Abweichung lässt den Test fehlschlagen. Ausgaben unter `test-results/ordilo/incidental.json` enthalten Fall-IDs, Ergebnis und Dauer. Der Test misst Vorschläge, keine Speicherung oder spätere Erinnerung.

## Lernpilot für Schulangaben

Erst Migration 0124 und Worker gemeinsam ausrollen. Ohne ORDILO_AGENT_LEARNING_BINDING bleibt die Verarbeitung aus. Dieselbe Verbindung muss für den Dialog und Familienprofile freigeschaltet sein. Auch dann lernt Ordilo erst nach „Schulwissen erlauben für <Name>“. „Automatisches Lernen“ zeigt Freigaben, Herkunft und Stand. „Schulwissen löschen für <Name>“ oder „Lernen aus“ löscht die entsprechenden Freigaben und Schulangaben. Manuell gespeicherte Notizen bleiben erhalten und haben beim Lesen Vorrang.

Der Pilot nutzt nur den eigenen Chat. Er gilt für die eigene Person oder direkt zugeordnete Kinder ohne eigenes Konto. Schulangaben gelten höchstens ein Jahr. Danach werden sie beim Lesen ignoriert. Der verschlüsselte Speicher wird beim Ablauf nicht automatisch physisch bereinigt. Für einen breiteren Rollout muss die Bereinigung geregelt sein.

Nur der aktuelle direkte Text oder ein durch die passende Antworttaste bestätigtes Transkript kommt infrage. Die Bestätigung prüft die Abschrift, sie ist keine Zusage, dass eine Angabe gelernt wurde. Ein kurzer Textnachtrag braucht eine passende offene Frage aus den letzten zehn Minuten. Die Verarbeitung nach dem Versand kostet einen zusätzlichen Modellaufruf je geprüftem Kandidaten. Bei einer sofortigen Rückfrage kann der neue Stand noch fehlen.

Die Warteschlange enthält verschlüsselte Eingaben für höchstens zehn Minuten plus Bereinigungsintervall. Nach drei Versuchen endet die Verarbeitung. Bei Fehlern zuerst die Zähler für whatsapp.learning, whatsapp.learning_stage_failed und whatsapp.learning_failed prüfen. Keine Nachrichten oder Identifikatoren protokollieren. Zum Pausieren die Lernvariable entfernen. Das stoppt neue Verarbeitung, löscht aber keine bestehenden Angaben und sperrt deren Abruf nicht. Zum Sperren des Profilabrufs auch ORDILO_AGENT_FAMILY_READ_BINDING entfernen.

## Beziehungen, Gültigkeit und Abruf

Die Freigabe für Schulen gilt für ein Profil mit stabiler ID und der damaligen Zuordnung zum eigenen Konto oder zu einem direkt verknüpften Kind. Ältere Freigaben ohne diese Zuordnung müssen erneuert werden. Rollen aus Notizen dürfen den Zugriff auf gelernte Angaben nicht erweitern. Ein ausdrücklicher Schulwechsel ersetzt die alte Angabe. Bei Widerspruch ohne erkennbare Korrektur verwirft der Pilot beide Schulnamen. Eine kurze Antwort auf die anschließende Klärungsfrage kann die Lücke wieder schließen.

Weitere Angaben lassen sich ausdrücklich in diesem Chat hinterlegen. „Merk dir Vorliebe für <Name>: <Angabe>“ legt einen Eintrag an. „Was hast du dir gemerkt?“ zeigt ihn an. „Vergiss Vorliebe für <Name>: <Angabe>“ entfernt ihn wieder. „Lernen aus“ betrifft nur automatisch Gelerntes. „Vergiss alles“ entfernt auch manuelle Einträge. Für Vorliebe gelten 180 Tage, für Routine 90, für Rolle 365 und für Ereignis 7. Diese Fristen gelten ab Eingabe für den Abruf. Abgelaufene Einträge werden beim nächsten Eintragen einer persönlichen Angabe bereinigt. Eine persönliche Rolle erzeugt keine Verwandtschaft im Familienprofil.

Nur der lokale Leser bekommt die gespeicherten Werte. Das Modell bestimmt das gewünschte Feld und den Bezug der aktuellen Frage. Für „Woher weißt du das?“ prüft der Leser Person, aktuellen Familienstand, Speicherrevision und Gültigkeit erneut. Bei einer automatisch gelernten Schule nennt er Datum und Nachrichtenart. Bei einer expliziten persönlichen Angabe nennt er das Datum der Eingabe. Das funktioniert im aktuellen Gespräch für diese beiden Speicherwege. Es gibt keinen familienübergreifenden Suchindex.

Die acht mehrsprachigen Modellfragen in recall-model.test.ts laufen separat mit ORDILO_RECALL_MODEL=1. Sie prüfen die Werkzeugwahl zusätzlich zu den unveränderten 100 Familienfragen und 72 Erkennungsfällen.

## Erste Einladung

Migration 0125 speichert pro Verbindung nur, ob die Einladung versandt wurde. Die erste geeignete kurze Textantwort im Lernpilot bietet freiwilliges Lernen für die Schule einer einzelnen Person an. Offene Entscheidungen haben Vorrang. „Nein, danke“ lässt den Chat nutzbar. Über „Gedächtnis einrichten“ kann man später weitere Personen auswählen. Ohne passende Freigabe wird kein Schulwissen automatisch übernommen. Bei nicht erreichbarem Speicher bleibt die ursprüngliche Antwort erhalten.

## Freiwilliger Tagescheck

Migration 0126 ergänzt die Erinnerungswarteschlange und merkt pro Verbindung den bestätigten Berliner Kalendertag. Ältere Tage werden bei der nächsten Bestätigung entfernt. Bei gelöschter Verbindung verschwinden die Einträge. Nur für die bereits freigegebene Pilotverbindung ORDILO_AGENT_PROACTIVE_BINDING setzen. Entfernen stoppt die Zustellung, löscht aber keine Aufträge. Vor erneutem Einschalten offene Checks über „Tagescheck aus“ löschen oder deren Ablauf abwarten.

„Tagescheck morgen um 9 Uhr“ bietet einen einmaligen Check innerhalb von 23 Stunden an. Nur die passende Bestätigungstaste aktiviert ihn. Ein bestätigter Check pro Tag, auch nach Stopp. Zeitfenster 08:01 bis 20 Uhr in Berlin. Wie bei Erinnerungen kann der Versand bis zu 30 Sekunden vorher starten. Die Nachricht enthält nur die früheste spätere Uhrzeit mit mehreren Einträgen. Der Check betrachtet bis zu 300 offene Tagesaufgaben und passende Routinen aus Notizen mit eindeutiger Uhrzeit. Kalendereinträge, Dokumente und Drittanbieter bleiben außen vor. Gleichzeitige Einträge können verschiedene Personen betreffen. Ordilo ändert nichts.

„Tagescheck aus“ stoppt alle noch offenen Checks einschließlich vorbereiteter Vorschläge. Der letzte Versandcheck erfolgt vor dem Aufruf bei Meta. Bereits übergebene Nachrichten lassen sich nicht zurückholen. whatsapp.watch zählt Auswertungen als conflict oder quiet, keine Zustellbestätigungen. Für den Pilot nur zusammengefasste Ergebnisse prüfen. Live-Test und Freischaltung stehen aus.

## Alltag im privaten Lernpilot

Die bestehende Schulfreigabe bleibt auf Schulen begrenzt. Wer „Automatisches Lernen“ schreibt, sieht die weiteren Möglichkeiten. Für jede Person und Kategorie gibt es eine eigene Entscheidung, etwa „Hobbys erlauben für <Name>“ und „Hobbys löschen für <Name>“. Vorlieben und Hobbys gelten 180 Tage, Routinen und Freundschaften 90 Tage. Die Löschung betrifft nur automatisch gelernte Angaben. „Lernen aus“ löscht alle automatischen Angaben und Freigaben. Manuell hinterlegte Angaben haben Vorrang. Alte Daten werden durch Ablauf vom Abruf ausgeschlossen, die physische Löschung folgt beim nächsten Eintrag.

Nach Versand wird höchstens eine belegte Aussage aus der direkten Nachricht übernommen. Bei aktiver Schulfreigabe kann dafür ein zweiter Modellaufruf nötig sein. Weiterleitungen, nicht bestätigte Abschriften, unklare Personen und sensible Angaben sollen ausgeschlossen bleiben. Für Freunde ist nur ein einzelner Vorname erlaubt. Es entsteht keine Beziehung mit Zugriffsrechten. Keine Aktivierung weiterer Verbindungen.

## Gesprächsführung über Themen hinweg

Ordilo soll beim aktuellen Anliegen einsteigen, auf Nachträge eingehen und bei Wiederholung den nächsten sinnvollen Schritt anbieten. Im privaten Chat steuern „Antwortstil direkt“, „Antwortstil locker“ und „Antwortstil Standard“ den Ton für Modellantworten, Begrüßungen, Aufgabenbestätigungen und Tagespläne. Kürze und Emojis bleiben getrennt einstellbar. „Vergiss alles“ setzt die Einstellungen zurück. Bei aufeinanderfolgenden kurzen sozialen Nachrichten merkt sich Ordilo im vorhandenen verschlüsselten Gesprächskontext nur die Art und eine begrenzte Anzahl. Es gibt keinen zusätzlichen Modellaufruf. Belege, Fristen und Bestätigungsregeln bleiben unverändert.

## Situative Hinweise

Im bestehenden Einzelpilot für Tageschecks kann der Nutzer zusätzlich „Mitdenken an“ direkt schreiben. Ein Tagescheck allein aktiviert diese Funktion nicht. Bei einer neuen Aufgabe mit Datum und einer eindeutig lesbaren künftigen Uhrzeit prüft Ordilo vor dem Versand des Vorschlags, ob bereits etwas ansteht. Berücksichtigt werden bis zu 300 offene Tagesaufgaben, passende Routinen aus dem privaten Speicher und zeitlich begrenzte Termine im separat freigegebenen Familienkalender. Einträge mit mehreren Uhrzeiten bleiben außen vor. Gleichzeitigkeit sagt nichts über die Verfügbarkeit einer bestimmten Person aus.

Höchstens ein Hinweis im Vorschlag nennt die Uhrzeit und die Art des Eintrags. Keine zusätzlichen Nachrichten, Kalenderänderungen oder neuen Modellaufrufe. Die normale Bestätigung bleibt nötig. Nach 850 Millisekunden entfällt der optionale Hinweis. „Mitdenken aus“ schaltet ihn unabhängig von Erinnerungen und Tageschecks wieder ab. „Vergiss alles“ entfernt auch diese Einstellung. Keine produktive Aktivierung durch den PR.
