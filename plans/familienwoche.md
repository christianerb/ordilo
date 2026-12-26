# Familienwoche · Umsetzung und Abnahme

Basis ist der geprüfte WhatsApp-Integrationsstand. Änderungen laufen in kleinen aufeinander aufbauenden Branches. Jeder Schritt braucht reale Bedienwege und Gegenproben. Eine erfolgreich gebaute Oberfläche allein gilt nicht als Abnahme.

| Schritt | Nutzen | Nachweis |
| --- | --- | --- |
| 1 · Daten und Rechte | Geteilter verschlüsselter Stand pro Familie, eindeutige Änderungs-ID, Schutz gegen konkurrierende Änderungen. | Verspätete Updates, Aus- und Wiedereintritt, fremde Familie, Widerruf, doppelte Zustellung, alte Liste. |
| 2 · Essen und Bedarf | Mahlzeiten nach Kalender, Portionen, Vorlieben, Ausschlüssen, Resten, Budget und Vorräten planen. | Gleiche Zutaten summieren, Einheiten umrechnen, gekaufte und manuelle Mengen erhalten. Wechsel, Ausfall und zusätzliche Gäste prüfen. |
| 3 · Familienwoche | Termin, Vorbereitung, Bring- und Abholperson, Fahrzeit und Überschneidungen gemeinsam mit dem Essen sehen und ändern. | Wiederholungen, Ferien, mehrere Kinder, abweichende Zuständigkeiten und gelöschte Termine. |
| 4 · Einkauf | App und Web teilen eine Liste, sortiert nach Warengruppe, mit Mengen, Herkunft, Alternativen und Preis. | Zwei Sitzungen, Offline-Abhaken, Wiederanlauf, Konflikt, Wechsel der Familie. |
| 5 · WhatsApp | Eigene Nachrichten, Sprache, kurze Korrekturen und Briefings bedienen denselben Stand. | Keine Wirkung durch Weiterleitungen, fremde Chat-Kontexte oder Daten aus Belegen. Berechtigung vor Versand erneut prüfen. |
| 6 · Kochbuch | Rezepte aus Text, öffentlich zugänglichen Quellen und gescannten Unterlagen. Portionen, Varianten, Feedback, gesprochene Anleitung. | Quellen, unsichere Mengen und nicht identifizierte Allergene sichtbar lassen. Keine stillen Allergiefreigaben. |
| 7 · Belege und Vorräte | Bonzeilen, Haltbarkeit, Bestandskorrektur, Resteverwertung, typische Nachkaufzeiten, Monatskosten und Preisvergleich. | Korrekturen, doppelte Bons, unterschiedliche Packungsgrößen und fehlende Preise. Berechnung von Schätzung und tatsächlicher Ausgabe trennen. |
| 8 · Alltag | Schulplan, Pausenbrot, Einladungen und vorbereitende Einkäufe, regelbasierte Hinweise, freie Zeitfenster und Urlaubsplanung. | Ganze Familienwoche mit Terminänderung, geteiltem Einkauf und Erstattung durchspielen. |
| 9 · Freigabe | Gesamtprüfungen Web, mobile App, Datenbank und signierte Nachrichten. | Anbieter- und Gerätetests getrennt ausweisen. Keine echten Käufe, Kontakte oder Produktionsmigrationen im Entwicklungsablauf. |

## Fachliche Leitplanken

- Termine und Dokumente bleiben in ihren Ursprungsbereichen. Ein neuer Essensplan darf weder einen Kalendereintrag noch eine manuelle Besorgung löschen.
- Feste Ausschlüsse haben Vorrang. Unklare Zutaten, Produktetiketten und mögliche Spuren bleiben prüfpflichtig. Kein Gericht als medizinisch sicher einstufen.
- Direkte eigene Eingaben wirken ohne zusätzliche Bestätigung. Beim Import unsicherer Daten bleibt die Quelle sichtbar. Der Bewilligungsweg für externe Aktionen bleibt erhalten.
- Alle Tage beziehen sich auf Europe/Berlin. Daten eines privaten Fremdkalenders dürfen nie ungefragt in die Familienansicht fließen.
- Preise, Fahrzeiten, Vorräte und Verbrauch sind nur so zuverlässig wie die Quellen. Fehlende Daten nicht erfinden.

## Abnahme mit zwei Familienmitgliedern und einem Gast

Die folgenden Schritte sind wiederholbare Prüffälle. Für die automatisierten Tests dienen Testfamilien und eine simulierte WhatsApp-Zustellung. Für die manuelle Geräteprüfung zwei verknüpfte erwachsene Konten derselben Testfamilie und einen Browser ohne Sitzung verwenden.

| Eingabe oder Situation | Erwartetes Ergebnis | Automatische Gegenprobe |
| --- | --- | --- |
| Anna schreibt „Wir sind nächste Woche zu viert, Dienstag Training, Donnerstag bei Oma, vegetarisch, 80 Euro“. | Vorgaben gelten für die gewählte Woche. „Rückgängig“ stellt den vorigen Stand nur ohne zwischenzeitliche Änderung wieder her. | conversation.test.ts, plan.test.ts |
| „Stundenplan Mia dienstags 8:00–13:15, Mathe und Sport, mit Turnbeutel und Wasser“, dann „Pausenbrot nächste Woche“. | Die Brotdose richtet sich nach dem Unterricht. Eingetragene Ferien für Mia ändern weder andere Kinder noch den gemeinsamen Kalender. | school.test.ts |
| „Ich hole Mia am Dienstag vom Training ab“. | Die Zuordnung setzt einen eindeutigen Termin und ein zugeordnetes Profil voraus. Bei fehlender Berechtigung keine Zuordnung erraten. | conversation.test.ts, plan.test.ts |
| „Was können wir heute ohne Einkauf kochen?“ oder „Was können wir heute ohne Milch in 20 Minuten kochen?“ | Mengen, bereits verplanter Vorrat und Ausschlüsse zählen. Ungeprüfte Rezeptvarianten bleiben aus der automatischen Planung heraus. | alternatives.test.ts |
| Anna schreibt „Familieneinkauf: Milch, Brot, Birnen“, dann „Ich übernehme Milch und Brot“. Ben fragt „Wer kauft was?“. | Beide sehen den gemeinsamen Stand. Private Rückfragen und Briefing-Einstellungen erscheinen nicht im Verlauf. Ben kann die Reservierung weder überschreiben noch streichen. | household.test.ts, family-planner.test.ts |
| Ben schreibt „Einkaufsliste teilen“. Ein Gast hakt Birnen ab. Danach schreibt Anna „Einkaufslink sperren“. | Der Gast sieht nur freie Positionen, keine Namen, Preise oder Belege. Ein zweiter Versuch verbucht keinen weiteren Einkauf. Auch ein geöffnetes Fenster verliert den Zugriff beim nächsten Abruf. | links.test.ts, shopping-link.spec.ts, WhatsApp local.test.ts |
| Ben hakt im Funkloch ab. Anna ändert die Menge online. | Beim Wiederverbinden keine stille Übernahme veralteter Mengen. Alte WhatsApp-Nummern und Tasten gelten nach Berliner Mitternacht nicht mehr für den Einkauf. | client.test.ts, api/week/route.test.ts, family-planner.test.ts |
| Bon als Antwort mit „Kassenbon“ zuordnen, unklare Zeile berichtigen. „Einkäufe“, anschließend „Einkauf 1 Erstattung 2,50 €“. | Beträge gegen die Summe prüfen, keine stille Doppelzählung desselben Fotos. Die Erstattung korrigiert die Kosten und löst keine Zahlung aus. | draft.test.ts, costs.test.ts |
| Zugriff entziehen und mit altem Link, Antwortknopf und Offline-Aktion erneut versuchen. | Keine neue Buchung. Eine erneute Berechtigung reaktiviert keinen widerrufenen Gastlink. | supabase/tests/whatsapp_week.sql, WhatsApp local.test.ts, client.test.ts |

## Grenzen und Voraussetzungen für die Freigabe

- Der Einzelchat ist persönlich. Eindeutige Wochenbefehle wirken auf die Familie. Eigene Nachrichten mit „nur für mich“ oder „nicht teilen“ lösen keine Wochenänderung aus. Ein Gastlink ist ein weitergebbarer Schlüssel für höchstens zwölf Stunden. Jeder mit dem Link kann freie Artikel lesen und abhaken. Ein Widerruf kann bereits gesehene Inhalte oder Bildschirmfotos nicht zurückholen.
- App und Web beziehen denselben Stand über die Wochen-API. Offline lassen sich bereits geladene Positionen abhaken. Auf dem Gerät bleiben für die Wiederholung gebundene Aktionstickets. Nach einem Neustart ohne Netz wird kein vollständiger Plan aus einem lokalen Archiv aufgebaut.
- Die [Dokumentensuche](../docs/whatsapp-familiengedaechtnis.md) hat keine 24-Stunden-Grenze. Sie benötigt weiterhin zugängliche, erfolgreich verarbeitete Quellen. Das WhatsApp-Versandfenster betrifft die Zustellung. „Essensbriefing an“ ist je Person freiwillig und setzt eine funktionierende Briefing-Zustellung voraus.
- Keine automatische medizinische Bewertung, keine Live-Preise und keine automatische Übernahme privater Kalender. Ferien, Wegezeiten und Abweichungen müssen bekannt sein. Die Wochenplanung ergänzt den Familienkalender. Die Änderung von Originalterminen läuft über dessen eigene Berechtigungen.
- Vor einer Freigabe die gesamte Kette einschließlich Migrationen 0145 bis 0147 und der Datenschutzänderungen gemeinsam prüfen. Die SQL-Tests laufen nur in isolierten Datenbanken. Der Produktionsbetrieb benötigt außerdem den konfigurierten Schlüssel, die passenden Pilotfreigaben und für Webseiten einen zugelassenen Host mit Browser-Sandbox.
- Gesondert an echten Testgeräten und mit genehmigten Testkonten prüfen. Dazu gehören Meta-Zustellung, Sprachnachricht und Vorlesen, Foto und PDF mit realer OCR, Rezeptimport über einen zugelassenen Host, Push und Briefing außerhalb des Zustellfensters, Linköffnung im WhatsApp-Browser, Hintergrundwechsel und Offline-Wiederanlauf auf iOS und Android. Diese Prüfung ist durch CI, Chromium, Jest und simulierte Anbieter nicht abgedeckt.
