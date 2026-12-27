# Sichtbarkeit für Familienorganisation und Mental Load

## Ausgangspunkt

Die [Keyword-Planner-Erhebung](keyword-planner-2026-10-21.csv) nennt für Deutschland im Zeitraum Oktober 2025 bis September 2026 monatlich 10.000 bis 100.000 Suchanfragen zu „Mental Load“. Für „Wochenplan Familie“, „Familienkalender“, „Haushaltsplan Familie“ und „Putzplan Vorlage“ sind es jeweils 1.000 bis 10.000. Die Bereiche überschneiden sich. Die Spannen sind keine Traffic-Prognose.

| Einstiegsseite unter /ratgeber/ | Was die Familie dort erledigt | Passende Vertiefung |
| --- | --- | --- |
| mental-load-familie | Sichtbar machen, wer mitdenkt | Gespräch, Alleinerziehende, Familienrat |
| wochenplan-familie | Fahrten und Vertretung für sieben Tage festhalten | Wechselmodell, Einschulung |
| haushaltsplan-familie | Verantwortung bei Schichtwechsel verteilen | Einkaufsliste, Aufgaben für Kinder |
| putzplan-vorlage | Putzdienste verteilen und rotieren | Haushaltsplan |
| familienkalender-organisieren | Einträge und Änderungen abstimmen | Apps vergleichen |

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
| Schichtarbeit und Kita | [Zwei Schichtwochen](../../public/ratgeber/vorlagen/schichtplan-eltern.pdf) | [15:30 Uhr? Zu spät.](familienhelfer-social/13-schichtplan/) |

Zum erneuten Erzeugen aus dem Projektverzeichnis mit installiertem Playwright Chromium oder gesetztem `PW_CHROMIUM_PATH` dienen diese Befehle.

```sh
node scripts/render-family-pdfs.mjs
node scripts/render-family-social.mjs
```

Prüft die Druckansicht jeder Seite, die Anzahl der Seiten und die Linkziele. Prüft die [Vorschau der 20 Karussellkarten](familienhelfer-social/uebersicht.png) vor dem Teilen. Jeder Ordner enthält die Bilder in der vorgesehenen Reihenfolge, die Bildbeschreibungen und einen Textentwurf. Die Entwürfe sind für die Zeit nach dem Deployment gedacht.

### Schichtplan für Eltern

Das Karussell vergleicht die Rückrechnung mit der konkreten Bahn. Die zusätzliche Story zum Zugausfall besteht aus [Frage](familienhelfer-social/13-schichtplan/story-01.png) und [Auflösung](familienhelfer-social/13-schichtplan/story-02.png). [Hinweise und Linkziele](familienhelfer-social/13-schichtplan/README.txt) gehören zur redaktionellen Übergabe. Für Änderungen zuerst den Eintrag `13-schichtplan` in [familienhelfer-carousels.json](familienhelfer-carousels.json) bearbeiten, dann `node scripts/render-family-social.mjs` ausführen. Das Schichtplan-PDF hat ein eigenes Skript.

Das [Arbeitsheft für zwei Schichtwochen](../../public/ratgeber/vorlagen/schichtplan-eltern.pdf) gehört zum Ratgeber `wochenplanung-berufstaetige-eltern`. Seite 1 führt durch die Rechnung mit dem Fahrplan. Die Wochen A und B auf den Seiten 2 und 3 sind unabhängig voneinander ausfüllbar. Seite 4 hilft beim Schichttausch. Die Felder enthalten keine Berechnungen und senden keine Daten.

Der Kita-Abfahrtsrechner unter `/ratgeber/wochenplanung-berufstaetige-eltern#helfer` rechnet am selben Tag zurück. Die [Tests](../../src/content/__tests__/departure-planner.test.tsx) verwenden das Beispiel aus dem Heft.

- Von 16:30 Uhr gehen 10 Minuten in der Kita, 10 Minuten Puffer und 40 Minuten Weg ab. Aufbruch um 15:30 Uhr.
- Die Bahn um 15:34 Uhr erfordert mit 8 Minuten zur Haltestelle einen Aufbruch um 15:26 Uhr. Nach 22 Minuten Fahrt und 10 Minuten Fußweg ist die Ankunft um 16:06 Uhr.
- Wer bis 16 Uhr arbeitet, braucht für diese Verbindung eine Lösung für 34 Minuten. In diesem Fall entfällt der Erinnerungstext. Der Rechner lädt keine Fahrpläne, speichert keine Angaben und verschickt keine Nachrichten. Den Text für eine passende Fahrt können Eltern selbst im verbundenen Ordilo-Chat senden und bestätigen.

Für diese Vorlage erzeugt `python3 scripts/render-shift-workbook.py` aus dem Projektverzeichnis das PDF und eine gleichnamige WebP-Vorschau. Dafür werden ReportLab, Pillow, pypdf und Poppler mit `pdftoppm` benötigt. Die anderen PDFs bleiben unverändert.

Öffnet eine Kopie in einem PDF-Programm mit Formularunterstützung. Tragt am Mittwoch in Woche A „Jo 16:10“ und in Woche B „Sam 16:20“ ein. Hakt nur in Woche A den Mittwoch ab. Prüft nach Speichern und erneutem Öffnen die beiden Zeilen, die Druckvorschau und die vier Links. Verteilt nur die leere Datei.

## Themen für die nächsten Pakete

| Frage der Familie | Ergänzung | Vorhandener Einstieg |
| --- | --- | --- |
| Was fällt aus, wenn die Betreuung schließt? | Telefonkette, Entscheidung bis zum Vorabend und Nachricht an die Vertretung | Mental Load als Alleinerziehende |
| Wer bereitet den Schulstart vor? | Rücklaufzettel für Material, Betreuungszeiten und Abholerlaubnis | Checkliste zum Schulanfang |
| Wie halten wir Absprachen mit Großeltern aktuell? | Ein Blatt für den ersten Betreuungsnachmittag mit Platz für Ausnahmen und Änderungsdatum | Notfallordner |
| Was muss zurück, wenn ein Elternbrief eintrifft? | Drei Musterbriefe zum Üben mit separatem Lösungsblatt und Kalenderbeispiel | Kita- und Schulbriefe |

Vor jedem Paket laufende Pull Requests und vorhandene Texte prüfen. Die Nachfrage nach Möglichkeit mit aktuellen Suchanfragen abgleichen. Eine neue Seite lohnt sich, wenn sie ein eigenständiges Problem löst. Bei Überschneidungen lieber das bestehende Beispiel verbessern. Bei saisonalen Angaben ein Prüfdatum vermerken.
