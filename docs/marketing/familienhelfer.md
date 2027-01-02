# Sichtbarkeit für Familienorganisation und Mental Load

## Ausgangspunkt

Die [Keyword-Planner-Erhebung](keyword-planner-2026-10-21.csv) nennt für Deutschland im Zeitraum Oktober 2025 bis September 2026 monatlich 10.000 bis 100.000 Suchanfragen zu „Mental Load“. Für „Wochenplan Familie“, „Familienkalender“, „Haushaltsplan Familie“ und „Putzplan Vorlage“ sind es jeweils 1.000 bis 10.000. Die Bereiche überschneiden sich. Die Spannen sind keine Traffic-Prognose.

| Einstiegsseite unter /ratgeber/ | Was die Familie dort erledigt | Passende Vertiefung |
| --- | --- | --- |
| mental-load-familie | Sichtbar machen, wer mitdenkt | Gespräch, Alleinerziehende, Familienrat |
| wochenplan-familie | Fahrten und Vertretung für sieben Tage festhalten | Wechselmodell, Einschulung |
| haushaltsplan-familie | Verantwortung bei Schichtwechsel verteilen | Einkaufsliste, Aufgaben für Kinder |
| putzplan-vorlage | Putzdienste verteilen und rotieren | Haushaltsplan |
| familienkalender-organisieren | Schließtage mit Wegen und Zusagen planen | Fünf Tage prüfen, Rückruf vormerken, Apps vergleichen |

## Vor und nach Veröffentlichung

1. Vor dem Deployment den Stand der letzten 28 vollständigen Tage in der Search Console exportieren. Suchtyp Web, Land Deutschland, Seitenpfad enthält `/ratgeber/`. Markenbegriffe mit dem Ausschlussfilter `(?i)ordilo|odilo` auf Suchanfragen ausklammern. Zusätzlich einen Export ohne Suchanfragenfilter für den Seitenvergleich sichern. Google lässt seltene Anfragen in gefilterten Daten aus.
2. Nach dem Deployment Sitemap und Stichproben der fünf Einstiegsseiten prüfen. In der URL-Prüfung auf Abrufbarkeit, gerenderten Text und gewählte kanonische URL achten. Sprungmarken wie `#helfer` bleiben Teil des Artikels. Weiterleitungen auf alte URLs getrennt von blockierten Zielseiten prüfen.
3. Nach 28, 56 und 84 Tagen vollständige Zeiträume vergleichen. Klicks ohne Markenbegriff, Impressionen, Klickrate und Position pro Suchanfrage und Zielseite dokumentieren. Neue Seiten zunächst in absoluten Zahlen ausweisen. Bei einem Ausgangswert von null ist kein Wachstumsfaktor definiert. Saisonale Effekte etwa zur Einschulung oder zum Jahreswechsel gesondert markieren.
4. Über die bestehende Zuordnung beim Web-Signup prüfen, welche Einstiegsseiten Registrierungen bringen. Die Angaben sind unvollständig, etwa bei einem Gerätewechsel. Die Auswertung erfasst keine WhatsApp-Aktivierungen. Es werden keine Eingaben der Helfer dafür benötigt.
5. Für KI-Antworten monatlich dieselben Fragen in frischen Sitzungen ohne private Daten prüfen. Beispiele sind „Wie teilen wir Mental Load als Familie?“ und „Wie organisieren wir die Übergabe im Wechselmodell?“. Datum, Dienst, genannte Quellen-URL und sachliche Richtigkeit festhalten. Eine einzelne Nennung lässt keinen Rückschluss auf die Reichweite zu.

### Web-Registrierungen je Einstiegsseite

Nur mit bestehendem, berechtigtem Analysezugriff ausführen. Die Abfrage zählt bestätigte Webkonten mit zugeordnetem Ratgeber-Einstieg über alle Kanäle. Für den Kanalvergleich gilt die vorhandene Klassifikation in `src/lib/analytics/attribution.ts`.

```sql
select a.attribution->>'landing' as landing, count(*) as confirmed_signups
from public.signup_attributions a
join auth.users u on u.id = a.user_id
where u.created_at >= current_date - interval '28 days'
  and u.created_at < current_date
  and u.email_confirmed_at is not null
  and a.attribution->>'landing' like '/ratgeber/%'
  and a.attribution->>'via' is null
group by 1
order by 2 desc;
```

## Nächste Redaktionstermine

- Nach vier Wochen häufige Suchanfragen auf Positionen 4 bis 20 nach tatsächlichen Impressionen sortieren. Fehlende Antworten am passenden Beispiel ergänzen. Wechseln zwei Seiten bei derselben Frage, die Zuständigkeit der Seiten prüfen.
- Nach acht Wochen bei gut besuchten Artikeln mit wenigen Registrierungen den Übergang zum Produkt prüfen. Erst ein konkretes Beispiel testen und Änderungen datieren.
- Vor dem Jahreswechsel auf 2028 den Artikel `unterlagen-aussortieren` samt Beispielen und Rechtsquellen neu prüfen. Die URL bleibt gleich.
- Vor einer externen Ansprache an Familienzentren oder Elternvertretungen die gedruckte Vorlage testen. Keine Familienangaben aus Beispielen oder Testläufen weitergeben.

## Downloads und Veröffentlichungsentwürfe

Die Vorlagen stehen in `public/ratgeber/vorlagen/`. Der Pfad unter `/ratgeber` bleibt ohne Sitzung erreichbar. Die Liste in `src/content/printables.ts` verbindet die Downloads mit Artikel, Ratgeberübersicht und `llms.txt`. Ein neuer Eintrag braucht eine passende Ratgeber-URL. Die Links in den PDFs führen auf die Produktionsdomain und funktionieren nach Veröffentlichung der jeweiligen Artikel.

| Thema | PDF | Instagram-Entwurf |
| --- | --- | --- |
| Unsichtbare Arbeit | [Arbeitsheft für sieben Tage](../../public/ratgeber/vorlagen/mental-load-arbeitsheft.pdf) | [Wer hat in den Ranzen geschaut?](familienhelfer-social/10-mental-load/) |
| Gemeinsame Termine | [Kühlschrankplan](../../public/ratgeber/vorlagen/familienwochenplan.pdf) | [Mittwoch am Sportplatz](familienhelfer-social/11-wochenplan/) |
| Wechselmodell | [Übergabe zwischen Haushalten](../../public/ratgeber/vorlagen/uebergabe-zwei-haushalte.pdf) | [Wo ist das Lesebuch?](familienhelfer-social/12-wechselmodell/) |
| Erste Schulwoche | [Rücklaufzettel mit Beispiel](../../public/ratgeber/vorlagen/schulstart.pdf) | [Wer übernimmt um 11:30 Uhr?](familienhelfer-social/15-schulstart/) |
| Kita-Abholung durch Großeltern | [Abholplan für Oma und Opa](../../public/ratgeber/vorlagen/grosseltern.pdf) | [Oma muss um 17 Uhr los](familienhelfer-social/16-grosseltern/) |
| Schließtage im Frühdienst | [Fünf Tage mit Betreuung und Rückfragen](../../public/ratgeber/vorlagen/schliesstage.pdf) | [„Mittwoch kann ich.“](familienhelfer-social/18-schliesstage/) |
| Familienrat mit Kindern | [Unser Familienrat in 15 Minuten](../../public/ratgeber/vorlagen/familienrat.pdf) | [Der Turnbeutel hängt da.](familienhelfer-social/19-familienrat/) |

Zum erneuten Erzeugen aus dem Projektverzeichnis mit installiertem Playwright Chromium oder gesetztem `PW_CHROMIUM_PATH` dienen diese Befehle.

```sh
node scripts/render-family-pdfs.mjs
node scripts/render-family-social.mjs
```

Prüft die Druckansicht jeder Seite, die Anzahl der Seiten und die Linkziele. Prüft die [Vorschau der ersten 15 Motive](familienhelfer-social/uebersicht.png) vor dem Teilen. Jeder Ordner enthält die Bilder in der vorgesehenen Reihenfolge, die Bildbeschreibungen und einen Textentwurf. Die Entwürfe sind für die Zeit nach dem Deployment gedacht.

### Familienrat mit Kindern

[Unser Familienrat in 15 Minuten](../../public/ratgeber/vorlagen/familienrat.pdf) gehört zu `familienrat-ablauf`. Seite 1 reicht für den eigenen Versuch. Das Kind kann seine Idee auf Papier malen oder am Bildschirm in einem Satz festhalten. Auf Seite 2 braucht Liv Hilfe beim Knoten, hat aber selbst an den Turnbeutel gedacht. Das Beispiel ist erfunden.

`python3 -B scripts/render-council-workbook.py` erzeugt das A4-Heft und die WebP-Vorschau mit den Werkzeugen für den Schichtplan. Zum Prüfen in einer Kopie nur am Dienstag „Entfällt“ ankreuzen. Die übrigen Tage müssen nach dem Speichern und erneuten Öffnen frei bleiben. Auch die 26 Textfelder, den Ausdruck und die Links zu `#turnbeutel` und `#rueckblick` prüfen. Vor der Veröffentlichung funktionieren die neuen Sprungmarken nur im Entwurf. Gebt nur das leere Formular mit der Beispielseite weiter.

Der [Familienrat-Rückblick](https://ordilo.de/ratgeber/familienrat-ablauf#helfer) trennt den ersten Anstoß, stilles Nachprüfen und erbetene Hilfe. In „Unser Fall“ bleibt die Auswahl beim Wechsel zu Dienstag oder Donnerstag erhalten. „Kein Anlass“ verwirft die beiden Folgeantworten. Die Beispiele zeigen zwei mögliche Absprachen und lassen sich einzeln ausdrucken. Zurücksetzen oder Neuladen löscht die Auswahl. Eine einmalige Erinnerung richtet ihr bei Bedarf separat im verbundenen Ordilo-Chat ein.

Prüft mit `npm run test -- src/content/__tests__/family-council.test.tsx` und nach dem Build mit `npm run test:e2e -- e2e/family-council.spec.ts`. Wählt im eigenen Fall „Von selbst“, „Nein“ und „Ja“. Vergleicht den Ausdruck mit Donnerstag. Dort gehört die Bitte um Hilfe beim Knoten zu Livs Beispiel. Wechselt zurück und prüft, ob die drei eigenen Antworten noch ausgewählt sind.

`node scripts/render-council-social.mjs` erzeugt die [fünf Karten und zwei Storys](familienhelfer-social/19-familienrat/). Die Umfrage greift Livs Bitte beim Knoten auf. Vor einer Freigabe den Link aus `story.txt` auf dem Handy öffnen. Er muss bei „Unser Fall“ landen. „Donnerstag“ zeigt Livs Beispiel. Den Link erst verwenden, wenn auch das PDF auf ordilo.de abrufbar ist.

### Schließtage von Kita und Hort

[„Mittwoch kann ich.“](familienhelfer-social/18-schliesstage/) enthält fünf Karten (1080 × 1350) und zwei Storys (1080 × 1920) mit [Caption](familienhelfer-social/18-schliesstage/caption.txt), [Bildbeschreibungen](familienhelfer-social/18-schliesstage/alt-text.txt) und [Sprechertexten und Stickern](familienhelfer-social/18-schliesstage/story.txt). Die Umfrage bezieht sich auf Mittwoch. 30 Minuten Fahrt plus 15 Minuten bis zu Jos Ankunft ergeben 45 Minuten ohne Betreuung.

`node scripts/render-closure-social.mjs` erzeugt die sieben PNGs mit Chromium und der WebP-Vorschau des Arbeitshefts. Entwürfe erst nach Freigabe und Deployment verwenden. Vorher am Handy den Stickerlink aus `story.txt` auf ordilo.de öffnen, „Sams Woche“ wählen und beide Lücken prüfen. Sicherstellen, dass auch das PDF ohne Anmeldung lädt. In den Storys bleibt Platz für Sticker zwischen 1420 und 1610 Pixeln.

Das [Arbeitsheft für fünf Schließtage](../../public/ratgeber/vorlagen/schliesstage.pdf) ergänzt `familienkalender-organisieren`. Seite 1 lässt sich einzeln ausdrucken. Seite 2 zeigt die erste und die letzte Stunde des Betreuungsbedarfs an zwei verschiedenen Tagen der erfundenen Augustwoche.

`python3 -B scripts/render-closure-workbook.py` erzeugt PDF und WebP mit den Werkzeugen für den Schichtplan. Prüft in einer Kopie die 30 Textfelder und fünf Kästchen. Hakt testweise nur Freitag ab, nachdem Opa bis 14:45 Uhr zugesagt hat. Mittwoch bleibt von 6:30 bis 7:15 Uhr offen. Prüft nach erneutem Öffnen auch die Druckansicht und die Links zu `#vorlage` und `#nachhaken`. Gebt nur den leeren Plan mit Beispielseite weiter.

Im [Schließtage-Planer](https://ordilo.de/ratgeber/familienkalender-organisieren#helfer) bleiben „Meine Woche“ und „Sams Woche“ getrennt. Der Planer rechnet für Montag bis Freitag jeweils mit einem Bedarf und bis zu zwei Betreuungszeiten am selben Tag. Nur ausdrücklich bestätigte Zeiten zählen. Änderungen an einer Betreuungszeit entfernen ihren Haken. Der Ausdruck zeigt die gewählte Woche. Beim Neuladen gehen die Eingaben verloren. Eine WhatsApp-Erinnerung muss separat im verbundenen Chat bestätigt werden.

Prüft mit `npm run test -- src/content/__tests__/closure-check.test.tsx` und nach dem Build mit `npm run test:e2e -- e2e/closure-check.spec.ts`. Im Beispiel zuerst Freitag aufrufen und die zweite Zeit bestätigen. Danach muss nur Mittwoch offen sein. Zu „Meine Woche“ wechseln und prüfen, dass keine Beispielzeiten mitkommen. Beim Zurücksetzen werden beide Wochen auf ihren Anfangsstand zurückgesetzt.

### Elternpost aus Kita und Schule

Die [Social-Entwürfe zum Lesefest](familienhelfer-social/17-elternbriefe/) enthalten fünf Karten (1080 × 1350), zwei Storys (1080 × 1920), Caption, Sprechertexte, Stickerhinweise und sieben Bildbeschreibungen. Die Termine stammen aus dem erfundenen Beispiel. Vor dem Teilen auf ordilo.de mit dem Handy prüfen, ob der Link direkt zum Check führt, „Lesefest“ die Absage zeigt und das Arbeitsheft ohne Anmeldung lädt.

`node scripts/render-letters-social.mjs` erzeugt die sieben PNGs mit Chromium und der WebP-Vorschau des Arbeitshefts. Bei Änderungen auch die Alt-Texte abgleichen und den freien Platz für die Sticker prüfen.

Das [Arbeitsheft für Elternbriefe](../../public/ratgeber/vorlagen/elternbriefe.pdf) ergänzt `kita-schulbriefe-organisieren`. Seite 1 kann allein für drei eigene Briefe verwendet werden. Seite 2 enthält die erfundenen Schreiben aus dem Ratgeber, Seite 3 die Auflösung. Die Rückgabefrist am 22. Januar bezieht sich auf die Erklärung. Der 25. Januar ist ein eigener Termin zum Nachfragen. Die Zahlungsfrist bleibt offen.

`python3 -B scripts/render-letters-workbook.py` erzeugt PDF und WebP aus dem Projektverzeichnis mit den Werkzeugen für den Schichtplan. Prüft in einer Kopie alle 21 Textfelder, drei Kästchen und drei Links. Markiert testweise nur die Absage zum Lesefest als erledigt. Kontrolliert nach erneutem Öffnen und in der Druckvorschau, dass die anderen Kästchen leer bleiben. Gebt nur die leere Vorlage weiter.

Der [Elternbrief-Check](https://ordilo.de/ratgeber/kita-schulbriefe-organisieren#helfer) verwendet ausschließlich vorgegebene Auswahlmöglichkeiten. Die Auswahl bleibt im Arbeitsspeicher. „Mein Brief“ und die drei Beispiele behalten ihre Häkchen getrennt. Ohne Auswahl druckt „Mein Brief“ eine leere Checkliste mit allen sechs Aufgaben. Die WhatsApp-Erinnerung ist ein Beispiel zum manuellen Senden.

Für den Test in „Mein Brief“ zwei Aufgaben auswählen und eine abhaken. Zum Lesefest wechseln und die Absage abhaken. Zurückwechseln und das Druckbild prüfen. „Zurücksetzen“ löscht die Auswahl in allen vier Ansichten. Automatisierte Prüfung mit `npm run test -- src/content/__tests__/school-letters.test.tsx` und `npm run test:e2e -- e2e/school-letters.spec.ts`.

### Schichtplan für Eltern

Das [Arbeitsheft für zwei Schichtwochen](../../public/ratgeber/vorlagen/schichtplan-eltern.pdf) gehört zum Ratgeber `wochenplanung-berufstaetige-eltern`. Seite 1 führt durch die Rechnung mit dem Fahrplan. Die Wochen A und B auf den Seiten 2 und 3 sind unabhängig voneinander ausfüllbar. Seite 4 hilft beim Schichttausch. Die Felder enthalten keine Berechnungen und senden keine Daten.

Für diese Vorlage erzeugt `python3 scripts/render-shift-workbook.py` aus dem Projektverzeichnis das PDF und eine gleichnamige WebP-Vorschau. Dafür werden ReportLab, Pillow, pypdf und Poppler mit `pdftoppm` benötigt. Die anderen PDFs bleiben unverändert.

Öffnet eine Kopie in einem PDF-Programm mit Formularunterstützung. Tragt am Mittwoch in Woche A „Jo 16:10“ und in Woche B „Sam 16:20“ ein. Hakt nur in Woche A den Mittwoch ab. Prüft nach Speichern und erneutem Öffnen die beiden Zeilen, die Druckvorschau und die vier Links. Verteilt nur die leere Datei.

### Schulstart und Abholung

Der [Instagram-Entwurf](familienhelfer-social/15-schulstart/) enthält fünf Karten, zwei Storys, Caption, Sprechertext, Linkziel und sieben Bildbeschreibungen. `node scripts/render-school-social.mjs` erzeugt nur die sieben PNGs mit Chromium und der vorhandenen WebP-Vorschau. Nach Textänderungen auch die Bildbeschreibungen prüfen. Vor einer Freigabe den Link zum Check und den PDF-Download ohne Anmeldung testen.

Der [Rücklaufzettel zum Schulstart](../../public/ratgeber/vorlagen/schulstart.pdf) gehört zur `schulanfang-checkliste`. Seite 1 ist für einen Schultag mit neuen Zeiten gedacht. Seite 2 zeigt den ersten Dienstag aus dem Ratgeber. Das Blatt ersetzt keine Abholerlaubnis. Es speichert die Eingaben nur in der lokal gesicherten Kopie und verschickt nichts.

`python3 -B scripts/render-school-workbook.py` erzeugt die leere Vorlage mit Beispielseite und die WebP-Vorschau aus dem Projektverzeichnis. Schulstart und Schichtplan nutzen die Druckfunktionen in `scripts/workbook_pdf.py` und die oben genannten Werkzeuge.

Tragt für einen Test nur 11:30 Uhr als Schulschluss und 12:15 Uhr als Mittagessen ein. Nach dem Speichern und Öffnen müssen Übernahme und Abholung leer bleiben. Ergänzt dann in einer Kopie die Zeiten, Personen und Treffpunkte von Seite 2 und hakt die Abholerlaubnis ab. Prüft die 19 Textfelder, das Kästchen und beide Links in der Druckvorschau und im PDF. Gebt nur die leere Vorlage weiter.

Der [Betreuungscheck](https://ordilo.de/ratgeber/schulanfang-checkliste#helfer) hält Montag bis Freitag getrennt im Arbeitsspeicher der Seite. Im Ausdruck bleibt der Beispiel-Dienstag leer, bis ihn jemand bearbeitet. Eine Essenszeit bestätigt keine Aufsicht. Bei direkter Abholung entfallen die Fragen zur Nachmittagsbetreuung. Die Rückfrage lässt sich von Hand kopieren. Der Link zur Ordilo-Vorlage „Einschulung“ führt zur Anleitung im Artikel und übergibt keine Eingaben.

Prüfen mit `npm run test -- src/content/__tests__/school-check.test.tsx` und `npm run test:e2e -- e2e/school-check.spec.ts`. Beim Probedruck zusätzlich kontrollieren, dass alle fünf Tage mit Platz für handschriftliche Notizen auf ein A4-Blatt passen.

### Abholung durch die Großeltern

Der [Instagram-Entwurf](familienhelfer-social/16-grosseltern/) zeigt zwei mögliche Zusagen für denselben Dienstag. Die kurze Zusage deckt fünf Minuten ab. Die längere lässt Zeit für die Übergabe und den Heimweg. `node scripts/render-grandparents-social.mjs` erzeugt fünf Karten und zwei Storys mit Chromium, den vorhandenen Illustrationen und der WebP-Vorschau. Bei Textänderungen die Bildbeschreibungen aktualisieren. Vor einer Veröffentlichung prüfen, ob die Suche „Zeitcheck“ auf der Ratgeberübersicht den Notfallordner findet und der Story-Link direkt zum Check führt.

Der [Abholplan für Oma und Opa](../../public/ratgeber/vorlagen/grosseltern.pdf) ergänzt den `notfallordner-familie`. Auf Seite 1 stehen der normale Ablauf und eine Ausnahme mit Anfangs- und Rückkehrdatum. Seite 2 zeigt, warum die Zusage für den 19. Januar 2027 nur für diesen Dienstag gilt. Das Blatt ersetzt keine Abholerlaubnis. Für die Liste der Abholberechtigten gibt es weiterhin die Notfallmappe unter `#helfer`.

`python3 -B scripts/render-grandparents-workbook.py` erzeugt mit denselben Werkzeugen wie beim Schulstart das PDF und die WebP-Vorschau. Nur die leere Vorlage mit der festen Beispielseite verteilen. Die 19 Textfelder und zwei Kästchen senden keine Daten.

Für den Probedruck in einer Kopie die Abholung mit der Kita abhaken und Jo für den 19. Januar von 16:50 bis 17:30 Uhr eintragen. Speichern und neu öffnen. „Zusage erhalten“ muss leer bleiben. Erst nach der Zusage abhaken und „Wie gewohnt ab“ auf den 26. Januar setzen. Prüfen, dass beide Datumsangaben, die Übergabe um 17 Uhr im normalen Ablauf und die Beispielseite unverändert lesbar sind. Beide Links im PDF und die Downloads in der Übersicht und im Artikel prüfen.

Der [Zeitcheck für die Übergabe](https://ordilo.de/ratgeber/notfallordner-familie#zeitcheck) rechnet für einen einzelnen Tag. Er vergleicht Schichtende plus Weg mit dem Ende der Betreuung. Erst die Zusage zählt und nur die zeitliche Überschneidung schließt eine Lücke. Jede Änderung der Zeiten hebt die Bestätigung auf. Der Check verwendet nur den Seitenzustand, fragt keine Namen ab und sendet keine Nachrichten. Das Beispiel zum Nachfragen verweist auf die Anleitung für eine einmalige Ordilo-Erinnerung im verbundenen WhatsApp-Chat.

Prüfen mit `npm run test -- src/content/__tests__/handover-check.test.tsx src/content/__tests__/school-check.test.tsx` und `npm run test:e2e -- e2e/handover-check.spec.ts`. Im Beispiel die Vertretung auf 17:05 bis 17:10 Uhr setzen. Vor der Zusage bleiben 15 Minuten offen, danach zweimal fünf Minuten. Beim Drucken der Notfallmappe dürfen die Eingaben aus dem Zeitcheck nicht erscheinen.

## Themen für die nächsten Pakete

| Frage der Familie | Ergänzung | Vorhandener Einstieg |
| --- | --- | --- |
| Was fällt aus, wenn die Betreuung schließt? | Telefonkette, Entscheidung bis zum Vorabend und Nachricht an die Vertretung | Mental Load als Alleinerziehende |
| Was muss zurück, wenn ein Elternbrief eintrifft? | Drei Musterbriefe zum Üben mit separatem Lösungsblatt und Kalenderbeispiel | Kita- und Schulbriefe |

Vor jedem Paket laufende Pull Requests und vorhandene Texte prüfen. Die Nachfrage nach Möglichkeit mit aktuellen Suchanfragen abgleichen. Eine neue Seite lohnt sich, wenn sie ein eigenständiges Problem löst. Bei Überschneidungen lieber das bestehende Beispiel verbessern. Bei saisonalen Angaben ein Prüfdatum vermerken.
