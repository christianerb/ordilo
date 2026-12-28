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
    helper: "callback",
    title: "Mental Load als Alleinerziehende reduzieren",
    topic: "Mental Load",
    description:
      "Die Kita ist kurzfristig geschlossen? So planst du als Alleinerziehende den Betreuungsausfall vor Dienstbeginn. Mit Rückrufplan und drei Nachrichten zum Kopieren.",
    updated: "2026-12-28",
    answer:
      "Wenn du den Alltag allein organisierst, notiere bei jeder offenen Absprache, wer bis wann antwortet und was du ohne Zusage tust. Stell dir für den nächsten Schritt einen Wecker. Fällt die Kita aus, prüfe zuerst, ob deine Gruppe betroffen ist und ob die Öffnungszeit feststeht. Informiere direkt deine Arbeitsstelle und vereinbare einen Rückruf.",
    sections: [
      {
        id: "kita-ausfall",
        title: "Die Kita schließt kurzfristig. Was mache ich vor Dienstbeginn?",
        body: `**6:35 Uhr. Die Kita meldet, dass deine Gruppe heute erst um 10 Uhr öffnet. Dein Dienst beginnt um 8 Uhr.** Alle Zeiten sind Beispiele. Du kannst sie durch deine eigenen ersetzen.

1. **Lies die Meldung der Kita.** Gilt sie für deine Gruppe? Steht die Öffnung um 10 Uhr fest oder gibt es dann erst neue Informationen? Frag bei der Kita nach, wenn das unklar ist.
2. **Melde dich direkt bei der Arbeit.** Nutze den bei euch vereinbarten Weg. Sag, welcher Dienst betroffen ist und wann du dich wieder meldest. Warte damit nicht auf eine Zusage für die Betreuung.
3. **Rechne vom Dienstbeginn zurück.** Für den Arbeitsweg brauchst du 25 Minuten, dazu fünf Minuten Reserve. Du musst um **7:30 Uhr** los. Brauchst du zehn Minuten für die Übergabe zu Hause, muss die Vertretung um **7:20 Uhr** da sein.
4. **Setz dir einen Zeitpunkt für die Entscheidung.** Hier bittest du um eine Antwort bis 7 Uhr und meldest dich um 7:05 Uhr bei der Arbeit. Ohne klares Ja bleibt die Betreuung offen.

**Kommt die Nachricht schon am Vorabend?** Dann kannst du die Rückfrage vorziehen. Bitte zum Beispiel um Antwort bis 19 Uhr. Vereinbare mit der Einsatzplanung, wann und wie du den Stand meldest. Schreib dir nur die nächste offene Entscheidung auf, damit du nicht den ganzen Abend den Chat prüfen musst.`,
      },
      {
        id: "nachrichten",
        title: "Was schreibe ich der Einsatzplanung und der Vertretung?",
        body: `**1. Erste Meldung an die Arbeit**

„Meine Kinderbetreuung fällt heute Morgen aus. Ich kann den Dienst um 8 Uhr noch nicht sicher antreten. Ich kläre gerade die Betreuung und melde mich um 7:05 Uhr wieder. Könnt ihr vorsorglich klären, wer um 8 Uhr übernimmt?“

**2. Bitte an eine vertraute Person**

„Kannst du heute um 7:20 Uhr zu uns kommen, auf mein Kind aufpassen und um 9:45 Uhr mit ihm zur Kita losgehen? Der Weg dauert 15 Minuten. Plane bitte bis 10:10 Uhr für die Übergabe ein. Sag mir bis 7 Uhr kurz Ja oder Nein.“

Kläre mit der Kita, wie das Bringen durch die andere Person funktioniert. Vereinbart, wer bei einer weiteren Verzögerung anruft und wie lange die Vertretung bleiben kann. Eine Zusage bis 10 Uhr reicht für die Übergabe in der Kita noch nicht.

**3. Rückmeldung ohne Zusage**

„Ich habe für heute früh keine Vertretung. Wenn die Kita um 10 Uhr öffnet, kann ich ab 10:40 Uhr bei der Arbeit sein. Können wir den Dienstbeginn verschieben oder die Schicht tauschen? Wie gehen wir vor, falls die Kita später öffnet?“

Wie kommst du auf **10:40 Uhr**? Du bist um 10 Uhr mit deinem Kind an der Kita. Du planst zehn Minuten fürs Ankommen, 25 Minuten von dort zur Arbeit und fünf Minuten Reserve ein. Vereinbare die Änderung mit deiner Arbeitsstelle, bevor du sie als geklärt einträgst.`,
      },
      {
        id: "ganzer-tag",
        title: "Was, wenn die Kita den ganzen Tag geschlossen bleibt?",
        body: `Dann fällt die Rechnung mit 10:40 Uhr weg. Kläre mit der Kita, ob es eine andere Betreuung gibt und wie du eine Bestätigung bekommst. Besprich mit der Arbeit, was für diesen Dienst möglich ist. Lass die Uhrzeit für deinen Arbeitsbeginn offen, solange die Betreuung ungeklärt ist.

**Wenn niemand einspringen kann**, besprich direkt mit der Einsatzplanung, wann du eine Antwort bekommst. Zum Beispiel „Um 9 Uhr ruft mich die Einsatzplanung wegen des Tauschs zurück. Wenn der Anruf ausbleibt, rufe ich um 9:10 Uhr an.“

Bei wiederkehrenden Ausfällen kannst du das örtliche Jugendamt oder die beauftragte Beratungsstelle nach Betreuungsangeboten fragen. [§ 24 Absatz 6 SGB VIII](https://www.gesetze-im-internet.de/sgb_8/__24.html) beschreibt die Auskunft und Beratung bei der Auswahl. Ob es für heute einen freien Platz gibt, muss die Stelle vor Ort klären.`,
      },
      {
        id: "rueckruf",
        title: "Wie behalte ich den Rückruf im Blick?",
        body: `Wähle im [Rückrufplan](#helfer) „Nur eine neue Info“, wenn die Kita um 10 Uhr erst Bescheid gibt. So bleibt der Arbeitsbeginn in deiner Bitte an die Einsatzplanung offen. Wähle „Öffnung bestätigt“ erst dann, wenn du weißt, ab wann dein Kind kommen kann.

Für eine Notiz auf Papier ersetze die Angaben in Klammern.

**[Tag] · Betreuung fehlt von [Uhrzeit] bis [Uhrzeit] · [Person] antwortet bis [Uhrzeit] · Ohne Zusage mache ich [nächster Schritt] · Rückmeldung an die Arbeit um [Uhrzeit].**

Stell dir zum Nachhaken einen Wecker. Im verbundenen Ordilo-Chat kannst du auch schreiben „Erinnere mich heute um 09:10 Uhr an den Rückruf.“ Prüfe die vorgeschlagene Zeit und bestätige die [WhatsApp-Erinnerung](/ratgeber/whatsapp-erinnerung-einstellen). Sie ist bis zu 23 Stunden im Voraus möglich. Dafür brauchst du weder Namen noch die Nachricht der Kita.`,
      },
      {
        id: "engpass",
        title: "Was kostet dich jeden Dienstag Kraft?",
        body: `Stell dir vor, du hast um 16 Uhr Feierabend. Um 16:15 Uhr schließt die Betreuung. Die Fahrt dauert im besten Fall zwölf Minuten. Der Stress beginnt schon beim Blick in den Kalender am Montag. Ein zusätzlicher Handywecker schafft hier wenig Spielraum.

Markiere im [Wochenplan](/ratgeber/wochenplan-familie#helfer) zuerst die Termine mit einer festen Grenze. Setze einen Stern an die Stelle, an der schon fünf Minuten Verspätung den Rest des Tages kippen.`,
      },
      {
        id: "bitte",
        title: "Wie bitte ich um Hilfe, ohne jedes Mal neu zu verhandeln?",
        body: `**Für eine regelmäßige Zusage**
„Könntest du Lea an den nächsten drei Dienstagen abholen und bis 17 Uhr bei dir behalten? Ich kläre die Abholerlaubnis. Sag mir bitte bis Freitag, welche Termine für dich passen.“

**Für eine einzelne Entlastung**
„Kannst du beim nächsten Einkauf die Sachen auf dieser Liste mitbringen und vor die Tür stellen? Ich überweise dir den Betrag am Abend.“

Wenn du jeden Montag nachfragen musst, ob es am Dienstag noch klappt, bleibt die Planung bei dir. Vereinbart zum Beispiel „Du trägst die drei Abholungen ein und meldest dich von dir aus, falls sich etwas ändert.“

Kläre mit der Einrichtung, wer das Kind abholen darf. Vereinbare vorher, bis wann du von einer Absage erfahren musst.`,
      },
      {
        id: "ohne-hilfe",
        title: "Was kann im Alltag wegfallen, wenn niemand einspringt?",
        body: `Streich für eine Woche eine Entscheidung pro Tag. Lege zum Beispiel ein Standardabendessen für späte Tage fest. Lass die Sporttasche fertig gepackt und ersetze nur die benutzten Teile. Frag die Betreuung nach ihrem Ablauf bei Verspätungen, bevor er akut wird.

Schau am Freitag auf genau einen Punkt zurück. Musstest du diese Woche weniger nachfragen? Wenn die Lösung mehr Abstimmung kostet als zuvor, ändere sie.`,
      },
    ],
    sources: [
      {
        ...care,
        note: "Der Sozialbericht beschreibt die unsichtbare Planungsarbeit in Paarbeziehungen. Der Morgenplan für Alleinerziehende und die Beispielnachrichten stammen von Ordilo.",
      },
      {
        title: "§ 24 SGB VIII · Auskunft und Beratung zur Kinderbetreuung",
        url: "https://www.gesetze-im-internet.de/sgb_8/__24.html",
        note: "Absatz 6 betrifft die Beratung zur Auswahl. Die Uhrzeiten und Nachrichten sind Beispiele von Ordilo. Arbeitszeiten und Vertretung klärst du mit deiner Arbeitsstelle.",
      },
      reminder,
    ],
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
    title: "Familienrat in 15 Minuten – Ablauf und Vorlage",
    topic: "Mental Load",
    description:
      "Eine Familienbesprechung ohne lange Aufgabenliste. Mit Gesprächsfragen für Kinder und einem Beispiel für Streit um den Morgen.",
    updated: "2026-12-26",
    answer:
      "Wählt für den Familienrat eine konkrete Situation aus der letzten Woche. Hört jede Person an, probiert eine Änderung aus und vereinbart schon jetzt, wann ihr gemeinsam darauf zurückschaut.",
    sections: [
      {
        id: "ablauf",
        title: "Wie läuft die erste Viertelstunde ab?",
        body: `| Minuten | Frage | Ergebnis |
| --- | --- | --- |
| 0–3 | Was hat gut geklappt? | Etwas, das bleiben soll |
| 3–7 | Wann war es schwierig? | Eine konkrete Szene |
| 7–12 | Was testen wir? | Eine kleine Änderung |
| 12–15 | Wer beginnt und wann sprechen wir wieder? | Name und Termin |

Auch eine Zeichnung oder ein gezeigter Gegenstand kann eine Antwort sein. Wer gerade nichts sagen möchte, darf passen.`,
      },
      {
        id: "beispiel",
        title: "„Du trödelst immer“ – wie geht das konkreter?",
        body: `Am Montag suchten alle kurz vor dem Bus die Turnschuhe. Ein Elternteil hatte abends an die Schuhe gedacht und morgens noch einmal gefragt. Das Kind wusste nicht, welche Tasche gemeint war.

Die Familie probiert bis Freitag einen festen Platz neben der Tür aus. Das Kind stellt die Tasche hin. Ein Erwachsener prüft am Vorabend den Stundenplan. Am Freitag lautet die Frage „Wie oft haben wir morgens gesucht?“ So lässt sich auch die unsichtbare Erinnerung an die Tasche besprechen.`,
      },
      {
        id: "vorlage",
        title: "Was schreiben wir auf?",
        body: `**Unser Versuch bis ____**

- Das behalten wir bei ____
- Schwer war für mich ____
- Ich probiere ____
- Dabei hilft mir ____
- Am ____ entscheiden wir, ob sich das bewährt hat.

Die Verantwortung für Sicherheit, Geld und verlässliche Betreuung bleibt bei den Erwachsenen. Nutzt für deren Aufteilung den [Mental-Load-Check](/ratgeber/mental-load-familie#helfer).`,
      },
    ],
    sources: [care],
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
    updated: "2026-12-26",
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
        body: `Fragt beim [Familienrat](/ratgeber/familienrat-ablauf), was leicht war und wo jemand helfen musste. Ein Kind kann auch länger bei derselben Aufgabe bleiben. Wenn eine Schulwoche besonders voll ist, vereinbart eine Pause und setzt einen konkreten Neustart.`,
      },
    ],
    sources: [care],
    related: ["familienrat-ablauf", "putzplan-vorlage"],
  },
  {
    slug: "schulanfang-checkliste",
    title: "Checkliste zum Schulanfang – vor und nach der Einschulung",
    topic: "Kita und Schule",
    description:
      "Vom ersten Elternbrief bis zum ersten Freitag. Schulweg, Abholung, Material und Rückgaben mit einer Liste für die ganze Familie planen.",
    updated: "2026-12-26",
    answer:
      "Nehmt die Liste eurer Schule als Grundlage. Trennt Dinge, die vor der Einschulung erledigt sein müssen, von Fragen für den ersten Elternabend. Probt vor allem den Weg und den Übergang in die Betreuung.",
    sections: [
      {
        id: "vorher",
        title: "Was erledigen wir vor dem ersten Schultag?",
        body: `- Schulbrief lesen und Rückgabedaten markieren.
- Materialliste neben vorhandene Stifte und Hefte legen. Bei unklaren Formaten erst nachfragen.
- Schulweg zur tatsächlichen Uhrzeit gemeinsam gehen. Einen sicheren Treffpunkt für den Rückweg vereinbaren.
- Abholberechtigung und Zeiten der Nachmittagsbetreuung klären.
- Prüfen, wie die Schule kurzfristige Änderungen mitteilt.

Schreibt pro offenem Punkt ein Kürzel dazu. Wer den Rückmeldebogen übernimmt, kontrolliert auch, dass er ankommt.`,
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
        body: `Geht den Stundenplan einmal mit der Betreuung durch. Wo weicht die Abholung vom ersten Tag ab? Welche Sachen bleiben in der Schule? Wer prüft den Postordner? Legt für die nächsten [Elternbriefe](/ratgeber/kita-schulbriefe-organisieren) einen festen Platz fest und tragt nur bestätigte Zeiten in den Wochenplan ein.`,
      },
    ],
    sources: [school],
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
      "Kostenlose Notfallmappe für Familien zusammenstellen. Mit Feldern für Betreuung, Pflege, Haustiere, wichtige Dokumente und Vertretung.",
    updated: "2026-12-26",
    answer:
      "Eine Notfallmappe zeigt einer vertrauten Person, wen sie zuerst anruft und wo sie wichtige Unterlagen findet. Fangt mit einer Seite für die nächsten Stunden an. Ergänzt danach Verweise auf Originale und bestehende Vollmachten.",
    sections: [
      {
        id: "stunden",
        title: "Was braucht jemand heute Nachmittag?",
        body: `Stell dir vor, du kannst heute niemanden abholen. Eine vertraute Person steht in deiner Küche. Kann sie ohne dein Handy herausfinden, wann die Betreuung endet, wer abholen darf und wo der Schlüssel liegt?

Schreib die Antworten auf die erste Seite. Falls sich ein Ablauf je nach Wochentag ändert, markiere die Ausnahme deutlich. Hinterlege die fertig ausgefüllte Seite geschützt und teile den Ort nur mit berechtigten Personen.`,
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
    sources: [justice],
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
