# Wetter und Fahrzeit

„Wie wird das Wetter morgen in Köln?“ und „Wie lange fahren wir von Köln nach Bonn?“ sind direkte Fragen im verbundenen Chat. Unterstützt sind heute, morgen und übermorgen in Berliner Zeit. Die Ortsliste in places.ts umfasst 48 Städte. Ein Treffer übermittelt nur öffentliche Koordinaten. Es gibt keinen Zugriff auf GPS oder Privatadressen. Die Fahrzeit ist eine Schätzung zwischen Stadtzentren ohne Staus.

Für den kommerziellen Wetterdienst ORDILO_OPEN_METEO_KEY einrichten. ORDILO_OPEN_METEO_DEMO=1 verwendet die freie API ausschließlich im Rahmen der [Nutzungsbedingungen](https://open-meteo.com/en/terms). ORDILO_OSRM_ORIGIN ist der HTTPS-Ursprung eines eigenen OSRM-Dienstes für Autos mit [OpenStreetMap-Daten](https://www.openstreetmap.org/copyright). Keine öffentlichen Routing-Demos für den Produktivbetrieb eintragen. ORDILO_AGENT_WEB=0 schaltet beide Abfragen ab.

Tests simulieren beide Anbieter. Für die Abnahme zusätzlich die Koordinatenreihenfolge und die richtige Tagesprognose an einer Zeitumstellung kontrollieren. Fehler oder fehlende Tage dürfen keine erfundenen Zahlen ausgeben.
