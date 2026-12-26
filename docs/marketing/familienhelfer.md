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
