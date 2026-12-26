# Webwache

Ein Beispiel für einen Sportverein wäre „Beobachte https://verein.example.org/kurse auf Probetraining“. Das ist eine Beispieladresse. Die Webwache liest bei aktiven Morgenbriefings eine explizit freigegebene öffentliche Seite. Nur ein geänderter Textausschnitt rund um den Suchbegriff führt zu einem neutralen Hinweis. „Meine Webwache“ zeigt den Link und den Stand. „Webwache aus“ entfernt die Beobachtung. Die Webwache macht keine Buchungen und folgt keinen Anweisungen auf der Seite.

Migration 0142 erfordert 0137. ORDILO_BROWSER_SANDBOX=1 und konkrete Hostnamen in ORDILO_BROWSER_HOSTS sind erforderlich. Der allgemeine Wert public genügt nicht. Bei ORDILO_AGENT_WEB=0 pausieren die Abrufe. Nur öffentliche Inhalte ohne Zugangsdaten freigeben. Änderungen können auch durch Layout oder variable Texte entstehen. Die Prüfung umfasst maximal 20 Fundstellen. Abrufe mit fehlendem Text oder erkennbarer Kürzung ändern den Vergleichsstand nicht. Eine erfolgreiche Prüfung aktualisiert den Stand unabhängig davon, ob die Zustellung des Morgenbriefings gelingt.

Pro Verbindung wird ein Auftrag für 90 Tage verschlüsselt gespeichert. Enthalten sind URL, Suchwort, ein Prüfwert, Zeitstempel und die Information, ob eine Fundstelle existiert. Die Löschung erfolgt bei Widerruf, auf Befehl oder nach Ablauf im täglichen Bereinigungslauf.
