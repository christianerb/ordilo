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

Zum erneuten Erzeugen aus dem Projektverzeichnis mit installiertem Playwright Chromium oder gesetztem `PW_CHROMIUM_PATH` dienen diese Befehle.

```sh
node scripts/render-family-pdfs.mjs
node scripts/render-family-social.mjs
```

Prüft die Druckansicht jeder Seite, die Anzahl der Seiten und die Linkziele. Prüft die [Vorschau der 15 Motive](familienhelfer-social/uebersicht.png) vor dem Teilen. Jeder Ordner enthält die Bilder in der vorgesehenen Reihenfolge, die Bildbeschreibungen und einen Textentwurf. Die Entwürfe sind für die Zeit nach dem Deployment gedacht.

### Schichtplan für Eltern

Das [Arbeitsheft für zwei Schichtwochen](../../public/ratgeber/vorlagen/schichtplan-eltern.pdf) gehört zum Ratgeber `wochenplanung-berufstaetige-eltern`. Seite 1 führt durch die Rechnung mit dem Fahrplan. Die Wochen A und B auf den Seiten 2 und 3 sind unabhängig voneinander ausfüllbar. Seite 4 hilft beim Schichttausch. Die Felder enthalten keine Berechnungen und senden keine Daten.

Für diese Vorlage erzeugt `python3 scripts/render-shift-workbook.py` aus dem Projektverzeichnis das PDF und eine gleichnamige WebP-Vorschau. Dafür werden ReportLab, Pillow, pypdf und Poppler mit `pdftoppm` benötigt. Die anderen PDFs bleiben unverändert.

Öffnet eine Kopie in einem PDF-Programm mit Formularunterstützung. Tragt am Mittwoch in Woche A „Jo 16:10“ und in Woche B „Sam 16:20“ ein. Hakt nur in Woche A den Mittwoch ab. Prüft nach Speichern und erneutem Öffnen die beiden Zeilen, die Druckvorschau und die vier Links. Verteilt nur die leere Datei.

### Wenn die Kita kurzfristig schließt

Im [Instagram-Entwurf zum Kita-Ausfall](familienhelfer-social/14-kita-ausfall/README.txt) stehen fünf Karussellkarten mit [Caption](familienhelfer-social/14-kita-ausfall/caption.txt) und [Bildbeschreibungen](familienhelfer-social/14-kita-ausfall/alt-text.txt). Die Story führt von der [bestätigten Öffnung](familienhelfer-social/14-kita-ausfall/story-01.png) zur [Ankunft bei der Arbeit](familienhelfer-social/14-kita-ausfall/story-02.png). Die [Textfassung](familienhelfer-social/14-kita-ausfall/story-caption.txt) und [Alt-Texte](familienhelfer-social/14-kita-ausfall/story-alt-text.txt) gehören dazu.

Mit Playwright Chromium erzeugt `node scripts/render-kita-social.mjs` die sieben Motive und ihre Bildbeschreibungen aus den Magazinvorlagen und der PDF-Vorschau. Das Skript aktualisiert nur den Ordner `14-kita-ausfall`. Beide Captions und die Linkziele werden direkt im Ordner gepflegt. Die Dateien sind Entwürfe.

Der [Morgenplan](../../public/ratgeber/vorlagen/kita-ausfall.pdf) gehört zu `mental-load-alleinerziehend#kita-ausfall`. Seite 1 ist ein ausfüllbares Blatt für einen Morgen. Seite 2 zeigt die Rechnung für einen Dienst um 8 Uhr und drei Formulierungen. Die Zeiten sind Beispiele. Das Blatt rechnet nicht selbst und verschickt keine Angaben.

`python3 -B scripts/render-kita-workbook.py` erzeugt die leere PDF-Datei und ihre Vorschau. Der Schichtplan und der Morgenplan verwenden dieselben Werkzeuge und die gemeinsamen Druckfunktionen in `scripts/family_workbook.py`.

Für die Prüfung in einer Kopie „10:00“ nur unter „Nächste Info um“ eintragen. „Öffnung bestätigt ab“ bleibt leer. Als Rückruf „09:00“ und zum Nachhaken „09:10“ eintragen. Nach dem Speichern erneut öffnen und in der Druckansicht prüfen, ob die vier Felder getrennt bleiben. Die Links auf beiden Seiten führen nach der Veröffentlichung zum Beispiel und zu den drei Nachrichten.

Der [Rückrufplan](https://ordilo.de/ratgeber/mental-load-alleinerziehend#helfer) ergänzt das Blatt. Beispiel für die Prüfung mit dem [Test zum Planer](../../src/content/__tests__/callback-planner.test.tsx) und dem [Browsertest](../../e2e/callback-planner.spec.ts).

- „Nur eine neue Info“ um 10 Uhr nennt keine Öffnungszeit. Beim Wechsel zu „Öffnung bestätigt“ die Uhrzeit neu eingeben. Bei ganztägiger Schließung entfällt das Zeitfeld.
- Bei einem vereinbarten Rückruf bis 9 Uhr und zehn Minuten Wartezeit folgt das Nachhaken um 9:10 Uhr. Der Plan gilt für einen Tag. Ein Wechsel über Mitternacht erfordert eine neue Absprache.
- Um 9:05 Uhr warnt „Bitte kopieren“ vor der abgelaufenen Rückrufzeit um 9 Uhr. Der Erinnerungstext für 9:10 Uhr lässt sich weiterhin kopieren. Ist die angekündigte Kita-Info schon fällig, prüfe vor einer neuen Bitte den aktuellen Stand.
- Der Planer speichert und verschickt keine Eingaben. Kopieren schreibt nur den gewählten Text in die Zwischenablage. Für die optionale Erinnerung gelten Berliner Zeit und das 23-Stunden-Fenster im verbundenen Ordilo-Chat. Dort muss die Erinnerung bestätigt werden.

## Themen für die nächsten Pakete

| Frage der Familie | Ergänzung | Vorhandener Einstieg |
| --- | --- | --- |
| Wer bereitet den Schulstart vor? | Rücklaufzettel für Material, Betreuungszeiten und Abholerlaubnis | Checkliste zum Schulanfang |
| Wie halten wir Absprachen mit Großeltern aktuell? | Ein Blatt für den ersten Betreuungsnachmittag mit Platz für Ausnahmen und Änderungsdatum | Notfallordner |
| Was muss zurück, wenn ein Elternbrief eintrifft? | Drei Musterbriefe zum Üben mit separatem Lösungsblatt und Kalenderbeispiel | Kita- und Schulbriefe |

Vor jedem Paket laufende Pull Requests und vorhandene Texte prüfen. Die Nachfrage nach Möglichkeit mit aktuellen Suchanfragen abgleichen. Eine neue Seite lohnt sich, wenn sie ein eigenständiges Problem löst. Bei Überschneidungen lieber das bestehende Beispiel verbessern. Bei saisonalen Angaben ein Prüfdatum vermerken.
