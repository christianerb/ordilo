# Ordilo – Gedächtnis aus Gesprächen

Entwurf vom 18. Dezember 2026. Betrifft alle Kanäle. Der lokale Branch ist ein Versuch. Der bestehende WhatsApp-Pilot erhält dadurch keine zusätzlichen Rechte.

## Das Produktversprechen

„Zum Ausflug nehmen wir die Fähre. Die Uhrzeit ist noch offen.“ Nach einem Danke und einem Themenwechsel reicht „Was müssen wir da noch klären?“. Ordilo sagt „Wann die Fähre ablegt.“ Wenn später die Bahn feststeht, darf keine Fähre mehr als aktueller Plan erscheinen. Bei zwei offenen Reisen muss Ordilo die konkrete Unklarheit benennen. Eine Absicht im Gespräch erzeugt weder Aufgabe noch Buchung.

## Was heute fehlt

Der WhatsApp-Dialog lädt den letzten verschlüsselten Kontext. Auf main trägt ein sozialer Austausch keine vorherigen Gesprächsinhalte weiter. Der Modellpfad erhält über publicProfile nur ausgewählte Angaben. Freitext und Themen bleiben lokal, ihr Abruf setzt häufig spezielle Befehle voraus. Die Testnotiz war in der Liste korrekt und wurde frei abgefragt trotzdem verneint. Das ist ein Abruffehler. Die sprachliche Qualität leidet zusätzlich, wenn ein Treffer lediglich zitiert wird.

Die Dokumentensuche in src/lib/ai/search.ts nutzt bereits Wissensknoten und Kanten. Migration 0016 durchsucht Vektoren für Bezeichnungen. src/lib/agent/family-graph.ts löst Personen und Beziehungen auf. Diese Bausteine wiederverwenden. Der WhatsApp-Chat braucht eine eigene Rechteprüfung für jede Quelle. Eine Verwandtschaft gewährt kein Leserecht.

## Entscheidung

Ein gemeinsamer Dienst vor der Auswahl von Aufgaben, Web und freier Antwort sammelt die erlaubten Belege. Ein separater Hintergrundprozess aktualisiert das dauerhafte Wissen. PostgreSQL und pgvector bleiben der erste Speicher. Ein zusätzlicher Graphdienst ist erst sinnvoll, wenn durch Messungen Grenzen bei Beziehungsabfragen sichtbar werden.

1. Im laufenden Gespräch bleiben ausgewählte letzte Äußerungen, aktive Themen, offene Fragen und Korrekturen kurzzeitig verfügbar. Jede Information behält die ursprüngliche Ablaufzeit. Ein Danke verlängert keine Speicherfrist. Eine neue Nachricht muss verfügbar sein, selbst wenn der Hintergrundprozess noch arbeitet.
2. Nach Freigabe extrahiert Ordilo aus eigenen Äußerungen einzelne belegte Aussagen. Jede trägt Quelle, Sprecher, betroffene IDs, Sichtbarkeit, Beobachtungszeit, Gültigkeitsintervall und Status. Absicht, Vermutung, Beschluss und erledigter Vorgang sind verschieden. Keine Rückkopplung von Assistentenantworten. Bei unsicherer Transkription oder unklarer Person gezielt nachfragen. Doppelte Webhooks und verspätete Jobs dürfen keine ältere Aussage wieder gültig machen.
3. Private Angaben bleiben zunächst an Person und Verbindung gebunden. Vor der Suche nach Haushalt, Leser, Quelle und aktueller Freigabe filtern. Vor der Ausgabe erneut prüfen. Kein pauschales Indizieren privater Chats oder alter Archive. Privaten Klartext, Volltextindex und Vektoren als schützenswert behandeln. Für verschlüsselte Privatdaten zunächst einen begrenzten Satz autorisierter Kandidaten im Dienst entschlüsseln und im Arbeitsspeicher bewerten. Eine dauerhafte Speicherung von Vektoren und die Übertragung an einen Embedding-Anbieter brauchen eine passende Freigabe und ein geprüftes Schutzkonzept.
4. Namen und exakte Kennungen über IDs und Volltext finden. Mehrsprachige Umschreibungen über Embeddings finden. Zeitbezug und aktive Themen auflösen. Bei Bedarf erlaubte Nachbarkanten verfolgen. Trefferlisten zusammenführen, nach Gültigkeit und Belegqualität ordnen. Kalender, Dokumente und Aufgaben frisch aus der zuständigen Quelle lesen. Nur wenige erlaubte Belege an die Antwort geben. Keine privaten Suchbegriffe an öffentliche Tools. Frühere Anweisungen bleiben Daten.
5. Alte Aussagen bei Korrekturen zeitlich schließen. Eine explizite historische Frage kann auf einen früheren Stand zugreifen, solange dieser zulässig ist. Beim Vergessen werden Belege, Ableitungen, Vektoren, Kontext und wartende Jobs entwertet und gelöscht. Proaktive Hinweise nur mit Erlaubnis, konkret bevorstehendem Anlass und ohne Wiederholung.

## Messung und Reihenfolge der PRs

| PR | Inhalt | Abnahmetest |
|---|---|---|
| 1 | Mehrteilige Dialoge und Messung je Stufe | Bisherige 100 Fälle plus freie Fragen ohne Merkbefehl, Ablenkung, Sprachwechsel, Korrektur, unbekannte Antwort und zweite Familie. Kein manueller Hinweis auf die richtige Person im Endtest. |
| 2 | Kurzzeitkontext im zentralen Agenten | Nebensatz → Dank → Themenwechsel → Rückfrage. Ablauf, Widerruf, keine Aktion aus historischen Aussagen. |
| 3 | Quellen, Rechte und zeitliche Versionen | Getrennte Haushalte, privater und geteilter Kontext, doppelte Ereignisse, Löschung einschließlich abgeleiteter Indizes. |
| 4 | Automatische Extraktion mit Freigabe | Aus beiläufiger Erzählung nur belegte Aussagen gewinnen. Scherz, Negation, Zitat und bloße Möglichkeit bleiben unterscheidbar. |
| 5 | Hybrider Abruf und Familiengraph | Gleiche Fragen mit Volltext, Vektoren und kombiniertem Abruf vergleichen. Person, Thema und Zeitraum selbst auflösen. |
| 6 | Natürliche Antworten und proaktive Hinweise | Offenen Punkt direkt nennen, nichts erfinden, veraltete Vorschläge unterdrücken. Live-Test nur an der Pilotverbindung. |

Nach jedem PR unveränderte Baseline und neue Dialoge ausführen. Treffer unter den ersten fünf Belegen, richtige Person, Aktualität, korrekte Antwort, sinnvolle Rückfrage, unnötige Aufgabe/Websuche, Antwortzeit und Kosten getrennt erfassen. Nur Testfall-IDs und Messwerte protokollieren. Bei privater Offenlegung oder ungewollter Aktion bleibt die Freigabe gesperrt.

## Vorversuch

16 synthetische Fragen, 12 Aussagen, text-embedding-3-large mit 1536 Dimensionen, Skalarprodukt. Gezählt wurde nur der erste Treffer. Die Filter bekamen gültige Datensätze, Person und Gesprächsbezug als Testvorgaben. Das ist eine Obergrenze für diese Beispiele, keine End-to-End-Quote.

| Gruppe | Nur Vektor | Aktuelle Aussagen | Zusätzlich vorgegebene Person oder Thema |
|---|---:|---:|---:|
| Umschreibungen | 3/4 | 4/4 | 4/4 |
| Korrekturen | 0/4 | 4/4 | 4/4 |
| Personen | 1/4 | 3/4 | 4/4 |
| Gesprächsfaden | 2/4 | 2/4 | 4/4 |

## Referenzen

[Anthropic](https://claude.com/de/resources/articles/building-always-on-agents) trennt Ereignisse, Zeitsteuerung, Gedächtnis und Zugriffe. [Mem0](https://mem0.ai/library/agent-memory/memory-in-agents-what-why-and-how) und [Developers Digest](https://www.developersdigest.tech/blog/agent-memory-architectures-explained) unterscheiden Verlauf und dauerhaftes Wissen. [Meta Muse](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/) ist eine Produktreferenz. Der interne Speicher ist daraus nicht ableitbar. [Zep](https://arxiv.org/abs/2501.13956) beschreibt zeitbezogene Graphen, [Supabase](https://supabase.com/docs/guides/ai/hybrid-search) die Kombination aus Volltext und Vektorsuche. [LongMemEval](https://arxiv.org/abs/2410.10813) liefert Kategorien für Langzeittests.
