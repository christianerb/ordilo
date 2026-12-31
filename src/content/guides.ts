import { familyGuides } from "./family-guides";
import type { Helper } from "./helpers";
import { covers, magazine } from "./magazine";
import { agentGuides } from "./agent-guides";
import { listicleGuides } from "./listicle-guides";
import { expandedGuides } from "./expanded-guides";
import { practicalGuides } from "./practical-guides";
import { documentGuides } from "./document-guides";
import { comparisonGuides } from "./comparison-guides";

/** Editorial source of truth. Dates describe the text, not an invented review. */
export interface Guide {
  slug: string;
  helper?: Helper;
  title: string;
  description: string;
  topic: string;
  updated: string;
  answer: string;
  sections: { id: string; title: string; body: string }[];
  sources: { title: string; url: string; note: string }[];
  related: string[];
}

export const guides: Guide[] = [
  ...magazine,
  ...familyGuides,
  ...agentGuides,
  {
    slug: "papierkram-organisieren-familie",
    title: "Papierkram organisieren: eine Ablage für die Familie",
    description:
      "Papierkram als Familie organisieren: mit einem Eingang, einfachen Kategorien und klaren Zuständigkeiten. Mit Beispiel und Checkliste für den Start.",
    topic: "Gemeinsame Ablage",
    updated: "2026-12-26",
    answer:
      "Papierkram lässt sich als Familie mit drei festen Schritten organisieren: Neue Post an einem Ort sammeln, offene Aufgaben samt Termin festhalten und erledigte Unterlagen gemeinsam auffindbar ablegen. Entscheidend ist, dass beide wissen, wo ein Dokument liegt und wer sich darum kümmert. Eine App kann dabei helfen; die Absprachen ersetzt sie nicht.",
    sections: [
      {
        id: "praxis",
        title: "Wie kann eine zweite Person die Ablage testen?",
        body: `Wählt einen ungefährlichen Vorgang wie den Kauf einer Lampe. Eine Person sucht den Beleg, ohne die andere zu fragen. Stoppt dort, wo die Suche stockt. Liegt die Rechnung bei „Wohnen“, im E-Mail-Postfach oder bei den Garantien?

Einigt euch auf einen Ort für das Original. Schreibt in die andere Kategorie einen kurzen Hinweis zum Fundort. Testet eine Woche später mit einem zweiten Beleg, ob dieselbe Regel noch funktioniert.`,
      },
      {
        id: "ein-eingang",
        title: "Wo fängt man mit einem Stapel Papier an?",
        body: `Beginne mit der neuen Post, nicht mit dem gesamten Archiv. Lege eine feste Schale für Papier an und vereinbare einen digitalen Eingang für PDFs und Fotos. So kommt nicht gleichzeitig neue Unordnung dazu, während du alte Unterlagen sortierst.

Nimm zunächst nur die Briefe, bei denen etwas zu tun ist. Eine Rechnung, eine Rückmeldung an die Kita oder eine Terminbestätigung braucht einen nächsten Schritt. Ein schon erledigter Beleg braucht vor allem einen verlässlichen Ablageplatz.

Unser Vorschlag für den ersten Durchgang: Sortiere in **zu erledigen**, **auf Rückmeldung warten** und **ablegen**. Diese Zustände sagen mehr über die nächste Handlung als ein großer Ordner namens „Wichtig“.`,
      },
      {
        id: "kategorien",
        title: "Welche Kategorien braucht eine Familienablage?",
        body: `Wähle Kategorien, die ihr beide ohne Erklärung versteht. Diese kleine Struktur ist ein Ausgangspunkt; streicht Bereiche, die ihr nicht braucht. Eine ausführliche [Ordnerstruktur mit Dateinamen und Suchtest](/ratgeber/ordnerstruktur-private-dokumente) hilft bei der Umsetzung.

| Bereich | Typische Unterlagen | Suchhilfe |
| --- | --- | --- |
| Kinder, Kita und Schule | Elternbriefe, Anmeldungen, Bescheinigungen | Kind, Einrichtung, Anlass |
| Wohnen | Mietunterlagen, Strom, Internet | Anbieter und Datum |
| Verträge und Versicherungen | Verträge, Nachträge, Schriftverkehr | Vertragspartner und Vertragsnummer |
| Rechnungen und Käufe | Rechnungen, Kaufbelege | Händler, Gegenstand, Datum |
| Persönliche Unterlagen | Bescheinigungen und persönliche Nachweise | Person und Dokumentart |

Für eine gewöhnliche Dateiablage hilft ein Name wie **2026-10-21_Kita-Ausflug_Mila.pdf**. Das ist ein erfundenes Beispiel. Nutzt immer dieselbe Reihenfolge. In einer Dokumenten-App kann zusätzlich die Textsuche helfen; kontrolliert trotzdem, ob der Scan lesbar ist.`,
      },
      {
        id: "zustaendigkeit",
        title: "Wie verteilt man die Arbeit, ohne ständig nachzufragen?",
        body: `Vereinbart zu jedem offenen Vorgang eine zuständige Person, die nächste Handlung und gegebenenfalls einen Termin. „Kita-Brief erledigen“ ist unklar. „Sam übernimmt die Einverständniserklärung und gibt sie bis Freitag ab“ ist überprüfbar.

Die zuständige Person kümmert sich auch um Rückfragen und die Ablage danach. Sonst verteilt ihr nur das Ausführen, während eine Person weiterhin an alles denken muss. Bei Abwesenheit sollte eine zweite erwachsene Person die nötigen Unterlagen finden können.

Eine gemeinsame Ablage bedeutet nicht, dass jedes Familienmitglied alles sehen muss. Überlegt vor dem Teilen, welche privaten Dokumente tatsächlich in den gemeinsamen Bereich gehören.`,
      },
      {
        id: "digital",
        title: "Ordner, Cloud oder Dokumenten-App?",
        body: `**Papierordner** passen, wenn ihr wenig Post bekommt und denselben Ablageort nutzt. **Ein gemeinsamer digitaler Ordner** ist praktisch, wenn ihr hauptsächlich PDFs ablegt und selbst benennt. **Eine Dokumenten-App** ist interessant, wenn ihr viel scannt oder Informationen aus mehreren Unterlagen wiederfinden wollt.

Ordilo verbindet die Familienablage mit Fragen zu gespeicherten Dokumenten. Ihr könnt Briefe scannen oder PDFs hinzufügen und euch Antworten mit Fundstelle anzeigen lassen. Erkannte Angaben prüft ihr, bevor ihr sie übernehmt. Eine KI-Antwort ersetzt das Nachsehen im Original nicht.

Scannen und Fragen sind kostenlos. Nur das Live-Gespräch gehört zum optionalen Ordilo Plus. Details stehen auf der [Startseite mit Preisen](/#preise) und in der [Datenschutzerklärung](/datenschutz).`,
      },
      {
        id: "checkliste",
        title: "Checkliste: Was muss beim ersten Versuch funktionieren?",
        body: `1. Ein neuer Brief landet am vereinbarten Eingang.
2. Ihr erkennt, ob eine Handlung nötig ist.
3. Eine Person übernimmt diese Handlung und den Termin.
4. Der vollständige, lesbare Brief bekommt einen festen Ablageplatz.
5. Die andere Person findet ihn ohne Nachfragen wieder.

Testet das mit einem einzigen Brief. Wenn Schritt fünf scheitert, vereinfacht die Bezeichnung oder den Ablageort. Mehr Unterordner lösen das Problem nicht automatisch.

Ein Scan ist außerdem kein pauschaler Grund, Papier wegzuwerfen. Klärt für das jeweilige Dokument, ob ihr das Original noch benötigt. Dieser Ratgeber gibt keine rechtlichen Aufbewahrungsfristen vor. Für die praktische nächste Aufgabe hilft unser Ablauf zum [Organisieren von Kita- und Schulbriefen](/ratgeber/kita-schulbriefe-organisieren).`,
      },
    ],
    sources: [
      {
        title: "Ordilo: Funktionen und Preise",
        url: "/#preise",
        note: "Produktangaben; die Ablagestruktur und Checkliste sind ein eigener redaktioneller Vorschlag.",
      },
      {
        title: "Ordilo: Umgang mit Dokumenten und KI-Diensten",
        url: "/datenschutz",
        note: "Informationen zur Verarbeitung und zum gemeinsamen Zugriff.",
      },
    ],
    related: [
      "nach-geburt-unterlagen",
      "notfallordner-familie",
      "kita-schulbriefe-organisieren",
      "dokumente-scannen-iphone",
      "unterlagen-aufbewahren-wie-lange",
    ],
  },
  {
    slug: "kita-schulbriefe-organisieren",
    helper: "mail",
    title: "Elternbriefe aus Kita und Schule – was muss zurück?",
    description:
      "Elternbrief-Check für Kita und Schule mit drei Musterbriefen und PDF. Was braucht eine Rückmeldung, bis wann und was gehört nur in den Kalender?",
    topic: "Kita und Schule",
    updated: "2026-12-31",
    answer:
      "Suche im Elternbrief nach der Bitte an dich. Sollst du einen Abschnitt unterschreiben, in der App antworten oder nur einen Termin ändern? Notiere bei jeder Rückmeldung, wer sie bis wann und auf welchem Weg abgibt. Trage den Ausflug oder das Fest getrennt in den Kalender ein. Eine Lesebestätigung kann eine weitere Frage offenlassen.",
    sections: [
      {
        id: "musterbriefe",
        title: "Was würdest du bei diesen drei Elternbriefen tun?",
        body: `Es ist Montag, der 18. Januar 2027. In der Postmappe liegt ein Brief, auf dem Handy warten zwei Nachrichten. Welche Antwort muss zuerst raus? Lies die drei erfundenen Ausschnitte und notiere jeweils die nächste Handlung und das Datum. [Direkt zu den Lösungen](/ratgeber/kita-schulbriefe-organisieren#loesungen)

**1 · Kita, Nachricht zum Bauernhof**

„Am Mittwoch, 20. Januar, treffen wir uns schon um 8:10 Uhr am Gartentor. Die bisherige Uhrzeit von 8:30 Uhr entfällt. Wir haben bereits alle Einverständniserklärungen. Eine Antwort ist nicht nötig.“

**2 · Grundschule, Einladung in der App**

„Am Freitag, 22. Januar, feiern wir von 15 bis 17 Uhr unser Lesefest in der Aula. Bitte bestätigt den Erhalt und wählt bis Dienstag, 19. Januar, 18 Uhr in der Umfrage ‚Wir kommen‘ oder ‚Wir kommen nicht‘.“

Den Erhalt hast du schon bestätigt. Wegen deines Spätdienstes am Freitag könnt ihr nicht kommen.

**3 · Schule, Brief mit einem Abschnitt zum Abtrennen**

„Die Klassenfahrt findet vom 7. bis 9. Juni statt. Bitte geben Sie die unterschriebene Erklärung zur Teilnahme und zur Übernahme der Kosten von 95 Euro bis Freitag, 22. Januar, im Original bei der Klassenleitung ab. Die Angaben zur Überweisung folgen in einem zweiten Brief.“`,
      },
      {
        id: "loesungen",
        title: "Welche Rückmeldung kommt zuerst?",
        body: `**Zuerst die Umfrage zum Lesefest.** Wähle bis Dienstag um 18 Uhr „Wir kommen nicht“ und schicke die Antwort ab. Prüfe, ob die App deine Auswahl anzeigt. Der Klick auf „Gelesen“ allein sagt der Schule noch nicht, wie viele Plätze sie braucht. Für Freitag brauchst du keinen Termin fürs Fest.

**Für den Bauernhof reicht die Änderung im Kalender.** Öffne den vorhandenen Termin für Mittwoch und ersetze 8:30 Uhr durch 8:10 Uhr. Ergänze das Gartentor und prüfe die Erinnerung für den Aufbruch. Bringt jemand anderes dein Kind, lass dir die neue Zeit kurz bestätigen. Die Kita braucht hier keine zweite Unterschrift.

**Für die Klassenfahrt muss Papier zurück.** Lies die Erklärung und kläre offene Fragen vor der Unterschrift mit der Schule. Das Original soll bis Freitag bei der Klassenleitung sein. Mit der Unterschrift sagst du zu, die 95 Euro zu übernehmen. Wann du überweisen sollst, steht noch aus. Notiere „Zweiten Brief zur Zahlung prüfen“ und halte die Fahrt im Juni getrennt fest.

Die Beispiele gelten für diese drei Schreiben. In Nordrhein-Westfalen muss die Schule bei mehrtägigen Fahrten vor Vertragsabschluss eine schriftliche Erklärung einholen. Das steht in Nummer 5.2 der [Richtlinien für Schulfahrten](https://bass.schule.nrw/288.htm). Wie und bis wann du sie abgeben sollst, steht im Schreiben deiner Schule. Fehlt eine Angabe, frag dort nach.`,
      },
      {
        id: "vier-fragen",
        title: "Was sollte man aus jedem Elternbrief festhalten?",
        body: `Lies den Brief einmal vollständig und trenne Information von Handlung. Ein Ausflugstermin ist eine Information für den Kalender. Eine Einverständniserklärung braucht eine Aufgabe. Eine Packliste muss am richtigen Tag auffindbar sein.

- **Für wen?** Kind, Gruppe oder Klasse.
- **Was?** Unterschreiben, antworten, bezahlen, mitbringen oder nur merken.
- **Bis wann?** Rückgabefrist und Veranstaltungstermin getrennt.
- **Wer?** Eine zuständige erwachsene Person.

Fehlt eine Angabe oder widersprechen sich zwei Schreiben, frage bei der Einrichtung nach. Ergänze keine vermutete Uhrzeit, nur damit der Kalender vollständig aussieht.

Im ersten Schulbrief steht, wann der Unterricht endet. Der Essensplan nennt nur die Uhrzeit für das Mittagessen. Wer ist dazwischen bei deinem Kind? Die [Checkliste zum Schulanfang](/ratgeber/schulanfang-checkliste#betreuung) zeigt, wie du die Übergabe klärst.`,
      },
      {
        id: "beispiel",
        title: "Wie sieht die Woche im Familienkalender aus?",
        body: `Hier siehst du einen möglichen Plan für die drei Briefe. Sam kümmert sich um die App und die Klassenfahrt. Jo bringt das Kita-Kind. Wenn du allein planst, kannst du die beiden Rückmeldungen gleich am Montag vorbereiten.

- **Montag, 18. Januar.** Sam sagt in der App ab und prüft die gespeicherte Antwort. So muss am Dienstag niemand mehr an die Umfrage denken.
- **Mittwoch, 20. Januar, 8:10 Uhr.** Im [Familienkalender](/ratgeber/familienkalender-organisieren) steht jetzt „Kita · Bauernhof · Gartentor · Jo bringt“. Bei 20 Minuten Fußweg und fünf Minuten Puffer geht Jo um 7:45 Uhr los.
- **Donnerstag, 21. Januar.** Sam gibt die unterschriebene Erklärung bei der Klassenleitung ab. So bleibt ein Tag Reserve bis zur Frist am Freitag, 22. Januar.
- **Montag, 25. Januar.** Sam prüft, ob der zweite Brief da ist, und fragt sonst nach. Das ist ein selbst gewählter Zeitpunkt zum Nachsehen. Eine Zahlungsfrist ist noch offen.
- **7. bis 9. Juni.** „Klassenfahrt“ steht als mehrtägiger Termin im Kalender. Abfahrt und Rückkehr ergänzt Sam, sobald die Schule die Zeiten mitteilt.`,
      },
      {
        id: "praxis",
        title: "Was tun, wenn der Abschnitt im anderen Haushalt liegt?",
        body: `Das Kind wechselt am Mittwoch zu Jo. Der unterschriebene Abschnitt hängt noch bei Sam am Kühlschrank. Kann Sam ihn selbst abgeben, reicht eine klare Absprache zwischen den Erwachsenen.

**„Das Original ist bei mir. Ich gebe es am Donnerstag bei der Klassenleitung ab und melde mich danach. Du brauchst keinen zweiten Ausdruck.“**

Bist du bis Freitag im Frühdienst und schaffst es nicht zur Schule? Frag vor Ablauf der Frist über den üblichen Kontaktweg nach. Diese Nachricht kannst du anpassen.

**„Die Erklärung zur Klassenfahrt liegt noch im anderen Haushalt. Reicht Ihnen bis Freitag ein Scan? Das Original könnte ich am Montag nachreichen. Welchen Weg soll ich dafür nutzen?“**

Lass die Aufgabe offen, bis die Schule den Weg bestätigt hat und die Erklärung abgegeben ist. Ist die [Rückgabefrist schon vorbei](/ratgeber/familienorganisation-was-tun-wenn#frist-verpasst), kläre direkt, ob du noch nachreichen kannst. Schicke den Abschnitt mit den persönlichen Angaben nicht in die Elterngruppe.`,
      },
      {
        id: "eingang",
        title: "Was tun, wenn Briefe über verschiedene Kanäle kommen?",
        body: `Postmappe, E-Mail und Kita-App bleiben oft nebeneinander bestehen. Ihr müsst nicht die Kommunikation der Einrichtung ändern. Vereinbart stattdessen, wo ihr die Unterlagen sammelt, die für euren Alltag wichtig sind.

Fotografiert Papier vollständig, übernehmt einen PDF-Anhang als Datei und speichert nicht nur einen zugeschnittenen Ausschnitt mit der Uhrzeit. Absender, Datum und Rückfragenkontakt können später wichtig sein. Bei Informationen in einer fremden App nutzt deren angebotene Export- oder Teilen-Funktion, soweit vorhanden.

Prüft anschließend den gespeicherten Inhalt: Sind alle Seiten dabei? Gehören Anhänge dazu? Ist das wirklich die neueste Fassung? Eine doppelt gespeicherte alte Nachricht kann sonst mehr verwirren als helfen.`,
      },
      {
        id: "ordilo",
        title: "Wie kann Ordilo bei Elternbriefen helfen?",
        body: `Im [Elternbrief-Check](/ratgeber/kita-schulbriefe-organisieren#helfer) wählst du für deinen eigenen Brief aus, was ansteht. Hake erst nach der Abgabe ab. Für den Ausdruck mit Platz für Fristen wähle „Drucken oder PDF sichern“. Beim Wechsel zu einem Beispiel bleibt deine Liste erhalten. Für einen weiteren eigenen Brief sichere die bisherige Liste und wähle „Zurücksetzen“.

**Die Umfrage ist noch offen und du musst gerade los?** Im verbundenen WhatsApp-Chat mit Ordilo kannst du „Erinnere mich in 30 Minuten an den Elternbrief“ schreiben. Prüfe den Vorschlag und bestätige ihn. Für eine einzelne [Erinnerung per WhatsApp](/ratgeber/whatsapp-erinnerung-einstellen#beispiele) sind bis zu 23 Stunden Vorlauf möglich.

Mit Ordilo könnt ihr Briefe scannen oder Fotos und PDFs hinzufügen. Die App erkennt Angaben, die ihr prüfen und bestätigen könnt. Danach könnt ihr etwa fragen: „Wann ist der Treffpunkt?“ Ordilo beantwortet Fragen zu euren abgelegten Unterlagen und zeigt die Fundstelle zum Nachsehen.

Prüft bei einer Antwort auch, ob der zitierte Brief zum richtigen Kind und zum aktuellen Termin gehört. KI kann Angaben übersehen oder falsch zuordnen. Gerade eine Rückgabefrist sollte nicht ungeprüft aus einer Antwort übernommen werden.

Familienmitglieder können einen gemeinsamen Bereich nutzen und Aufgaben zuordnen. Sprecht trotzdem ab, wer für die Kommunikation mit der Einrichtung zuständig ist. Die App sendet nicht allein deshalb eine Rückmeldung an die Kita, weil ihr eine Aufgabe angelegt habt.`,
      },
      {
        id: "routine",
        title: "Welche kleine Routine hält das System am Laufen?",
        body: `Wählt einen Zeitpunkt, an dem ihr ohnehin kurz den nächsten Tag besprecht. Schaut dann nur auf neue Briefe und offene Rückmeldungen. Der ganze Dokumentenbestand muss dafür nicht jedes Mal durchgesehen werden.

Drei Fragen reichen für diesen Abgleich: Ist etwas Neues angekommen? Muss vor dem Termin noch etwas erledigt werden? Hat die zuständige Person alles, was sie dafür braucht?

Wenn ihr erst eine gemeinsame Ablage aufbauen wollt, beginnt mit der [Papierkram-Checkliste für Familien](/ratgeber/papierkram-organisieren-familie). Für einen lesbaren Scan findet ihr hier die [Anleitung für das iPhone](/ratgeber/dokumente-scannen-iphone).`,
      },
    ],
    sources: [
      {
        title: "Schulmanager Online · Elternbriefe",
        url: "https://www.schulmanager-online.de/module.elternbriefe.html",
        note: "Der Anbieter beschreibt die Bestätigung des Erhalts und eine zusätzliche Umfrage als getrennte Funktionen. Andere Apps können anders aufgebaut sein.",
      },
      {
        title: "Land Nordrhein-Westfalen · Richtlinien für Schulfahrten",
        url: "https://bass.schule.nrw/288.htm",
        note: "Nummer 5.2 regelt die schriftliche Erklärung zu Teilnahme und Kosten in NRW. Fristen, Betrag und Abgabeweg in den Musterbriefen sind erfunden.",
      },
      {
        title: "Ordilo · WhatsApp-Erinnerungen",
        url: "/ratgeber/whatsapp-erinnerung-einstellen",
        note: "Beispiele für den verbundenen Chat, Bestätigung und maximaler Vorlauf.",
      },
      {
        title: "Ordilo: Dokumente und Familienaufgaben",
        url: "/",
        note: "Quelle für die beschriebenen App-Funktionen. Der Wochenplan ist ein eigenes Beispiel von Ordilo.",
      },
      {
        title: "Ordilo: Datenschutz",
        url: "/datenschutz",
        note: "Vor dem Speichern und Teilen personenbezogener Unterlagen beachten.",
      },
    ],
    related: [
      "schulanfang-checkliste",
      "brief-mit-ki-verstehen",
      "papierkram-organisieren-familie",
      "dokumente-scannen-iphone",
      "kita-gebuehrenbescheid-verstehen",
    ],
  },
  {
    slug: "dokumente-scannen-iphone",
    title: "Dokumente mit dem iPhone scannen und wiederfinden",
    description:
      "Briefe mit dem iPhone scannen: ohne Zusatz-App mit Notizen oder mit Ordilo für die Familienablage. Mit Tipps zu Lesbarkeit, mehreren Seiten und Suche.",
    topic: "Scannen und Wiederfinden",
    updated: "2026-10-21",
    answer:
      "Dokumente kannst du auf dem iPhone ohne zusätzliche Scanner-App mit Apple Notizen erfassen. Öffne eine Notiz, wähle über die Anhang-Taste „Dokumente scannen“ und erfasse die Seiten. Prüfe anschließend die Lesbarkeit. Wenn ihr Dokumente gemeinsam ablegen und Fragen dazu stellen wollt, kommt zusätzlich eine Familienablage wie Ordilo infrage.",
    sections: [
      {
        id: "notizen",
        title: "Wie scannt man einen Brief mit Apple Notizen?",
        body: `Apple beschreibt den Scan direkt in der Notizen-App:

1. Öffne eine vorhandene Notiz oder erstelle eine neue.
2. Wähle über die Anhang-Taste „Dokumente scannen“.
3. Richte die Kamera auf den Brief. Die Aufnahme kann automatisch oder manuell erfolgen.
4. Passe bei Bedarf die erkannten Ecken an und übernimm den Scan.
5. Ergänze weitere Seiten und schließe den Scan ab.

Apple bietet die Scan-Funktion auch in der Dateien-App an. Die genaue Darstellung hängt von deiner iOS-Version ab. Die [offizielle Apple-Anleitung](https://support.apple.com/de-de/108963) zeigt die aktuellen Schritte. Für einen gelegentlichen Scan reicht diese vorhandene Funktion oft schon aus.`,
      },
      {
        id: "lesbarkeit",
        title: "Woran erkenne ich einen brauchbaren Scan?",
        body: `Lege den Brief flach auf einen ruhigen Hintergrund und vermeide Schatten deiner Hand. Kontrolliere das Ergebnis, bevor du das Papier beiseitelegst. Besonders kleine Beträge, Fußnoten und der untere Seitenrand werden leicht übersehen.

- Sind alle vier Ränder und sämtliche Seiten vorhanden?
- Lassen sich Datum, Beträge und Nummern beim Vergrößern lesen?
- Sind die Seiten richtig herum und in der richtigen Reihenfolge?
- Gehören Rückseite oder Anlagen zum Schreiben?

Ein scharfes Foto ist noch keine verlässliche Ablage. Gib dem Dokument einen Namen, den du später wiedererkennst, beispielsweise **2026-10-21_Stromanbieter_Abrechnung**. Das Datum und der Anlass helfen dir, mehrere ähnliche Briefe auseinanderzuhalten.`,
      },
      {
        id: "vergleich",
        title: "Wann reicht ein Scan, wann hilft eine Dokumenten-App?",
        body: `Entscheide danach, was nach dem Fotografieren passieren soll.

| Dein Ziel | Passender Ausgangspunkt |
| --- | --- |
| Einen einzelnen Brief digitalisieren | Die Scan-Funktion des iPhones |
| PDFs selbst benennen und ablegen | Eine vereinbarte Datei- und Ordnerstruktur |
| Briefe in der Familie gemeinsam nutzen und Fragen dazu stellen | Eine Familien-Dokumentenablage wie Ordilo |

Das ist eine Entscheidungshilfe, kein vollständiger Funktionsvergleich aller Scanner-Apps. Prüfe bei jeder Lösung, ob die beteiligten Personen Zugriff bekommen, wie du Inhalte wiederfindest und wie du benötigte Daten sichern oder exportieren kannst.`,
      },
      {
        id: "ordilo",
        title: "Wie geht es in Ordilo nach dem Scannen weiter?",
        body: `In der iPhone-App kannst du Briefe scannen und auch mehrere Seiten erfassen. Fotos und PDFs lassen sich ebenfalls hinzufügen. Ordilo liest Inhalte aus und schlägt erkannte Angaben vor; du prüfst, was übernommen werden soll.

Der Unterschied zum bloßen Ablegen zeigt sich später: Du fragst beispielsweise nach einem Termin oder einer Nummer in euren Unterlagen. Ordilo zeigt zur Antwort eine Fundstelle. Öffne sie und kontrolliere die Aussage, besonders bei Beträgen und Fristen.

Scannen und Fragen sind kostenlos. Diktieren per Mikrofon gehört ebenfalls dazu. Das optionale Live-Gespräch mit gesprochenen Antworten ist Teil von Ordilo Plus. Die [aktuellen Preise](/#preise) und [Informationen zur KI-Verarbeitung](/datenschutz) helfen dir bei der Entscheidung.`,
      },
      {
        id: "aufbewahren",
        title: "Was passiert mit dem Papier und der digitalen Kopie?",
        body: `Behalte Originale, solange du nicht geklärt hast, ob du sie noch brauchst. Dieser Artikel beurteilt weder die rechtliche Gültigkeit eines Scans noch Aufbewahrungsfristen. Ein digital lesbarer Brief und ein ersetzbares Original sind zwei unterschiedliche Fragen.

Überlege außerdem, wie du an wichtige Unterlagen kommst, wenn das Telefon verloren geht oder ein Dienst nicht erreichbar ist. Eine Kopie auf demselben Gerät schützt nicht gegen dessen Verlust. Prüfe die Export- und Sicherungsmöglichkeiten deiner gewählten Ablage, bevor du dich vollständig darauf verlässt.

Zum Start genügt ein unkritischer Beispielbrief. Scanne ihn, suche ihn erneut und öffne ihn auf dem vorgesehenen Gerät. Mit der [Familienablage-Checkliste](/ratgeber/papierkram-organisieren-familie) könnt ihr anschließend das gemeinsame Wiederfinden testen.`,
      },
    ],
    sources: [
      {
        title: "Apple Support: Dokumente auf einem iPhone oder iPad scannen",
        url: "https://support.apple.com/de-de/108963",
        note: "Primärquelle für die Scan-Funktion in Notizen und Dateien; abgerufen am 21. Oktober 2026.",
      },
      {
        title: "Ordilo: Funktionen und Preise",
        url: "/#preise",
        note: "Quelle für die Abgrenzung zwischen Gratisfunktionen und optionalem Live-Gespräch.",
      },
      {
        title: "Ordilo: Datenschutz",
        url: "/datenschutz",
        note: "Verarbeitung hochgeladener Dokumente und Einwilligung in KI-Dienste.",
      },
    ],
    related: [
      "papierkram-organisieren-familie",
      "kita-schulbriefe-organisieren",
    ],
  },
  ...listicleGuides,
  ...practicalGuides,
  ...expandedGuides,
  ...comparisonGuides,
  ...documentGuides,
];

export function getGuide(slug: string): Guide | undefined {
  return guides.find((guide) => guide.slug === slug);
}

export const magazineFeatures = Object.keys(covers).map(slug => getGuide(slug)!);
