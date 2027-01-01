import type { Guide } from "./guides";

const care = {
  title: "Bundeszentrale für politische Bildung · Sozialbericht 2024",
  url: "https://www.bpb.de/kurz-knapp/zahlen-und-fakten/sozialbericht-2024/553159/wer-macht-was-die-verteilung-der-tatsaechlichen-und-mentalen-sorgearbeit/",
  note: "Hintergrund zur mentalen Sorgearbeit. Beispiele und Gesprächsvorschläge stammen von Ordilo.",
};
const calendar = {
  title: "Google · Familienkalender",
  url: "https://support.google.com/calendar/answer/7157782?hl=de",
  note: "Herstellerhilfe zum gemeinsamen Kalender. Die Beispielabläufe sind eigene Vorschläge.",
};
const apple = {
  title: "Apple · iCloud-Kalender teilen",
  url: "https://support.apple.com/de-de/guide/icloud/mm6b1a9479/icloud",
  note: "Anleitung zur privaten und öffentlichen Freigabe.",
};
const access = {
  title: "Ordilo · WhatsApp verbinden",
  url: "/#verbinden",
  note: "Eigene Produktbeschreibung zu Zugriff und Einrichtung.",
};
const school = {
  title: "Ordilo · Elternbriefe sortieren",
  url: "/ratgeber/kita-schulbriefe-organisieren",
  note: "Eigene Organisationshilfe. Verbindlich sind die Hinweise eurer Schule.",
};
const portal = {
  title: "Familienportal des Bundes",
  url: "https://familienportal.de/familienportal",
  note: "Behördenwege und Familienleistungen. Prüft Antragsunterlagen und Fristen bei eurer zuständigen Stelle.",
};
const justice = {
  title: "§ 167 BGB · Erteilung der Vollmacht",
  url: "https://www.gesetze-im-internet.de/bgb/__167.html",
  note: "Rechtlicher Hintergrund. Unsere Checkliste dient der Organisation und ersetzt keine rechtliche Beratung.",
};
const household = {
  title: "Ordilo · Haushaltsplan",
  url: "/ratgeber/haushaltsplan-familie",
  note: "Die Einkaufsbeispiele sind eigene Vorlagen zur Aufgabenverteilung im Chat.",
};
const privacy = {
  title: "Ordilo · Datenschutz",
  url: "/datenschutz",
  note: "Eigene Angaben zur Verarbeitung von Nachrichten und Dokumenten.",
};
const reminder = {
  title: "Ordilo · Erinnerungen",
  url: "/ratgeber/whatsapp-erinnerung-einstellen",
  note: "Produktanleitung zur Bestätigung und zeitlichen Grenze.",
};
const help = {
  title: "Ordilo · Hilfe",
  url: "/hilfe",
  note: "Eigene Angaben zu Funktionen, Einwilligung und Grenzen.",
};
const files = {
  title: "OpenAI · File Uploads FAQ",
  url: "https://help.openai.com/en/articles/8555545-file-uploads-faq",
  note: "Herstellerhinweise zu Dateitypen und Grenzen beim Upload.",
};
const terms = {
  title: "§ 309 Nr. 9 BGB",
  url: "https://www.gesetze-im-internet.de/bgb/__309.html",
  note: "Grenzen für bestimmte Laufzeitklauseln in AGB. Die Beispiele ersetzen keine Rechtsberatung.",
};
const button = {
  title: "§ 312k BGB",
  url: "https://www.gesetze-im-internet.de/bgb/__312k.html",
  note: "Geltungsbereich und Ausnahmen beim Kündigungsbutton.",
};
const telecom = {
  title: "§ 56 TKG",
  url: "https://www.gesetze-im-internet.de/tkg_2021/__56.html",
  note: "Spezielle Regelung zur Vertragsverlängerung bei Telekommunikationsdiensten.",
};
const retention = {
  title: "Verbraucherzentrale · Aufbewahrung von Unterlagen",
  url: "https://www.verbraucherzentrale.de/wissen/digitale-welt/datenschutz/aufbewahrungspflichten-welche-unterlagen-muss-ich-wie-lange-behalten-84296",
  note: "Orientierung für private Haushalte. Bei offenen Ansprüchen oder Sonderpflichten fachlichen Rat einholen.",
};
const period = {
  title: "§ 195 BGB",
  url: "https://www.gesetze-im-internet.de/bgb/__195.html",
  note: "Regelmäßige Verjährungsfrist.",
};
const start = {
  title: "§ 199 BGB",
  url: "https://www.gesetze-im-internet.de/bgb/__199.html",
  note: "Voraussetzungen für den Beginn der regelmäßigen Verjährungsfrist.",
};
const tax = {
  title: "§ 14b UStG",
  url: "https://www.gesetze-im-internet.de/ustg_1980/__14b.html",
  note: "Aufbewahrung von Rechnungen zu bestimmten Grundstücksleistungen.",
};
const pension = {
  title: "§ 149 SGB VI",
  url: "https://www.gesetze-im-internet.de/sgb_6/__149.html",
  note: "Versicherungskonto und Mitwirkung bei der Klärung des Kontos.",
};
const policy = {
  title: "§ 3 VVG",
  url: "https://www.gesetze-im-internet.de/vvg_2008/__3.html",
  note: "Versicherungsschein und Ersatz bei Verlust.",
};
const will = {
  title: "§ 2259 BGB",
  url: "https://www.gesetze-im-internet.de/bgb/__2259.html",
  note: "Ablieferung eines Testaments nach dem Erbfall.",
};

export const familyGuides: Guide[] = [
  {
    slug: "mental-load-alleinerziehend",
    title: "Mental Load als Alleinerziehende reduzieren",
    topic: "Mental Load",
    description:
      "Wie du ohne zweite Person im Haushalt Entlastung organisierst. Mit einem Plan für Ausfälle und zwei konkreten Bitten zum Kopieren.",
    updated: "2026-12-31",
    answer:
      "Wenn du allein für den Alltag zuständig bist, fang mit einem wiederkehrenden Engpass an. Entscheide, was ausfallen darf, was eine andere Person komplett übernehmen kann und was du für den Notfall vorbereitest.",
    sections: [
      {
        id: "engpass",
        title: "Was kostet dich jeden Dienstag Kraft?",
        body: `Stell dir vor, du hast um 16 Uhr Feierabend. Um 16.15 Uhr schließt die Betreuung. Die Fahrt dauert im besten Fall zwölf Minuten. Der Stress beginnt schon beim Blick in den Kalender am Montag. Ein zusätzlicher Handywecker schafft hier wenig Spielraum.

Markiere im [Wochenplan](/ratgeber/wochenplan-familie#helfer) zuerst die Termine mit einer festen Grenze. Setze einen Stern an die Stelle, an der schon fünf Minuten Verspätung den Rest des Tages kippen.

Die Kita kündigt eine Schließwoche an? Im [Familienkalender für fünf Schließtage](/ratgeber/familienkalender-organisieren#schliesstage) siehst du, wie Sam die zwei Lücken im Frühdienst entdeckt und mit etwas Zeit für die Übergabe um Hilfe bittet.`,
      },
      {
        id: "bitte",
        title: "Wie bitte ich um Hilfe, ohne jedes Mal neu zu verhandeln?",
        body: `**Für eine regelmäßige Zusage**
„Könntest du Lea an den nächsten drei Dienstagen abholen und bis 17 Uhr bei dir behalten? Ich kläre die Abholerlaubnis. Sag mir bitte bis Freitag, welche Termine für dich passen.“

**Für eine einzelne Entlastung**
„Kannst du beim nächsten Einkauf die Sachen auf dieser Liste mitbringen und vor die Tür stellen? Ich überweise dir den Betrag am Abend.“

Die Zusage gehört in den Kalender. Kläre mit der Einrichtung, wer das Kind abholen darf. Vereinbare vorher, bis wann du von einer Absage erfahren musst.

Oma kann bis 17 Uhr aufpassen, aber nach deiner Schicht bist du erst um 17:15 Uhr da? Im [Beispiel für die Betreuung durch Großeltern](/ratgeber/notfallordner-familie#ausnahme) findest du eine Nachricht für genau diese Viertelstunde.`,
      },
      {
        id: "ohne-hilfe",
        title: "Was geht, wenn niemand einspringen kann?",
        body: `Streich für eine Woche eine Entscheidung pro Tag. Lege zum Beispiel ein Standardabendessen für späte Tage fest. Lass die Sporttasche fertig gepackt und ersetze nur die benutzten Teile. Frag die Betreuung nach ihrem Ablauf bei Verspätungen, bevor er akut wird.

Schau am Freitag auf genau einen Punkt zurück. Musstest du diese Woche weniger nachfragen? Wenn die Lösung mehr Abstimmung kostet als zuvor, ändere sie.`,
      },
    ],
    sources: [care],
    related: [
      "mental-load-familie",
      "notfallordner-familie",
      "wochenplan-familie",
    ],
  },
  {
    slug: "wechselmodell-uebergabe",
    title: "Wechselmodell mit Kindern – Checkliste für die Übergabe",
    topic: "Zwei Haushalte",
    description:
      "Schulsachen, Arzttermine und Rückmeldungen zwischen zwei Haushalten koordinieren. Eine kurze Übergabenachricht zum Kopieren.",
    updated: "2026-12-26",
    answer:
      "Für die Übergabe zwischen zwei Haushalten reichen oft drei Angaben pro offenem Punkt. Was hat sich geändert, wer kümmert sich und bis wann braucht es eine Antwort? Erwachsene klären diese Fragen direkt miteinander.",
    sections: [
      {
        id: "packen",
        title: "Was wechselt mit dem Kind den Haushalt?",
        body: `Legt für einen Probelauf zwei Körbe bereit. In den ersten kommen Dinge, die mitreisen müssen, etwa Schulhefte, Brille und das liebste Kuscheltier. In den zweiten kommen Dinge, die fehlen würden, aber doppelt vorhanden sein könnten. Prüft nach zwei Wechseln, ob sich eine zweite Ausstattung wirklich lohnt.

| Bereich | Vor der Abfahrt | Wer klärt Lücken? |
| --- | --- | --- |
| Schule | Hefte nach Stundenplan | Abgebender Haushalt |
| Sport | Trikot gewaschen? | Person mit dem nächsten Training |
| Post | Original nötig? | Person mit der Rückgabefrist |`,
      },
      {
        id: "nachricht",
        title: "Wie sieht eine kurze Übergabe aus?",
        body: `**Vorlage für Freitag**

- Erledigt – die Einverständniserklärung ist abgegeben.
- Offen – bis Montag fehlt der Beitrag für den Ausflug. Übernimmst du die Zahlung und gibst mir kurz Bescheid?
- Geändert – Training am Mittwoch beginnt erst um 17 Uhr. Ich habe den Kalendereintrag geändert.
- Tasche – das Lesebuch ist im vorderen Fach.

Löscht Punkte ohne Neuigkeiten. Wartet bei dringenden Änderungen auf eine ausdrückliche Bestätigung und nutzt gegebenenfalls den vereinbarten Ersatzweg.`,
      },
      {
        id: "zugriff",
        title: "Was gehört in den gemeinsamen Kalender?",
        body: `Teilt nur Termine, die für beide Haushalte wichtig sind. Ein Eintrag „Abholung 14 Uhr am Seitentor, Kim fährt“ reicht oft. Private Unterlagen und vertrauliche Details bleiben außerhalb des gemeinsamen Kalenders. Prüft getrennt, wer Termine bearbeiten kann und wer sie nur lesen soll.`,
      },
    ],
    sources: [calendar],
    related: [
      "familienkalender-organisieren",
      "kita-schulbriefe-organisieren",
      "mental-load-familie",
    ],
  },
  {
    slug: "familienrat-ablauf",
    helper: "council",
    title: "Familienrat in 15 Minuten – Ablauf und Vorlage",
    topic: "Mental Load",
    description:
      "Familienrat mit Kindern in 15 Minuten. Mit Fragen zum Vorlesen, einer PDF-Vorlage und einem interaktiven Rückblick. Wer denkt noch an den Turnbeutel?",
    updated: "2027-01-02",
    answer:
      "Im Familienrat erzählt ihr reihum, was diese Woche gut lief und wo es gehakt hat. Wählt eine Situation aus. Vereinbart, wer den ersten Schritt macht und was daran erinnert. Legt einen Termin für zwei Fragen fest. Was ging leichter? Wer musste noch mitdenken?",
    sections: [
      {
        id: "ablauf",
        title: "Wie läuft ein Familienrat mit Kindern ab?",
        body: `Legt einen Gegenstand aus dem Alltag in die Mitte, zum Beispiel den Turnbeutel. Wer mag, kann zeigen, malen oder erzählen. Wer gerade nichts sagen möchte, darf passen.

| Minuten | Frage zum Vorlesen | Ergebnis |
| --- | --- | --- |
| 0–3 | Was hat gut geklappt? | Das bleibt |
| 3–7 | Wo wurde es knapp? | Eine Szene |
| 7–12 | Was probieren wir aus? | Eine Änderung |
| 12–15 | Wer fängt an? Wann reden wir wieder? | Name und Termin |

Die 15 Minuten sind ein Vorschlag. Wenn die Zeit knapp wird, verschiebt ein zweites Thema auf den nächsten Familienrat. Für heute reicht eine Abmachung.`,
      },
      {
        id: "beispiel",
        title: "„Du trödelst immer“ – wie geht das konkreter?",
        body: `In diesem erfundenen Beispiel fehlen am Montag kurz vor dem Bus die Turnschuhe. Am Abend setzen sich Kim, Jo und ihr Kind Liv zusammen.

„Heute Morgen habe ich in drei Taschen gesucht“, sagt **Kim**. „Wo würdest du zuerst nachsehen?“

**Liv** zeigt auf den Haken neben dem Ranzen. „Da. Aber wenn die Jacke drüberhängt, sehe ich den Beutel gar nicht.“

„Welchen Haken willst du für den Beutel?“, fragt **Jo**. Liv wählt den niedrigen an der Tür und malt einen Turnschuh dafür.

**Die Abmachung bis Freitag** steht auf der Rückseite des Bildes. „Jo schaut nach dem Abendessen in den Stundenplan und prüft Änderungen der Schule. Ist morgen Sport, legt Jo die sauberen Sachen bereit. Liv packt den Beutel und hängt ihn an den Haken mit dem Bild. Freitag nach dem Essen schauen wir, wie es lief.“

„Und wer denkt daran, in den Plan zu schauen?“, fragt Kim. Jo übernimmt auch das. Beide prüfen gleich, ob Jo die neuen Mitteilungen selbst öffnen kann.`,
      },
      {
        id: "turnbeutel",
        title: "Wer denkt an den Turnbeutel? Fünf Tage zum Vergleichen",
        body: `Sport steht für Montag und Mittwoch im Plan. Am Donnerstag kündigt die Schule eine zusätzliche Sportstunde für Freitag an.

| Tag | Was passiert? | Wer denkt dran? |
| --- | --- | --- |
| Mo | Vor dem Bus suchen alle die Schuhe. | Kim fragt nach dem Beutel. |
| Di | Jo prüft den Plan für Mittwoch. Liv packt. | Kim fragt Jo nach dem Sport. |
| Mi | Liv nimmt den Beutel direkt mit. | Das Bild am Haken. |
| Do | Morgen ist zusätzlich Sport. Jo liest die Änderung und legt die Sachen hin. | Jo prüft wie vereinbart den Plan. |
| Fr | Liv nimmt den Beutel wieder mit. | Das Bild am Haken. |

Am Donnerstag packt Liv wieder selbst und bittet um Hilfe mit dem Knoten. Jo hilft. Das ist eine Bitte von Liv. Niemand musste Liv ans Packen erinnern.

**Für eure Notiz** reicht ein Satz pro Anlass. „Am ____ hat ____ den ersten Schritt gemacht. Daran erinnert hat ____. Morgens haben wir ____ gesucht.“ Wenn weder Sport noch Vorbereitung anstand, könnt ihr im Arbeitsblatt „Entfällt“ ankreuzen. Das zählt weder als Erfolg noch als Panne.`,
      },
      {
        id: "rueckblick",
        title: "Was ist am Freitag wirklich leichter geworden?",
        body: `**„Was hat dir geholfen?“** Liv will den Haken behalten. An beiden Sportmorgen nach dem Familienrat war der Beutel sofort da.

**„Wer hatte es noch im Kopf?“** „Ich habe beide Male die Sachen rausgelegt“, sagt Jo. „Dienstag habe ich dich noch gefragt“, erinnert sich Kim. „Donnerstag wollte ich schon wieder fragen.“ Genau das gehört zum Mental Load. Kim geht den Stundenplan im Kopf durch, auch wenn die Frage am Ende unausgesprochen bleibt.

**„Was lassen wir nächste Woche weg?“** „Ich schaue gleich beim Abräumen auf den Plan“, schlägt Jo vor. „Du kannst die Frage nach dem Sport weglassen. Wenn ich beim Nachsehen Hilfe brauche, melde ich mich.“ Liv möchte das Bild auch für die Schwimmtasche ausprobieren. Das besprechen alle erst nächste Woche.

Vergleicht im [Familienrat-Rückblick](#helfer) Dienstag und Donnerstag. An beiden Abenden ist der Beutel fertig. Welche Frage kann Kim beim nächsten Mal weglassen? Wählt dann „Unser Fall“ für eure eigene Abmachung.

Wenn bei euch nur ein Sporttag war, fragt nach genau diesem Morgen. Falls der Unterricht ausfiel, probiert die Abmachung am nächsten Sporttag aus. Ihr braucht keine Punkte für gutes oder schlechtes Verhalten.`,
      },
      {
        id: "vorlage",
        title: "Vorlage für euren Familienrat zum Abschreiben",
        body: `**Unser Versuch bis ____**

- Das möchten wir behalten ____
- Schwierig war für mich ____
- Unser Kind möchte ____ ausprobieren.
- Den Überblick behält ____. Der erste Schritt ist ____.
- Daran erinnert uns ____. Wenn das nicht klappt, hilft ____.
- Am ____ um ____ fragen wir, was leichter war und wer noch mitdenken musste.

**Wenn du allein mit deinem Kind planst**, kannst du den ersten Schritt an etwas hängen, das du sowieso tust. „Wenn ich die Brotdose öffne, prüfe ich den Plan für morgen. Du zeigst mir, wo du den Beutel gut siehst.“ „Konnten wir heute nach dem Frühstück gleich los?“, kannst du am Freitag fragen. Und für dich selbst überlegen, ob du abends noch einmal aufstehen und nachsehen musstest.

Passt die Aufgabe daran an, was euer Kind schon selbst tun möchte und kann. Die Verantwortung für die Betreuung bleibt bei den Erwachsenen. Wenn ihr unter Erwachsenen klären wollt, wer welche Aufgaben im Blick behält, hilft der [Mental-Load-Check](/ratgeber/mental-load-familie#helfer).`,
      },
    ],
    sources: [
      {
        title: "Bundeszentrale für politische Bildung · Sozialbericht 2024",
        url: "https://www.bpb.de/kurz-knapp/zahlen-und-fakten/sozialbericht-2024/553163/aufteilung-der-mentalen-arbeit-in-paarbeziehungen-in-deutschland/",
        note: "Wie Paare die Verteilung von Planung und Organisation unterschiedlich wahrnehmen. Das Beispiel und die Vorlage hat Ordilo entwickelt.",
      },
      {
        title: "§ 1626 Abs. 2 BGB · Beteiligung des Kindes",
        url: "https://www.gesetze-im-internet.de/bgb/__1626.html",
        note: "Einordnung zur wachsenden Selbstständigkeit des Kindes. Dauer und Ablauf des Familienrats sind ein Vorschlag.",
      },
    ],
    related: [
      "mental-load-familie",
      "haushaltsplan-familie",
      "kinder-haushalt-aufgaben",
    ],
  },
  {
    slug: "kinder-haushalt-aufgaben",
    title: "Kinder im Haushalt einbeziehen – Aufgaben zum Ausprobieren",
    topic: "Familienalltag",
    description:
      "Wie Kinder einen Teil des Haushalts selbst übernehmen können. Mit vier Aufgaben, sichtbaren Endpunkten und einer einfachen Wochenregel.",
    updated: "2027-01-01",
    answer:
      "Sucht eine ungefährliche Aufgabe aus, die das Kind schon teilweise beherrscht. Macht sie einmal zusammen und vereinbart ein sichtbares Ende. Richtet den Umfang danach, was das Kind heute sicher schafft.",
    sections: [
      {
        id: "aufgaben",
        title: "Womit können Kinder anfangen?",
        body: `| Aufgabe | So wird sie kleiner | Woran sieht man das Ende? |
| --- | --- | --- |
| Tisch decken | Nur Servietten verteilen | An jedem Platz liegt eine |
| Wäsche | Sockenpaare suchen | Paare liegen im Korb |
| Schulranzen | Leere Brotdose herausnehmen | Dose steht an der Spüle |
| Spielzeug | Nur Bausteine sammeln | Der Teppich ist frei |

Wählt eine Aufgabe in Reichweite. Lasst heiße Geräte, scharfe Messer, Reinigungsmittel und schwere Lasten bei Erwachsenen.`,
      },
      {
        id: "erinnern",
        title: "Wie klappt es ohne ständiges Erinnern?",
        body: `Verknüpft den Handgriff mit etwas, das schon passiert. Wenn der Ranzen an seinen Haken kommt, wandert die Brotdose zur Spüle. Ein Foto des Zielorts am Haken hilft Kindern, die noch nicht lesen.

Wenn die Dose am Freitag immer noch im Ranzen bleibt, geht den Weg zusammen. Vielleicht hängt der Ranzen zu hoch. Versetzt erst den Haken, bevor ihr eine weitere Erinnerungsregel ergänzt.`,
      },
      {
        id: "wechsel",
        title: "Wann ist Zeit für eine andere Aufgabe?",
        body: `Fragt beim [Familienrat](/ratgeber/familienrat-ablauf), was leicht war und wo jemand helfen musste. Das [Beispiel mit dem Turnbeutel](/ratgeber/familienrat-ablauf#turnbeutel) zeigt, wie ihr eine Bitte um Hilfe von einer Erinnerung unterscheidet. Ein Kind kann auch länger bei derselben Aufgabe bleiben. Wenn eine Schulwoche besonders voll ist, vereinbart eine Pause und setzt einen konkreten Neustart.`,
      },
    ],
    sources: [care],
    related: ["familienrat-ablauf", "putzplan-vorlage"],
  },
  {
    slug: "schulanfang-checkliste",
    helper: "school",
    title: "Checkliste zum Schulanfang – vor und nach der Einschulung",
    topic: "Kita und Schule",
    description:
      "Checkliste für den Schulstart mit Materialliste, Rücklaufzettel und Abholerlaubnis. So klärst du, wer dein Kind nach dem Unterricht betreut.",
    updated: "2026-12-29",
    answer:
      "Legt vor der Einschulung den Schulbrief, die Materialliste und die Unterlagen der Betreuung nebeneinander. Prüft für jeden Tag der ersten Woche, wer euer Kind nach Unterrichtsschluss übernimmt und wer es wo abholt. Schreibt bei jeder offenen Frage dazu, wer bis wann nachhakt.",
    sections: [
      {
        id: "vorher",
        title: "Was erledigen wir vor dem ersten Schultag?",
        body: `1. **Fristen prüfen.** Was muss unterschrieben zurück, an wen und auf welchem Weg? Eine abgegebene Anmeldung für die Betreuung allein sagt euch noch nicht, wann euer Kind dort starten kann.
2. **Material sortieren.** Legt die Liste der Schule neben die Sachen, die ihr schon habt. Markiert jeden Eintrag mit „vorhanden“, „noch besorgen“ oder „erst nachfragen“. Steht dort nur „Schreibheft“, fragt nach der Lineatur, also dem Muster der Schreiblinien. Ein Foto vom leeren Musterheft kann beim Einkauf helfen.
3. **Schulweg üben.** Geht den Hinweg zur üblichen Uhrzeit. Probiert auch den Weg vom Klassenraum oder Schultor zum vereinbarten Treffpunkt. Lasst euer Kind zeigen, wo es eine vertraute erwachsene Person um Hilfe bitten kann.
4. **Abholung klären.** Vergleicht die Einladung zur Feier mit dem Plan für die ersten Unterrichtstage. Fragt Schule und Betreuung, wie ihr eine weitere Abholperson angebt und wie ihr kurzfristige Änderungen meldet.

**Was kann warten?** Schreibt Fragen ohne Frist für den ersten Elternabend auf. Wer nach Unterrichtsschluss bei eurem Kind ist, klärt ihr vor dem ersten betroffenen Tag.`,
      },
      {
        id: "betreuung",
        title: "Wer übernimmt zwischen Unterricht und Betreuung?",
        body: `**Beispiel für den ersten Dienstag.** Im Schulbrief steht „Unterricht bis 11:30 Uhr“. Auf dem zweiten Blatt steht „Mittagessen um 12:15 Uhr“. Dazwischen liegen **45 Minuten**. Ob die Kinder in dieser Zeit schon betreut werden, geht aus dem Essensplan nicht hervor.

Im [Betreuungscheck](#helfer) könnt ihr jeden Schultag einzeln prüfen. Lasst das Feld fürs Mittagessen leer, wenn ihr die Uhrzeit noch nicht kennt. Für eine direkte Abholung tragt ihr bei Schulschluss und Abholung dieselbe Uhrzeit ein.

**So könnt ihr nachfragen**

„Am Dienstag endet der Unterricht um 11:30 Uhr. Auf dem Essensplan steht 12:15 Uhr. Wer übernimmt die Kinder um 11:30 Uhr und wo treffen sie sich? Gilt das schon in der ersten Woche? Falls wir selbst abholen müssen, wo sollen wir warten?“

**Wenn die Betreuung ab 11:30 Uhr bestätigt ist**, tragt die Übergabe und die spätere Abholung getrennt ein. Zum Beispiel „11:30 Uhr · Betreuung übernimmt am Klassenraum“ und „15 Uhr · Tante holt am Seiteneingang ab“.

**Wenn die Antwort fehlt**, ruft vor dem ersten Dienstag über den angegebenen Kontakt an. Klärt parallel, wer um 11:30 Uhr abholen könnte. Kann niemand kommen, sagt das der Schule frühzeitig und vereinbart mit ihr eine Lösung. Markiert die Übergabe auf eurem Zettel als offen, bis ihr wisst, wer das Kind tatsächlich übernimmt.

Die Verfahren unterscheiden sich. [Berlin](https://www.berlin.de/sen/bildung/schule/bildungswege/grundschule/anmeldung/) beschreibt für den Hort Antrag, Bescheid und Vertrag. [Nordrhein-Westfalen](https://www.schulministerium.nrw/ganztags-und-betreuungsangebote) unterscheidet unter anderem offene Ganztagsschule und Übermittagsbetreuung. Für euren Dienstag zählen die konkreten Absprachen mit Schule und Betreuung.`,
      },
      {
        id: "ruecklaufzettel",
        title: "Wie hilft ein Rücklaufzettel beim Schulstart?",
        body: `Nehmt ein Blatt für eure eigenen Notizen. Es ersetzt kein Formular der Schule. Wer einen Punkt übernimmt, kümmert sich auch um die Antwort. Notiert gleich, was ihr tut, falls die Antwort ausbleibt.

**Eine Zeile zum Kopieren**

**Was fehlt?** ____ · **Wer kümmert sich?** ____ · **Bis wann?** ____ · **Was ist bestätigt?** ____ · **Falls offen** ____

**Drei Beispiele aus der Woche vor Schulbeginn**

- **Materialliste.** Sam fragt bis Mittwoch nach der Lineatur. Sobald der Hefttyp feststeht, besorgt Sam das Heft und legt es in den Ranzen.
- **Betreuungsbeginn.** Jo fragt am Mittwoch nach der Übergabe um 11:30 Uhr. Steht am Donnerstag noch „angefragt“ auf dem Zettel, ruft Jo am Freitagvormittag an und notiert die Antwort.
- **Abholerlaubnis.** Sam gibt den geforderten Abschnitt bis Donnerstag zurück. Die Tante hat für Dienstag um 15 Uhr zugesagt. Sam klärt mit der Betreuung, ob die Tante dort schon als Abholperson eingetragen ist und was sie mitbringen muss.

**Wenn du allein planst und im Frühdienst bist**, sichere zuerst die Abholung ab. So kannst du eine vertraute Person fragen.

„Kannst du am Dienstag um 11:30 Uhr am Schultor sein und bis 13 Uhr übernehmen, falls die Betreuung später beginnt? Bitte sag mir bis Donnerstagabend Bescheid. Ich kläre mit der Schule, ob du abholen darfst, und melde mich Freitag noch einmal.“

Kläre auch, wer ab 13 Uhr übernimmt. Wenn du bis 13 Uhr arbeitest, rechne deinen Weg bis zum Treffpunkt dazu.`,
      },
      {
        id: "tag",
        title: "Was packen wir am Vorabend?",
        body: `Legt Einladung, die ausdrücklich erbetenen Schulsachen und bei Bedarf ein Getränk bereit. Besprecht mit dem Kind, wer es nach der Feier erwartet. Für ein Foto reicht ein verabredeter Zeitpunkt. Klärt die Regeln der Schule, bevor andere Kinder mit aufs Bild kommen.

**Zettel an der Tür**

Treffpunkt ____ · Abfahrt ____ · Abholung durch ____ · Ersatz ____`,
      },
      {
        id: "woche",
        title: "Was ist nach dem ersten Freitag noch offen?",
        body: `Legt den Plan der ersten Woche neben den regulären Stundenplan. Übertragt nur die bestätigten Zeiten in den [Wochenplan](/ratgeber/wochenplan-familie#helfer). Prüft besonders Tage mit früherem Unterrichtsschluss. Welche Sachen bleiben in der Schule? Wer schaut in die Postmappe und kümmert sich um den nächsten [Elternbrief](/ratgeber/kita-schulbriefe-organisieren#vier-fragen)?

**Wenn ihr Ordilo schon über WhatsApp nutzt**, zeigt „Zielvorlagen“ die verfügbaren Checklisten. Habt ihr bereits ein Ziel für die Einschulung, findet ihr seine Nummer mit „Meine Ziele“. Für Ziel 1 zeigt „Ziel 1 Vorlage Einschulung“ eine Vorschau. Ersetzt die 1 durch eure Zielnummer. Für die Vorschau braucht ihr weder den Schulbrief noch den Namen des Kindes.`,
      },
    ],
    sources: [
      {
        title:
          "Berliner Senatsverwaltung für Bildung, Jugend und Familie · Anmeldung zum Schulanfang",
        url: "https://www.berlin.de/sen/bildung/schule/bildungswege/grundschule/anmeldung/",
        note: "Regionaler Ablauf für die ergänzende Förderung und Betreuung in Berlin. Für andere Orte gelten die Hinweise vor Ort.",
      },
      {
        title: "Schulministerium NRW · Ganztags- und Betreuungsangebote",
        url: "https://www.schulministerium.nrw/ganztags-und-betreuungsangebote",
        note: "Überblick über Betreuungsformen in Nordrhein-Westfalen. Der Dienstag mit seinen Uhrzeiten und alle Textvorlagen sind erfundene Beispiele von Ordilo.",
      },
      school,
    ],
    related: [
      "kita-schulbriefe-organisieren",
      "wochenplan-familie",
      "wechselmodell-uebergabe",
    ],
  },
  {
    slug: "nach-geburt-unterlagen",
    title: "Nach der Geburt – welche Unterlagen braucht ihr?",
    topic: "Eltern werden",
    description:
      "Eine Ablage für Standesamt, Krankenkasse, Eltern- und Kindergeld. So behaltet ihr Anträge und fehlende Nachweise im Blick.",
    updated: "2026-12-26",
    answer:
      "Legt für jedes Anliegen einen eigenen Umschlag oder Ordner an. Beginnt mit der Geburtsanzeige und den Urkunden. Klärt parallel mit der Krankenkasse die Versicherung des Kindes. Die zuständigen Stellen sagen euch, welche Nachweise im Einzelfall nötig sind.",
    sections: [
      {
        id: "stellen",
        title: "Welche Stelle braucht welche Informationen?",
        body: `| Stelle | Was ihr bereitlegen könnt | Was ihr erfragen solltet |
| --- | --- | --- |
| Standesamt am Geburtsort | Ausweise und Urkunden der Eltern | Was übermittelt die Klinik und was fehlt noch? |
| Krankenversicherung | Versicherungsdaten der Eltern | Welcher Antrag und welcher Nachweis passen? |
| Elterngeldstelle | Geburtsnachweis, Einkommensunterlagen | Welche Monate und zusätzlichen Bescheinigungen zählen? |
| Familienkasse | Steuer-IDs, soweit schon da | Was könnt ihr online nachreichen? |

Die Liste ist eine Vorbereitung. Familienstand, Versicherungsart und Erwerbstätigkeit verändern die Anforderungen. Prüft die Fristen direkt bei der jeweiligen Stelle, auch wenn euch noch ein Papier fehlt.`,
      },
      {
        id: "post",
        title: "Wie verhindern wir doppelte Anträge?",
        body: `Klebt einen Laufzettel auf den Ordner. Tragt nach jedem Versand Datum, Versandweg und Eingangsnachweis ein. Legt für die nächste Nachfrage einen Termin fest. Unterscheidet „gesendet“ und „bewilligt“.

**Beispiel**
Krankenkasse · online eingereicht am ____ · Eingangsbestätigung im Ordner ____ · Rückfrage durch ____ am ____`,
      },
      {
        id: "teilen",
        title: "Was können andere übernehmen?",
        body: `Eine Vertrauensperson kann Unterlagen sortieren, einen Brief einwerfen oder Essen vorbeibringen. Prüft vor einer Vertretung, ob eine Vollmacht nötig ist. Verschickt Ausweise und Steuer-IDs nicht im Gruppenchat. Wenn die ersten [Bescheide](/ratgeber/kindergeld-elterngeld-bescheid-verstehen) eintreffen, vergleicht Zeitraum und Angaben mit eurem Antrag.`,
      },
    ],
    sources: [portal],
    related: [
      "kindergeld-elterngeld-bescheid-verstehen",
      "notfallordner-familie",
    ],
  },
  {
    slug: "notfallordner-familie",
    title: "Notfallordner für Familien – Checkliste als PDF",
    topic: "Vorsorge",
    description:
      "Kostenlose Notfallmappe für Familien mit Checkliste für Pflege und Dokumente. Kita-Abholung mit den Großeltern planen und im Zeitcheck Lücken nach der Schicht erkennen.",
    updated: "2026-12-30",
    answer:
      "In den Notfallordner gehören erreichbare Kontaktpersonen, Absprachen zur Betreuung und die Ablageorte wichtiger Unterlagen und Vollmachten. Wenn die Großeltern euer Kind abholen, notiert auch, wer danach wann übernimmt. Vermerkt bei einer Ausnahme, für welchen Tag sie gilt und wer zugesagt hat.",
    sections: [
      {
        id: "stunden",
        title: "Was braucht jemand heute Nachmittag?",
        body: `Stell dir vor, du kannst heute niemanden abholen. Eine vertraute Person steht in deiner Küche. Kann sie ohne dein Handy herausfinden, wann die Betreuung endet, wer abholen darf und wo der Schlüssel liegt?

Schreib die Antworten auf die erste Seite. Falls sich ein Ablauf je nach Wochentag ändert, markiere die Ausnahme deutlich. Hinterlege die fertig ausgefüllte Seite geschützt und teile den Ort nur mit berechtigten Personen.`,
      },
      {
        id: "grosseltern",
        title: "Was klären wir vor dem ersten Nachmittag bei den Großeltern?",
        body: `„Oma holt dienstags ab.“ Bis wann hat sie Zeit? Und wann schafft ihr es nach der Arbeit zu ihr? **Vereinbart beide Übergaben.** Wer holt das Kind wo ab und wer übernimmt es danach zu welcher Uhrzeit?

1. **In der Kita.** Fragt nach, wie ihr Oma oder Opa als Abholperson angebt, wie ihr Änderungen meldet und was die Person mitbringen soll. Die [DGUV erklärt die Übergabe](https://www.kinderkinder.dguv.de/aufsichtspflicht/) an eine abholberechtigte Person. Euer Zettel für zu Hause ersetzt keine Abholerlaubnis.
2. **Mit den Großeltern.** Geht den Weg einmal zusammen. Zeigt den Treffpunkt und vereinbart, wen Oma anruft, wenn sie euch nicht erreicht. Probiert den Ablauf erst einmal aus, bevor ihr euch auf jeden Dienstag festlegt.
3. **Mit dem Kind.** Sagt vorher, wer kommt und wie es weitergeht. Zum Beispiel „Oma holt dich nach dem Essen ab. Ich komme nach der Arbeit zu euch.“ Wenn der Plan sich ändert, erklärt ihr Erwachsenen das selbst.

**Was muss gleich bleiben?** Der [Bayerische Erziehungsratgeber](https://www.baer.bayern.de/elternbriefe-medienbriefe/elternbriefe/ausgabe-17/beitrag/grosseltern.php) empfiehlt, Wichtiges abzusprechen und den Großeltern Spielraum zu lassen. Wenn der Treffpunkt und die Rückkehr feststehen, können Oma und Kind selbst entscheiden, ob sie lieber vorlesen oder bauen.`,
      },
      {
        id: "ausnahme",
        title: "Wie überbrücke ich 15 Minuten nach der Schicht?",
        body: `**Beispiel für drei Dienstage im Januar 2027.** Du erziehst allein. Oma holt dein Kind jeweils um 15:30 Uhr aus der Kita ab. Normalerweise übernimmst du um 17 Uhr bei ihr. Am 19. Januar endet deine Schicht erst um 16:45 Uhr. Mit 30 Minuten Fahrt bist du frühestens um 17:15 Uhr da. Oma muss um 17 Uhr los.

Wie viel Zeit fehlt dir? Rechne mit deinem eigenen Heimweg im [Zeitcheck für die Übergabe](#zeitcheck).

**Die Bitte zum Kopieren** · Jo ist eine vertraute Person, die dein Kind gut kennt.

„Jo, kannst du einmalig am Dienstag, 19. Januar, um 16:50 Uhr zu Oma kommen und dort bis 17:30 Uhr auf mein Kind aufpassen? Ich bin voraussichtlich um 17:15 Uhr da. Oma ist einverstanden. Bitte sag mir bis Freitag, 15. Januar, um 12 Uhr Bescheid.“

Warum schon um 16:50 Uhr? Dann können Oma und Jo sich in Ruhe absprechen. Die Zusage bis 17:30 Uhr lässt dir für den Heimweg 15 Minuten Luft.

**So sieht der Plan nach der Zusage aus**

- **12. Januar** · Oma holt um 15:30 Uhr ab. Du übernimmst um 17 Uhr bei ihr.
- **Nur am 19. Januar** · Oma holt wie gewohnt ab. Jo übernimmt um 16:50 Uhr bei Oma. Du löst Jo dort gegen 17:15 Uhr ab.
- **26. Januar** · Wieder der normale Dienstag. Du übernimmst um 17 Uhr bei Oma.

**Wenn die Zusage fehlt**, bleibt der 19. Januar offen. Ruf Jo zur vereinbarten Frist an. Kann Jo nicht, frag frühzeitig nach einem Schichttausch oder einer anderen vertrauten Person. Ändert sich auch die Abholung aus der Kita, kläre das vorher mit der Einrichtung. Gib allen Bescheid, sobald der neue Ablauf feststeht.

**Wenn du dich unterwegs verspätest**, ruf Jo an, sobald du es absehen kannst. Klärt direkt, wer beim Kind bleibt, bis du da bist. Eine Nachricht ohne Antwort ist keine Zusage.

**So denkst du ans Nachfragen.** Schreib am Freitagmorgen im verbundenen WhatsApp-Chat an Ordilo „Erinnere mich heute um 12 Uhr daran, die Vertretung zu klären.“ Prüfe die Uhrzeit und bestätige mit „Ja, erinner mich“. Eine [Erinnerung in WhatsApp](/ratgeber/whatsapp-erinnerung-einstellen#beispiele) kannst du bis zu 23 Stunden im Voraus einstellen. Sie geht an dich. Jo musst du selbst fragen.`,
      },
      {
        id: "zeitcheck",
        title: "Reicht die Betreuung bis nach meiner Schicht?",
        body: `Rechne zum Schichtende die Zeit bis zum Treffpunkt dazu. Ist deine Ankunft später als das Betreuungsende, braucht ihr für die Zeit dazwischen eine feste Zusage.

**Eine Variante zum [Dienstag mit Oma](#ausnahme)** · Jo kann nur von 17:05 bis 17:10 Uhr. Dann bleiben von 17:00 bis 17:05 Uhr und von 17:10 bis 17:15 Uhr je fünf Minuten offen. Probiere die beiden Zeiten im Check aus und hake die Zusage an.`,
      },
      {
        id: "aktuell",
        title: "Wie verhindern wir, dass die Ausnahme nächste Woche noch gilt?",
        body: `Ändert im [Wochenplan](/ratgeber/wochenplan-familie#helfer) nur den betreffenden Termin. Legt bei der ersten Absprache fest, wer die Antwort einholt, das Blatt austauscht und alle Beteiligten informiert. Im Beispiel gibst du Oma nach der Zusage direkt Bescheid.

„Jo kommt am 19. Januar um 16:50 Uhr zu dir. Du kannst um 17 Uhr los. Am 26. Januar komme ich wieder selbst um 17 Uhr.“

Deinem Kind kannst du sagen „Oma holt dich wie immer ab. Diesmal kommt Jo zu euch und bleibt bei dir, bis ich da bin.“

**Für den Notfallordner zum Abschreiben**

- Stand vom ____ · Geändert von ____
- Üblich am ____ · Abholung um ____ bei ____ durch ____
- Danach übernimmt ____ um ____ bei ____
- Nur am ____ gilt stattdessen ____
- Bestätigt von ____ · Noch offen ____ · Es fragt ____ bis ____ nach
- Ab ____ gilt wieder ____

Gebt den Großeltern nur die Angaben für ihren Nachmittag. Legt die Telefonnummern der vereinbarten Kontakte geschützt dazu. Wählt in der [Notfallmappe zum Ausdrucken](#helfer) „Kinder“ aus, wenn ihr Platz für die Abholberechtigten braucht.`,
      },
      {
        id: "unterlagen",
        title: "Welche Angaben gehören auf die zweite Seite?",
        body: `| Bereich | Eintrag |
| --- | --- |
| Gesundheit | Praxis und Fundort des aktuellen Medikamentenplans |
| Wohnung | Hausverwaltung und zuständige Kontaktperson |
| Verträge | Fundort der Übersicht und Versicherungskontakt |
| Vertretung | Welche Vollmacht liegt wo im Original? |

Die Mappe erteilt keine Vollmacht. Klärt mit der jeweiligen Stelle, was sie anerkennt. PINs und Passwörter gehören nicht in eine frei zugängliche Liste.`,
      },
      {
        id: "probe",
        title: "Wie testen wir die Mappe?",
        body: `Lasst die Vertrauensperson eine Angabe suchen, ohne Tipps zu geben. Schreibt unklare Kürzel aus. Vermerkt oben das Prüfdatum und vereinbart, wer nach Umzug, Schulwechsel oder einer neuen Telefonnummer alle Kopien ersetzt. Vernichtet überholte Blätter mit persönlichen Daten sicher.`,
      },
    ],
    sources: [
      {
        title: "DGUV · KinderKinder · Aufsichtspflicht in der Kita",
        url: "https://www.kinderkinder.dguv.de/aufsichtspflicht/",
        note: "Übergabe an eine abholberechtigte Person. Fragt eure Kita, wie ihr die Berechtigung dort hinterlegt.",
      },
      {
        title: "Bayerischer Erziehungsratgeber · Elternbrief 17 · Großeltern",
        url: "https://www.baer.bayern.de/elternbriefe-medienbriefe/elternbriefe/ausgabe-17/beitrag/grosseltern.php",
        note: "Absprachen und Freiraum bei den Großeltern. Die Dienstage, Uhrzeiten und Texte zum Kopieren sind Beispiele von Ordilo.",
      },
      reminder,
      justice,
    ],
    related: [
      "originale-aufbewahren",
      "mental-load-alleinerziehend",
      "papierkram-organisieren-familie",
    ],
    helper: "emergency",
  },
  {
    slug: "einkaufsliste-whatsapp",
    title: "Gemeinsame Einkaufsliste in WhatsApp führen",
    topic: "Familienalltag",
    description:
      "Eine Einkaufsliste für zwei Personen im Chat. Mit kopierbarer Vorlage, Mengen, Ersatzprodukten und einer Regel für parallele Einkäufe.",
    updated: "2026-12-26",
    answer:
      "Nutzt eine einzige aktuelle Nachricht mit Mengen und Zuständigkeiten. Wer losgeht, schreibt kurz, welchen Laden er übernimmt. Nach dem Einkauf bleiben nur die fehlenden Artikel in der nächsten Nachricht stehen.",
    sections: [
      {
        id: "vorlage",
        title: "Was schreibe ich in den Familienchat?",
        body: `**Einkauf Donnerstag · Stand 16 Uhr**

- Markt · Jo übernimmt · 4 Äpfel, 1 Gurke
- Supermarkt · Sam übernimmt · 2 Liter Haferdrink, 1 Brot
- Falls ausverkauft · statt Brot 5 Brötchen
- Offen · Wer kommt an der Drogerie vorbei?

Kopiert die Vorlage und ersetzt Mengen und Namen. Nennt auch, wann die Sachen gebraucht werden. „Brot für morgen früh“ lässt mehr Spielraum als „Brot fürs Abendessen heute“.`,
      },
      {
        id: "parallel",
        title: "Wie vermeiden wir doppelte Einkäufe?",
        body: `Im Beispiel geht Jo schon um 16.10 Uhr los. Sam merkt erst danach, dass Milch fehlt. Sam antwortet auf die aktuelle Liste mit „Ich nehme noch Milch mit“. Damit muss Jo unterwegs keine neue Fassung suchen.

Wenn ihr euch aufteilt, schickt nur eine Person am Ende die neue Liste. Ein fehlender Artikel wandert ausdrücklich auf die Liste für morgen. Ein einzelner Daumen nach oben ist für die anderen oft unklar.`,
      },
      {
        id: "vorrat",
        title: "Wer merkt, dass etwas fehlt?",
        body: `Legt für häufige Käufe einen Auslöser fest. Wer die letzte Packung öffnet, setzt den Artikel mit Menge auf die Liste. Wechselt nach einer Woche die Verantwortung für den Vorratscheck. Wenn euch viele Änderungen durcheinanderbringen, probiert eine geteilte Liste mit abhakbaren Einträgen aus.`,
      },
    ],
    sources: [household],
    related: [
      "haushaltsplan-familie",
      "familienorganisation-whatsapp",
      "mental-load-familie",
    ],
  },
  {
    slug: "familienkalender-apps-vergleich",
    title: "Familienkalender-Apps im Vergleich – welche passt?",
    topic: "Gemeinsame Termine",
    description:
      "Google Kalender, Apple Kalender und ein Chat-Assistent im Vergleich. Drei Alltagstests für geteilte Termine und kurzfristige Änderungen.",
    updated: "2026-12-26",
    answer:
      "Wenn alle ein Google-Konto verwenden, ist ein gemeinsamer Google-Kalender ein guter Startpunkt. Bei einer Familie mit iCloud kann ein geteilter iCloud-Kalender passen. Für Rückfragen zum Elternbrief braucht ihr zusätzlich Zugriff auf den Brief.",
    sections: [
      {
        id: "vergleich",
        title: "Was unterscheidet die Lösungen?",
        body: `| Lösung | Wofür sie sich eignet | Was ihr vorher prüft |
| --- | --- | --- |
| Google Kalender | Gemeinsame Termine in der Google-Familiengruppe | Wer ist Mitglied und darf Termine ändern? |
| Apple Kalender mit iCloud | Einen Kalender gezielt mit weiteren Personen teilen | Haben die Beteiligten iCloud und die passenden Rechte? |
| Ordilo | Rückfragen zu freigegebenen Unterlagen und kurze Erinnerungen im Chat | Ist die Verbindung eingerichtet und der Brief verfügbar? |

Wir bieten Ordilo selbst an. Dieser Vergleich beruht auf den verlinkten Anleitungen und einem eigenen Beispiel. Er enthält keine gemessenen Testergebnisse.`,
      },
      {
        id: "probe",
        title: "Wie testet ihr das vor dem Umstieg?",
        body: `1. Erstellt einen fiktiven Termin „Abholung am Tor, Mittwoch 16 Uhr“. Prüft auf dem zweiten Gerät, ob Ort und Zuständigkeit sichtbar sind.
2. Ändert dort die Uhrzeit auf 15.30 Uhr. Findet die erste Person die Änderung, ohne den Chat zu durchsuchen?
3. Lasst die Person mit den geringsten Rechten versuchen, den Termin zu bearbeiten. Passt das Ergebnis zur Absprache?

Nutzt Testdaten und löscht den Termin anschließend. Prüft Benachrichtigungen getrennt auf jedem Gerät.`,
      },
      {
        id: "auswahl",
        title: "Was gilt bei getrennten Haushalten?",
        body: `Teilt einen eigenen Kalender nur für die gemeinsamen Kindertermine. Schaut vor einer Einladung nach, welche früheren Einträge darin stehen. Gebt keine privaten Kalender öffentlich frei. Für Änderungen am selben Tag hilft eine kurze Rückbestätigung, wie in unserer [Übergabe-Checkliste](/ratgeber/wechselmodell-uebergabe).`,
      },
    ],
    sources: [calendar, apple, access],
    related: [
      "familienkalender-organisieren",
      "familienkalender-oder-ki-assistent",
      "wechselmodell-uebergabe",
    ],
  },
  {
    slug: "sprachnachricht-aufgabe",
    title: "Aus einer Sprachnachricht eine Aufgabe machen",
    topic: "WhatsApp",
    description:
      "So wird aus einer gesprochenen Notiz eine klare Aufgabe mit Termin. Mit Beispielen für WhatsApp und einem Check für falsch erkannte Uhrzeiten.",
    updated: "2026-12-26",
    answer:
      "Sprich pro Nachricht eine Handlung mit Termin ein. Prüfe danach, was der Assistent verstanden hat, und bestätige erst dann die Erinnerung. Eine Bitte an jemand anderen braucht zusätzlich dessen Zusage.",
    sections: [
      {
        id: "sprechen",
        title: "Welche Formulierung ist eindeutig?",
        body: `„Denk nachher an die Sachen“ lässt gleich zwei Fragen offen. Was gehört dazu und wann ist nachher? Probier im verbundenen Ordilo-Chat zuerst eine harmlose kurze Notiz.

**Beispiel zum Einsprechen**
„Erinnere mich in 30 Minuten an die Sporttasche.“

Kontrolliere in der Vorschau den Text und die Uhrzeit. Steht dort „Sprachkurs“ statt „Sporttasche“, verwirf den Vorschlag und tippe die kurze Nachricht neu.`,
      },
      {
        id: "trennen",
        title: "Was mache ich mit einer längeren Nachricht?",
        body: `In einer Nachricht heißt es „Am Freitag fällt Training aus, bring bitte heute das Trikot zurück und frag morgen nach dem Ersatztermin“. Daraus werden drei verschiedene Dinge.

- Training am Freitag im Kalender korrigieren.
- Für heute eine Erinnerung zur Rückgabe anlegen.
- Für morgen die Rückfrage mit einer zuständigen Person vereinbaren.

Eine einzelne Ordilo-Erinnerung im Chat ist bis zu 23 Stunden im Voraus möglich. Nutze für spätere Termine euren Kalender.`,
      },
      {
        id: "privat",
        title: "Kann ich eine fremde Sprachnachricht weiterleiten?",
        body: `Fasse den eigenen Auftrag mit eigenen Worten zusammen. Stimme, Namen und private Details anderer bleiben so aus der Anfrage heraus. Prüfe vor dem ersten Versuch die [WhatsApp-Freigaben](/ratgeber/whatsapp-familienassistent-einrichten). Eine Erinnerung an dich ist noch keine Nachricht an die Person, die das Trikot abholen soll.`,
      },
    ],
    sources: [access, privacy, reminder],
    related: [
      "whatsapp-erinnerung-einstellen",
      "familienorganisation-whatsapp",
    ],
  },
  {
    slug: "brief-mit-ki-verstehen",
    title: "Briefe mit KI verstehen – was muss ich jetzt tun?",
    topic: "Brief verstehen",
    description:
      "Drei Musterbriefe zum Ausprobieren. Mit einer Frage zum Kopieren und einer Liste für die Kontrolle von Datum, Betrag und nächstem Schritt.",
    updated: "2026-12-26",
    answer:
      "Bitte die KI um eine kurze Erklärung mit Fundstellen. Vergleiche jede Frist, den geforderten Betrag und den Empfänger mit dem Original. Frage ausdrücklich, welche Angaben fehlen.",
    sections: [
      {
        id: "frage",
        title: "Wie formuliere ich die Frage?",
        body: `**Zum Kopieren**

> Erkläre mir den Brief in einfachen Worten. Wer will was von mir? Trenne feste Termine von Fristen. Nenne zu jeder Handlung das genaue Zitat und die Seite. Welche Information fehlt? Wenn du etwas nicht lesen kannst, lass die Angabe offen.

Prüfe vorher, ob du das Dokument verarbeiten lassen darfst. Schwärze unnötige Angaben dauerhaft und prüfe, ob sie auch beim Kopieren des Textes verschwunden sind. In Ordilo setzt die KI-Verarbeitung eine Einwilligung voraus. Dabei können Daten auch in den USA verarbeitet werden.`,
      },
      {
        id: "gegenprobe",
        title: "Wie erkenne ich einen falschen Schluss?",
        body: `Ein erfundener Brief nennt eine Kursgebühr von 80 Euro und weiter unten „bereits bezahlt 30 Euro“. Die Antwort „Überweise 80 Euro“ übersieht die zweite Zeile. Suche im Original nach „Restbetrag“, „Fälligkeit“ und „Lastschrift“. Bei unklarer Forderung frage über einen bekannten Kontaktweg nach.

Ist ein Schreiben ein Bescheid, lies zusätzlich die Rechtsbehelfsbelehrung. Lass unklare rechtliche Fristen rechtzeitig fachlich prüfen.`,
      },
      {
        id: "danach",
        title: "Wann ist der Brief erledigt?",
        body: `Notiere die Handlung mit einer zuständigen Person. Lege eine Kopie der Antwort und den Versandnachweis zum Brief. Wenn eine Bestätigung aussteht, trage einen Termin zur Nachfrage ein. Für längere Anlagen hilft die [PDF-Prüfliste](/ratgeber/pdf-mit-ki-zusammenfassen).`,
      },
    ],
    sources: [help, privacy],
    related: [
      "pdf-mit-ki-zusammenfassen",
      "mahnung-erhalten-was-tun",
      "kita-schulbriefe-organisieren",
    ],
    helper: "letter",
  },
  {
    slug: "pdf-mit-ki-zusammenfassen",
    title: "PDF mit KI zusammenfassen und Fundstellen prüfen",
    topic: "Dokumente",
    description:
      "Mehrseitige PDFs mit Anhängen zusammenfassen. Mit einem kopierbaren Auftrag und einer Gegenprobe für Tabellen, Scans und Fußnoten.",
    updated: "2026-12-26",
    answer:
      "Prüfe vor der Zusammenfassung, ob alle Seiten lesbar sind. Lass das PDF abschnittsweise mit Zitaten auswerten. Vergleiche anschließend mindestens eine Zahl, eine Ausnahme und den letzten Anhang mit dem Original.",
    sections: [
      {
        id: "eingang",
        title: "Warum fehlt die letzte Seite in der Antwort?",
        body: `Öffne das PDF selbst. Stimmen Seitenzahl und Inhaltsverzeichnis überein? Kannst du ein einzelnes Wort markieren? Ein Scan kann nur aus Bildern bestehen. Je nach Werkzeug und Tarif werden diese unterschiedlich verarbeitet.

Prüfe vor dem Upload Berechtigung und Datenschutz. Für eine erste Probe genügt ein selbst geschriebener Text mit einem erfundenen Preis und einer Änderung auf Seite zwei.`,
      },
      {
        id: "auftrag",
        title: "Wie fasse ich ein langes PDF zusammen?",
        body: `> Liste zuerst die erkennbaren Überschriften und Anhänge auf. Schreibe pro Abschnitt zwei Sätze. Gib für Beträge und Ausnahmen Seite und Originalwortlaut an. Markiere unleserliche Stellen. Erstelle am Schluss eine Liste widersprüchlicher Angaben.

Wenn Seitenzahlen im Dokument und im PDF-Programm abweichen, suche nach dem zitierten Wortlaut. Fehlt ein Anhang, bearbeite ihn separat und frage anschließend gezielt nach Abweichungen.`,
      },
      {
        id: "tabelle",
        title: "Was prüfe ich bei einer Tabelle?",
        body: `Bei einer Klassenfahrt stehen in der linken Spalte 120 Euro für die Fahrt und rechts 30 Euro für die Anzahlung. In der Fußnote steht „im Gesamtpreis enthalten“. Eine automatische Summe von 150 Euro wäre falsch.

Vergleiche Spaltenüberschriften, Einheit und Fußnoten. Notiere getrennt, was insgesamt kostet, was bereits bezahlt ist und wann der Rest fällig wird.`,
      },
    ],
    sources: [files, privacy],
    related: ["brief-mit-ki-verstehen", "ordilo-oder-chatgpt-dokumente"],
  },
  {
    slug: "abo-kosten-berechnen",
    title: "Abo-Kosten berechnen – was zahlt die Familie im Jahr?",
    topic: "Familienbudget",
    description:
      "Monatsbeiträge und jährliche Zahlungen zusammenrechnen. Mit einem Sparbeispiel und einem Plan für gemeinsame und private Abos.",
    updated: "2026-12-26",
    answer:
      "Rechne jeden Monatsbeitrag mal zwölf und addiere Jahresbeiträge einmal. Teile die Gesamtsumme durch zwölf für den monatlichen Durchschnitt. Die tatsächliche Abbuchung kann in einzelnen Monaten deutlich höher sein.",
    sections: [
      {
        id: "finden",
        title: "Wie finden wir vergessene Abos?",
        body: `Geht mindestens zwölf Monate an Buchungen durch, damit auch jährliche Beiträge auftauchen. Schaut zusätzlich in die Abo-Verwaltung eurer App-Stores. Gleicht den Namen des Zahlungsdienstes mit dem Beleg ab. Zählt einen Kauf, der im Store und auf der Karte erscheint, nur einmal.

Niemand muss dafür seine Kontoauszüge im Familienchat teilen. Eine Liste mit Dienst, Betrag, Rhythmus und nächstem Zahlungstermin reicht.`,
      },
      {
        id: "vergleich",
        title: "Was bringt der Wechsel zum Jahresabo?",
        body: `**Rechenbeispiel**
Ein Monatsabo zu 9,99 Euro kostet bei zwölf Zahlungen 119,88 Euro. Das Jahresangebot für 99 Euro spart bei durchgehender Nutzung 20,88 Euro. Bei nur acht bezahlten Monaten hättet ihr monatlich insgesamt 79,92 Euro gezahlt.

Prüft vor einem Wechsel, ob sich das Monatsabo tatsächlich so flexibel beenden lässt. Rechnet eine auslaufende Rabattphase getrennt zum regulären Preis.`,
      },
      {
        id: "abschluss",
        title: "Wer prüft die nächste Abbuchung?",
        body: `Tragt zu jedem gemeinsamen Dienst eine Person ein, die vor der Verlängerung nachfragt. Wenn ihr kündigt, sichert die Bestätigung und kontrolliert danach die nächste Abrechnung. Eine geplante Ersparnis wird erst sichtbar, wenn der Beitrag wirklich wegfällt.`,
      },
    ],
    sources: [terms],
    related: ["vertrag-kuendigen-frist", "kuendigungsfrist-verpasst"],
    helper: "fees",
  },
  {
    slug: "kuendigungsfrist-verpasst",
    title: "Kündigungsfrist verpasst – was kann ich jetzt tun?",
    topic: "Verträge",
    description:
      "Wie du nach einer verpassten Frist Vertragsart, Verlängerung und Zugang prüfst. Mit einer Formulierung zum Kopieren und einem Mobilfunkbeispiel.",
    updated: "2026-12-26",
    answer:
      "Prüfe zuerst Vertragsart, Abschlussdatum, Mindestlaufzeit und Verlängerungsklausel. Wenn du auf jeden Fall kündigen willst, kannst du zum nächstmöglichen Termin kündigen und um Bestätigung des Enddatums bitten. Sichere einen Zugangsnachweis.",
    sections: [
      {
        id: "vertrag",
        title: "Muss ich jetzt ein weiteres Jahr zahlen?",
        body: `Nicht unbedingt. Bei vielen Verbraucherverträgen über regelmäßige Leistungen ab März 2022 begrenzt § 309 Nr. 9 BGB bestimmte Verlängerungsklauseln in AGB. Für ältere Verträge, Versicherungen oder Wohnraum gelten andere Regeln.

**Beispiel Mobilfunk**
Ist ein erfasster Telekommunikationsvertrag nach der anfänglichen Laufzeit stillschweigend verlängert worden, sieht § 56 Abs. 3 TKG die Kündigung mit einer Frist von einem Monat vor. Prüfe, ob du zwischenzeitlich einem neuen Vertrag ausdrücklich zugestimmt hast.`,
      },
      {
        id: "vorlage",
        title: "Wie formuliere ich die Kündigung?",
        body: `> Hiermit kündige ich den Vertrag [Bezeichnung und Nummer] zum nächstmöglichen Termin. Bitte bestätigen Sie den Zugang meiner Kündigung und das genaue Vertragsende in Textform.

Prüfe die nötige Form und den richtigen Empfänger. Falls ein Kündigungsbutton verfügbar ist, speichere die letzte Bestätigungsseite. Eine Kulanzanfrage für einen früheren Ausstieg kannst du getrennt ergänzen.`,
      },
      {
        id: "widerspruch",
        title: "Was mache ich bei einem unerwarteten Enddatum?",
        body: `Bitte den Anbieter um die Vertragsgrundlage für das Datum. Lege Vertragsfassung, Zugangsnachweis und Antwort nebeneinander. Stelle Zahlungen nicht allein wegen der Abweichung ein. Bei Streit hilft eine Verbraucherberatung. Diese Übersicht ersetzt keine Rechtsberatung.`,
      },
    ],
    sources: [terms, telecom, button],
    related: ["vertrag-kuendigen-frist", "abo-kosten-berechnen"],
  },
  {
    slug: "kontoauszuege-aufbewahren",
    title: "Wie lange sollte man Kontoauszüge aufbewahren?",
    topic: "Private Ablage",
    description:
      "Wann drei Jahre für Kontoauszüge eine Orientierung sind, welche Zahlungsbelege länger wichtig bleiben und was vor einem Kontowechsel zu tun ist.",
    updated: "2026-12-26",
    answer:
      "Für viele private Zahlungen sind drei Jahre ab Jahresende eine Orientierung zur Beweissicherung. Das ist keine allgemeine Aufbewahrungspflicht. Prüfe getrennt, ob das Geld zu einem laufenden Vertrag, einem Streitfall oder einem steuerlich wichtigen Vorgang gehört.",
    sections: [
      {
        id: "frist",
        title: "Wie rechne ich die drei Jahre?",
        body: `Angenommen, ein Anspruch entstand 2023 und der Gläubiger kannte die maßgeblichen Umstände und den Schuldner im selben Jahr. Bei regulärer Verjährung ohne Hemmung oder Neubeginn endet die Frist dann mit Ablauf des 31. Dezember 2026.

Der Zahlungstag allein sagt wenig darüber aus, wann ein Anspruch entstanden ist. Bei abweichenden Fristen, steuerlichen Sonderpflichten oder Unklarheiten lass den Fall prüfen.`,
      },
      {
        id: "belege",
        title: "Welche Auszüge hebe ich länger auf?",
        body: `- Die Zahlung der Mietkaution, bis die Rückzahlung und mögliche Ansprüche geklärt sind.
- Den Kaufpreis für einen wertvollen Gegenstand, solange er als Nachweis gebraucht wird.
- Eine strittige Zahlung zusammen mit der Korrespondenz bis zur Klärung.

Lege einen Verweis zum Vertrag. So bleibt der Kautionsbeleg auffindbar, selbst wenn du den Jahresordner später aussortierst.`,
      },
      {
        id: "wechsel",
        title: "Was sichere ich vor dem Bankwechsel?",
        body: `Lade die benötigten Auszüge aus dem Online-Postfach im ursprünglichen Format herunter. Prüfe für jedes Jahr, ob Monate oder Auszugsnummern fehlen. Öffne stichprobenartig die älteste und die jüngste Datei aus deiner Sicherung. Verwahre die Dateien mit beschränktem Zugriff.`,
      },
    ],
    sources: [period, start, retention],
    related: ["unterlagen-aufbewahren-wie-lange", "unterlagen-aussortieren"],
  },
  {
    slug: "gehaltsabrechnungen-aufbewahren",
    title: "Gehaltsabrechnungen aufbewahren – bis wann?",
    topic: "Private Ablage",
    description:
      "Lohnzettel nach Jahren sortieren und mit dem Versicherungsverlauf vergleichen. So erkennst du fehlende Monate vor dem Aussortieren.",
    updated: "2026-12-26",
    answer:
      "Hebe Gehaltsabrechnungen als Nachweis auf, bis du Zeiten und gemeldete Entgelte mit deinen Rentenunterlagen abgeglichen hast. Bei Lücken, offenen Lohnfragen oder steuerlichem Bedarf bleiben die passenden Belege wichtig.",
    sections: [
      {
        id: "abgleich",
        title: "Welche Zahlen kann ich vergleichen?",
        body: `Nimm für ein Kalenderjahr die Meldung zur Sozialversicherung und den Versicherungsverlauf nebeneinander. Vergleiche den Zeitraum und das dort gemeldete Entgelt. Der Nettobetrag auf dem Konto ist dafür ungeeignet.

Hast du im Sommer den Arbeitgeber gewechselt, suche nach beiden Beschäftigungszeiträumen. Markiere eine Lücke, bevor du Unterlagen aus einem der beiden Jobs entfernst.`,
      },
      {
        id: "luecke",
        title: "Wie dokumentiere ich eine Lücke?",
        body: `**Notiz zur Kontenklärung**

- Fehlender Zeitraum von ____ bis ____
- Arbeitgeber und damaliger Name ____
- Vorhandene Belege ____
- Anfrage an ____ am ____
- Antwort und offener Punkt ____

Frag den Rentenversicherungsträger, welche Nachweise er für diesen Zeitraum braucht. Bewahre die Originale auf, solange die Frage offen ist.`,
      },
      {
        id: "austritt",
        title: "Was sichere ich vor dem letzten Arbeitstag?",
        body: `Prüfe, wie lange du Zugriff auf das Mitarbeiterportal hast. Sichere deine persönlichen Abrechnungen, Jahresmeldungen und Bescheinigungen auf einem geschützten privaten Speicher, soweit zulässig. Kläre vorher, wie die letzte Abrechnung zu dir kommt.`,
      },
    ],
    sources: [pension, retention],
    related: ["originale-aufbewahren", "unterlagen-aussortieren"],
  },
  {
    slug: "versicherungsunterlagen-aufbewahren",
    title: "Welche Versicherungsunterlagen sollte ich behalten?",
    topic: "Private Ablage",
    description:
      "Versicherungsschein, Nachträge und alte Schadensfälle getrennt ablegen. Mit einer Beispielstruktur für den Wechsel der Hausratversicherung.",
    updated: "2026-12-26",
    answer:
      "Behalte den Versicherungsschein, die maßgeblichen Bedingungen und Änderungen über die Laufzeit. Sichere bei Schäden auch die damals gültige Fassung. Nach Vertragsende entscheidet der weitere Nachweisbedarf darüber, welche Unterlagen bleiben.",
    sections: [
      {
        id: "ordner",
        title: "Wie sortiere ich einen Vertrag?",
        body: `| Ablage | Inhalt |
| --- | --- |
| Beginn | Antrag, Police und Bedingungen |
| Änderungen | Nachträge mit Gültigkeitsdatum |
| Beiträge | Rechnungen und Zahlungsnachweise |
| Schäden | Eigener Ordner je Vorfall |
| Ende | Kündigung und Bestätigung |

Schreibe bei einem Nachtrag auf, ab wann er gilt. Überschreibe die alte Datei nicht einfach mit der neuen.`,
      },
      {
        id: "wechsel",
        title: "Warum brauche ich die alte Police noch?",
        body: `Ein Wasserschaden passiert im November. Im Januar wechselt die Familie den Versicherer. Im Februar kommt eine Rückfrage zur alten Schadensmeldung. Jetzt helfen die Schadennummer, die Fotos, die damalige Police und die im November geltenden Bedingungen.

Lege den offenen Vorgang beim alten Vertrag ab und vermerke, wann du eine Rückmeldung erwartest. Bewahre die Unterlagen auf, bis auch mögliche weitere Ansprüche geklärt sind.`,
      },
      {
        id: "verlust",
        title: "Was tun, wenn der Versicherungsschein fehlt?",
        body: `Bitte den Versicherer über einen bekannten Kontaktweg um Ersatz. § 3 VVG regelt auch den Fall eines verlorenen Scheins. Bei besonderen Urkunden können zusätzliche Schritte nötig sein. Kläre vor der Vernichtung eines Originals, wie ein Anspruch später nachgewiesen wird.`,
      },
    ],
    sources: [policy, retention],
    related: ["originale-aufbewahren", "notfallordner-familie"],
  },
  {
    slug: "originale-aufbewahren",
    title: "Welche Dokumente sollte ich im Original behalten?",
    topic: "Private Ablage",
    description:
      "Welche Dokumente trotz Scan in den Papierordner gehören und wie du bei Urkunden, Vollmachten und digitalen Originalen den Überblick behältst.",
    updated: "2026-12-26",
    answer:
      "Bewahre schwer ersetzbare Urkunden, Zeugnisse und rechtlich wichtige Originale geschützt auf. Nutze Scans als Arbeitskopien. Bei digital ausgestellten Dokumenten behalte die ursprüngliche Datei einschließlich vorhandener Signaturen.",
    sections: [
      {
        id: "entscheid",
        title: "Welche Frage hilft beim Sortieren?",
        body: `Frag bei der Stelle nach, die das Dokument später sehen will. Akzeptiert sie einen Scan, verlangt sie eine beglaubigte Kopie oder muss die Urschrift vorliegen? Wenn unklar ist, wer es künftig braucht, behalte das wichtige Original vorsorglich.

| Dokument | Praktische Ablage |
| --- | --- |
| Geburtsurkunde | Original geschützt, Kopie für die Vorbereitung von Anträgen |
| Abschlusszeugnis | Original und getrennte Bewerbungskopie |
| Vollmacht | Auffindbarer geschützter Ort, mit Berechtigten abgesprochen |
| Signiertes PDF | Ursprüngliche Datei separat von kommentierten Fassungen |`,
      },
      {
        id: "testament",
        title: "Warum ist ein Testament ein Sonderfall?",
        body: `Wer ein Testament besitzt, das nicht in besonderer amtlicher Verwahrung ist, muss es nach Kenntnis vom Tod des Erblassers unverzüglich beim Nachlassgericht abliefern (§ 2259 BGB). Ein Foto hilft beim Wiederfinden, ersetzt die Ablieferung der Urkunde aber nicht. Lass konkrete Fragen zur Verwahrung fachlich klären.`,
      },
      {
        id: "probe",
        title: "Wie finde ich das Original nach dem Scan?",
        body: `Notiere bei der Kopie eine eindeutige Ablage wie „Mappe B, Fach 3“. Lass eine berechtigte Person ein unkritisches Beispiel finden. Wenn die Suche beim falschen Ordner endet, ändere die Beschriftung. Fotografiere keine Zugangscodes mit.`,
      },
    ],
    sources: [will, retention],
    related: ["private-dokumente-digitalisieren", "notfallordner-familie"],
  },
  {
    slug: "unterlagen-aussortieren",
    title: "Welche Unterlagen kann ich 2027 aussortieren?",
    topic: "Private Ablage",
    description:
      "Drei Rechenbeispiele für den Jahreswechsel 2026 auf 2027. So prüfst du Rechnungen, Kontoauszüge und Kaufbelege vor dem Schreddern.",
    updated: "2026-12-26",
    answer:
      "Anfang 2027 kannst du zum Beispiel bestimmte Grundstücksrechnungen aus 2024 und Zahlungsbelege zu Ansprüchen aus 2023 prüfen. Die Jahreszahl allein ist keine Freigabe zur Vernichtung. Offene Fälle und Sonderpflichten gehen vor.",
    sections: [
      {
        id: "jahr",
        title: "Welche Jahrgänge schaue ich zuerst an?",
        body: `| Dokument | Beispielrechnung | Was noch zu prüfen ist |
| --- | --- | --- |
| Rechnung für steuerpflichtige Gartenarbeiten am Grundstück aus 2024 | Zwei Jahre ab Ende 2024 enden mit Ablauf 2026 | Brauchst du sie für Steuer oder Mängel? |
| Beleg zu einem 2023 entstandenen Anspruch | Regulär drei Jahre ab Ende 2023, falls damals die nötige Kenntnis bestand | Gab es Hemmung, Neubeginn oder Sonderfristen? |
| Kaufbeleg vom Dezember 2024 | Lieferung erst im Februar 2025 | Für Mängelrechte kann die Lieferung zählen. Garantie gesondert prüfen. |

Die erste Zeile betrifft eine gesetzliche Aufbewahrungspflicht im privaten Bereich. Die zweite betrifft den Nachweis einer Zahlung.`,
      },
      {
        id: "stapel",
        title: "Was bleibt unabhängig vom Jahr?",
        body: `Nimm Urkunden, Unterlagen zur Rente, laufende Verträge und alles zu offenen Verfahren heraus. Lege auch Belege zu Gebäudearbeiten zurück, falls sie noch Ansprüche sichern. Bei Unsicherheit hilft der [Aufbewahrungsfristen-Check](/ratgeber/unterlagen-aufbewahren-wie-lange#helfer) für die erste Einordnung.`,
      },
      {
        id: "schutz",
        title: "Wie schließe ich die Jahresrunde ab?",
        body: `Beschrifte den Prüfkorb mit einem Datum und einer offenen Frage je Stapel. Zerkleinere erst freigegebene Papiere so, dass persönliche Daten nicht lesbar bleiben. Prüfe getrennt, welche digitalen Kopien noch nötig sind. Die Beispiele ersetzen keine Steuer- oder Rechtsberatung.`,
      },
    ],
    sources: [tax, period, start, retention],
    related: ["unterlagen-aufbewahren-wie-lange", "kontoauszuege-aufbewahren"],
  },
  {
    slug: "mental-load-gespraech",
    title: "Mental Load ansprechen – wenn „Sag doch, was“ nicht hilft",
    topic: "Mental Load",
    description:
      "Ein Gespräch über die unsichtbare Arbeit in der Familie beginnen. Mit einem Dialog, einer konkreten Übergabe und Fragen für den Rückblick.",
    updated: "2026-12-26",
    answer:
      "Beschreibe einen konkreten Moment und die Arbeit, die vorher im Kopf passiert ist. Bitte um die Verantwortung für einen ganzen Ablauf. Vereinbart gemeinsam, welche Entscheidungen die andere Person selbst treffen kann und wann ihr euch kurz abstimmt.",
    sections: [
      {
        id: "dialog",
        title: "Wie fange ich das Gespräch ohne Vorwurf an?",
        body: `**Beispiel für einen ruhigen Moment**

„Gestern habe ich beim Abendessen gleichzeitig die Packliste gesucht, den Wetterbericht geprüft und an die Unterschrift gedacht. Ich war danach noch lange mit dem Ausflug beschäftigt. Können wir den nächsten Ausflug heute zusammen aufteilen?“

„Sag mir einfach, was ich machen soll.“

„Kannst du beim nächsten Mal die Post lesen, die Fristen eintragen und die Rückmeldung übernehmen? Ich möchte den Ablauf dann aus meinem Kalender nehmen können.“

Lasst beide kurz erzählen, was sie bisher schon im Hintergrund erledigen. Vielleicht hat die zweite Person gleichzeitig die Fahrgemeinschaft organisiert.`,
      },
      {
        id: "uebergabe",
        title: "Wie sieht eine vollständige Übergabe aus?",
        body: `| Vereinbarung | Beispiel |
| --- | --- |
| Start | Wenn ein Brief in der Postmappe liegt |
| Verantwortung | Jo liest ihn und kümmert sich um Rückgaben |
| Freiraum | Jo entscheidet, wann der Rucksack gepackt wird |
| Rückfrage | Bei Kosten über dem vereinbarten Betrag |
| Abschluss | Die Schule hat die Rückmeldung erhalten |

Gebt der Person auch Zugang zur Information. Wenn die Schule nur eine private E-Mail-Adresse kennt, klärt, wie beide berechtigten Personen die Post erhalten können.`,
      },
      {
        id: "rueckblick",
        title: "Woran merken wir nach einer Woche Entlastung?",
        body: `Fragt getrennt nach. Wer musste erinnern? Wer konnte selbst entscheiden? Wann war eine Rückfrage wirklich nötig? Falls jede Entscheidung weiterhin bei derselben Person landet, prüft zuerst fehlende Informationen oder unklare Grenzen.

Wenn beide schon ausgelastet sind, streicht einen Schritt. Ein gekauftes Brot für das Buffet kann den selbst gebackenen Kuchen ersetzen. Für einen breiteren Überblick könnt ihr den [Mental-Load-Check](/ratgeber/mental-load-familie#helfer) einzeln ausfüllen.`,
      },
    ],
    sources: [care],
    related: [
      "mental-load-familie",
      "familienrat-ablauf",
      "mental-load-alleinerziehend",
    ],
  },
];
