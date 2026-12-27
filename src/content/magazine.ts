import type { Guide } from "./guides";

const privacy = {
  title: "Ordilo · Datenschutz",
  url: "/datenschutz",
  note: "Angaben des Anbieters zu WhatsApp, Freigaben und Datenverarbeitung.",
};
const calendar = {
  title: "Google Kalender · Familienkalender verwenden",
  url: "https://support.google.com/calendar/answer/7157782?hl=de",
  note: "Anleitung für einen gemeinsam genutzten Kalender. Die Abläufe hier sind eigene Vorschläge.",
};
const access = {
  title: "Ordilo · WhatsApp verbinden",
  url: "/#verbinden",
  note: "Produktangaben zu Anmeldung und Freigabe. Die verfügbaren Funktionen hängen von den Einstellungen ab.",
};
const mental = {
  title: "Bundeszentrale für politische Bildung · Sozialbericht 2024",
  url: "https://www.bpb.de/kurz-knapp/zahlen-und-fakten/sozialbericht-2024/553159/wer-macht-was-die-verteilung-der-tatsaechlichen-und-mentalen-sorgearbeit/",
  note: "Hintergrund zur Verteilung tatsächlicher und mentaler Sorgearbeit. Die Zeitpläne sind eigene Vorschläge der Redaktion.",
};

export const magazine: Guide[] = [
  {
    slug: "kindergeburtstag-planen",
    title: "Kindergeburtstag planen, auch wenn es regnet",
    topic: "Geburtstag",
    description:
      "Ein Kindergeburtstag für sechs Kinder mit Ablauf für drei Stunden, Einkaufsliste, Einladung zum Kopieren und einer Schatzsuche für drinnen.",
    updated: "2026-12-26",
    answer:
      "Plane zuerst den Abholtermin, einen Ort und eine Aktivität, die bei jedem Wetter klappt. Für drei Stunden reichen Ankommen, Kuchen, eine Schatzsuche und freies Spielen. Wer die Kinder begrüßt, sollte auch wissen, wer sie später abholt.",
    sections: [
      {
        id: "einladung",
        title: "Was muss in die Einladung?",
        body: `Datum, Adresse, Anfang und Ende, Rückmeldefrist und Kontakt reichen. Frag die Eltern einzeln, was ihr beim Essen beachten sollt. Hier ist ein Text für einen siebten Geburtstag. Ersetze die Angaben in Klammern.

**„Mia wird sieben! Am [Datum] um 14 Uhr startet bei uns in [Ort, Adresse] die Schatzsuche. Bitte bring Schuhe für draußen mit. Bei Regen suchen wir im Haus. Um 17 Uhr ist Abholzeit. Gib uns bitte bis [Datum] unter [Nummer] Bescheid, ob du kommst. Was müssen wir beim Essen beachten und wer holt dich ab?“**

Eine Woche vor der Feier schaut eine Person nach, wer zugesagt hat. Die andere klärt, wie viele Erwachsene die Gruppe begleiten können. Bleiben Fragen offen, plant die Suche lieber an einem Ort, den ihr gut überblickt.`,
      },
      {
        id: "ablauf",
        title: "Wie füllt man drei Stunden ohne Dauerprogramm?",
        body: `| Uhrzeit | Was passiert | Was bereitliegt |
| --- | --- | --- |
| 14:00 | Ankommen und malen | Stifte, Papier, Platz für Jacken |
| 14:25 | Kuchen und Kerzen | Teller, Wasser, passende Snacks |
| 14:55 | Schatzsuche in einer Gruppe | Vier Hinweise und eine Kiste |
| 15:40 | Freies Spielen | Bausteine und eine ruhige Ecke |
| 16:30 | Picknick und Ausklang | Brot, Obst, Getränke |
| 16:50 | Sachen zusammensuchen | Jacken, Schuhe und Mitgebsel |

Wenn die Kinder nach dem Kuchen längst ein Spiel erfunden haben, wartet die Schatzkiste. **Die einzige feste Uhrzeit nach dem Start ist die Abholung.**`,
      },
      {
        id: "regen",
        title: "Wie wird aus der Gartenrunde eine Schatzsuche im Wohnzimmer?",
        body: `Fotografiere vier Details ganz nah, etwa ein Sofakissen, den Griff einer Schublade, einen Blumentopf und einen bunten Buchrücken. Verstecke beim ersten Gegenstand das nächste Bild. Am letzten steht die Kiste mit sechs kleinen Malheften. Ein Kind zeigt das Foto, ein anderes sucht. Nach jedem Fund wechselt ihr.

Für draußen nimmst du dieselbe Kiste und vier Bilder aus dem Garten. Die Entscheidung fällt erst am Morgen. Falls ihr lieber wegfahrt, hilft die [Planung für einen Familienausflug](/ratgeber/ausflug-mit-kindern-whatsapp).`,
      },
      {
        id: "einkauf",
        title: "Was kaufe ich ein und was kann ich schon am Vorabend tun?",
        body: `Schreib die Einkaufsliste nach Stationen. Für den Tisch brauchst du Kuchen, Kerzen und Getränke, fürs Picknick Brot, Aufstrich und Obst. Dazu kommen Papier, Stifte und der Schatz. Geh vor dem Einkauf die Rückmeldungen der Eltern durch. Kläre Unverträglichkeiten direkt mit ihnen.

Am Vorabend kannst du den Tisch decken, die Kiste packen und die Fotos hinlegen. In euren [Wochenplan](/ratgeber/wochenplan-familie) gehört jetzt nur noch, wer morgens die letzte Besorgung macht und wer zu Hause die Hinweise versteckt.`,
      },
    ],
    sources: [
      {
        ...calendar,
        note: "So lässt sich die Abholzeit mit den beteiligten Erwachsenen teilen. Einladung, Spiel und Ablauf sind eigene Ideen der Redaktion.",
      },
      privacy,
    ],
    related: [
      "ausflug-mit-kindern-whatsapp",
      "wochenplan-familie",
      "familienorganisation-whatsapp",
    ],
  },
  {
    slug: "familienkalender-oder-ki-assistent",
    title: "Familienkalender oder KI-Assistent?",
    topic: "Entscheidungshilfe",
    description:
      "Ein Vergleich am Schulbrief. Was gehört in den Kalender, was kannst du im Chat klären und wann reicht ein gemeinsam genutzter Termin?",
    updated: "2026-12-26",
    answer:
      "Ein Familienkalender zeigt allen, wann und wo etwas stattfindet. Ein KI-Assistent kann aus einem Brief die nötigen Vorbereitungen heraussuchen. Wer nur Termine abstimmen will, kommt oft mit dem Kalender aus. Bei vielen Rückfragen zu Briefen lohnt sich ein zusätzlicher Chat.",
    sections: [
      {
        id: "vergleich",
        title: "Was passiert mit dem Brief zum Waldtag?",
        body: `Im Brief steht „Mittwoch Rückgabe, Freitag 8:15 Uhr am Seitentor, bei Regen Gummistiefel“. Drei Infos, drei verschiedene Arten, damit umzugehen.

| Frage | Gemeinsamer Kalender | Ordilo in WhatsApp mit Freigabe |
| --- | --- | --- |
| Wann geht es los? | Freitag, 8:15 Uhr eintragen | Nach der Uhrzeit im Brief fragen |
| Was muss vorher passieren? | Zweiten Termin für die Unterschrift anlegen | Frist heraussuchen und Aufgabe prüfen |
| Was ziehen wir an? | Packliste im Termin ergänzen | Nach der Regenregel im Brief fragen |
| Wer fährt? | Namen in den Termin schreiben | Zuständigkeit als Familie absprechen und festhalten |

Ein Chat kann eine Formulierung falsch lesen. Vergleicht Treffpunkt und Datum einmal mit dem [Originalbrief](/ratgeber/kita-schulbriefe-organisieren), bevor ihr euch darauf verlasst.`,
      },
      {
        id: "doppelt",
        title: "Wie vermeiden wir doppelte und veraltete Termine?",
        body: `Legt fest, welcher Kalender zählt. Wenn die Schule den Treffpunkt ändert, passt genau diesen Eintrag an. Schreibt zur Änderung, von wann sie stammt. Wer den Ort später sucht, sieht so, ob die alte Nachricht noch gilt.

Fragt im Chat konkret: **„Welcher Treffpunkt steht in dem Brief von heute? Zeig mir die Stelle.“** Ob ein Assistent Änderungen direkt in euren Kalender übernehmen kann, hängt von der jeweiligen Verbindung ab. Prüft den Eintrag nach der Bestätigung.`,
      },
      {
        id: "test",
        title: "Woran merken wir nach einer Woche, was zu uns passt?",
        body: `Nehmt drei echte Rückfragen der letzten Woche. Wenn alle mit einem Blick auf den geteilten Kalender beantwortet wären, verbessert zuerst eure [Kalendereinträge](/ratgeber/familienkalender-organisieren). Ging es um die unterschriebene Seite, das vergessene Material oder eine unklare Frist, probiert einen Chat mit einem unverfänglichen Schreiben aus.

Fragt euch danach, ob die zweite Person die Antwort selbst finden konnte. Falls am Ende immer noch jemand erklären muss, wo alles steht, fehlt euch wahrscheinlich eine gemeinsame Ablage.`,
      },
    ],
    sources: [calendar, access, privacy],
    related: [
      "familienkalender-organisieren",
      "ki-assistent-familie",
      "kita-schulbriefe-organisieren",
    ],
  },
  {
    slug: "wochenplanung-berufstaetige-eltern",
    helper: "departure",
    title: "Schichtarbeit mit Kindern – wer bringt, wer holt ab?",
    topic: "Wochenplanung für berufstätige Eltern",
    description:
      "Wann musst du zur Kita los? Berechne die Abfahrtszeit mit Puffer und Fahrplan. Zwei Schichtwochen und ein ausfüllbares PDF helfen bei der Übergabe.",
    updated: "2026-12-27",
    answer:
      "Prüft für jede Schicht, wer nach dem Bringen pünktlich zur Arbeit kommt. Für die Abholung rechnet ihr vom Kita-Schluss zurück. Zieht die Zeit in der Kita, alle Wege und einen Puffer ab. Prüft dann den Fahrplan. Bleibt eine Lücke, legt fest, wer bis wann eine Zusage von einer abholberechtigten Person einholt.",
    sections: [
      {
        id: "rueckwaerts",
        title: "Die Kita schließt um 16:30 Uhr. Wann muss ich los?",
        body: `Sam hat um 16 Uhr Feierabend. Die Bahn braucht 22 Minuten. Passt doch? Zum Gleis sind es noch acht Minuten, vom Bahnhof zur Kita zehn. Selbst mit einer Bahn genau zur richtigen Zeit käme Sam erst um 16:40 Uhr an.

**Rechnet von dem Zeitpunkt zurück, an dem ihr an der Tür sein müsst.** Im Beispiel soll die Familie die Kita bis 16:30 Uhr verlassen haben. Sam plant zehn Minuten für Jacke, Schuhe und ein kurzes Gespräch ein. Die folgenden Zeiten sind erfunden.

1. Um **16:20 Uhr** an der Kita sein.
2. Zehn Minuten Fußweg, 22 Minuten Bahnfahrt, acht Minuten zum Gleis und zehn Minuten Reserve abziehen. Das sind **50 Minuten**.
3. Spätestens um **15:30 Uhr** im Büro aufbrechen. Fährt die passende Bahn um 15:34 Uhr, muss Sam schon um **15:26 Uhr** los.

Wer um 15:30 Uhr losgeht, steht erst um 15:38 Uhr am Gleis. Die Bahn ist seit vier Minuten weg. Im [Kita-Abfahrtsrechner](#helfer) könnt ihr „Mit Bus oder Bahn planen“ auswählen und die Abfahrt aus eurem Fahrplan eintragen.

Auch morgens zählt der ganze Weg. Die Kita öffnet um 7:30 Uhr. Nach zehn Minuten fürs Ankommen und 35 Minuten Fahrt ist Sam frühestens um 8:15 Uhr im Büro. Ein Dienst um 8 Uhr lässt sich damit nicht erreichen.`,
      },
      {
        id: "uebergabe",
        title: "Wie sehen zwei Wochen mit Früh- und Spätdienst aus?",
        body: `Alex arbeitet im Frühdienst von 6 bis 14 Uhr oder im Spätdienst von 14 bis 22 Uhr. Sam beginnt um 8:45 Uhr. In Woche A endet Sams Arbeit um 16 Uhr, in Woche B ist mit dem Team für die meisten Tage ein früherer Feierabend um 15:15 Uhr vereinbart. Die Tabellen zeigen die Übergaben an der Kita. Alle Namen und Dienstzeiten sind Beispiele.

**Woche A · Alex hat Frühdienst.** Sam bringt morgens. Alex braucht nach Dienstschluss 30 Minuten zur Kita und holt ab. Am Mittwoch übernimmt Alex ausnahmsweise den Spätdienst, der Donnerstag ist frei.

| Tag | Bringen | Abholen |
| --- | --- | --- |
| Mo, Di | Sam 7:30 | Alex 14:45 |
| Mi · Spätdienst | Alex 8:30 | Jo 16:10, zugesagt |
| Do · Alex hat frei | Alex 8:30 | Alex 14:45 |
| Fr | Sam 7:30 | Alex 14:45 |

Am Mittwoch bleibt Jo nach der Abholung mit dem Kind zusammen, bis Sam um 17 Uhr übernimmt. Die Kita weiß Bescheid und Jo darf abholen. Sam kümmert sich an diesem Tag auch um Rückfragen. Am Samstag prüft Alex die nächste Woche und klärt den kurzen Freitag.

**Woche B · Alex hat Spätdienst.** Die morgendliche Fahrt wechselt zu Alex. Jetzt lohnt sich der Blick auf Sams tatsächliche Abfahrten.

| Tag | Bringen | Abholen |
| --- | --- | --- |
| Mo bis Mi | Alex 8:30 | Sam bis 16:20 |
| Do · Sitzung bis 16 Uhr | Alex 8:30 | Noch offen |
| Fr · Kita schließt um 14 Uhr | Alex 8:30 | Sam bis 13:50 |

Für Freitag hat Sam frei genommen. Donnerstag ist die einzige Lücke. Sam bittet Jo um eine Antwort bis Dienstagabend und bespricht andernfalls am Mittwochmorgen mit dem Team, wer die Sitzung übernehmen kann.

Für beide Wochen gilt hier, dass am Wochenende alle frei haben. Arbeitet ihr samstags oder sonntags, plant bei geschlossener Kita die ganze Zeit von der Abfahrt bis zur Rückkehr. Nehmt nach einem Nachtdienst auch die Zeit zum Schlafen aus dem Plan. Im [Familienwochenplan](/ratgeber/wochenplan-familie#helfer) könnt ihr alle sieben Tage eintragen.`,
      },
      {
        id: "schichttausch",
        title: "Was muss nach einem Schichttausch geklärt sein?",
        body: `Am Montag in Woche A erfährt Alex vom Spätdienst am Mittwoch. Im Kalender steht noch „Alex holt um 14:45 Uhr ab“. Wer jetzt nur den Dienst ändert, lässt eine falsche Zusage stehen.

1. **Den alten Eintrag ändern.** „Mittwoch · Abholung offen · Sam fragt Jo und wartet bis 18 Uhr auf Antwort.“ Prüft auch die Erinnerung zum alten Termin.
2. **Den ganzen Zeitraum anfragen.** „Kannst du am Mittwoch um 16:10 Uhr abholen und bis 17 Uhr bei uns bleiben? Ich löse dich dann ab. Sag bitte bis heute 18 Uhr Bescheid, auch wenn es nicht klappt.“
3. **Die Antwort eintragen.** Nach Jos Zusage klärt Sam die Abholberechtigung mit der Kita und schreibt in den [Familienkalender](/ratgeber/familienkalender-organisieren) „Mi · Jo holt 16:10 Uhr · Sam übernimmt 17 Uhr zu Hause“. Bei einer Absage prüft Alex noch am Montag, ob ein anderer Dienst möglich ist.

**Zum Kopieren**

Am [Tag] bringt [Name] um [Uhrzeit]. Abholen darf [Name] um [Uhrzeit]. Danach betreut [Name] bis [Uhrzeit]. Die Zusage fehlt noch von [Name]. Bis [Frist] fragt [Name] nach. Ohne Zusage kümmert sich [Name] um [Alternative].

Beim nächsten Wechsel übernimmt Alex die Rückfragen. Zum [Teilen von Mental Load](/ratgeber/mental-load-familie) gehört auch, dass jemand an die ausstehende Antwort denkt.`,
      },
      {
        id: "ausfall",
        title: "Was passiert, wenn die Bahn ausfällt?",
        body: `Am Dienstag in Woche B sieht Sam um 15:15 Uhr, dass die Bahn ausfällt. Die abholberechtigte Vertretung braucht 25 Minuten von zu Hause zur Kita und möchte zehn Minuten Reserve. Sie muss also spätestens um **15:45 Uhr** los, um bis 16:20 Uhr da zu sein.

**„Mein Zug fällt aus. Kannst du heute bis 16:20 Uhr abholen? Bitte ruf mich bis 15:30 Uhr zurück. Ich komme danach direkt zu dir.“**

Ist die Abholung gefährdet, ruft Sam sofort in der Kita an und klärt das weitere Vorgehen. Eine Nachricht allein überträgt die Verantwortung nicht. Sam bleibt erreichbar, bis feststeht, wer das Kind wann übernimmt.`,
      },
      {
        id: "allein",
        title: "Wie plane ich allein, wenn niemand einspringen kann?",
        body: `Schreib den genauen Zeitraum auf, den du nicht abdecken kannst. „Donnerstags brauche ich jemanden, der um 16:10 Uhr an der Kita ist und bis 17 Uhr bleibt“ lässt sich leichter besprechen als „Ich brauche Hilfe im Spätdienst“.

Wenn niemand zugesagt hat, markiere den Termin als offen. Sprich vor dem nächsten Dienstplan mit der Einsatzplanung. Eine mögliche Bitte ist **„Donnerstags muss ich um 15:26 Uhr los. Kann ich an diesem Tag früher anfangen oder die letzte Stunde mit jemandem tauschen?“**

Bei wiederkehrenden Lücken kannst du beim örtlichen Jugendamt oder der zuständigen Beratungsstelle nach Angeboten zu euren Zeiten fragen. [§ 24 Absatz 6 SGB VIII](https://www.gesetze-im-internet.de/sgb_8/__24.html) beschreibt die Information und Beratung zur Auswahl. Ob vor Ort ein Platz zu deinen Schichtzeiten frei ist, musst du dort klären.

Weitere [Beispiele für Alleinerziehende](/ratgeber/mental-load-alleinerziehend) helfen dir, auch die Vorbereitung und das Nachfragen abzugeben.`,
      },
    ],
    sources: [
      {
        title: "§ 24 SGB VIII · Förderung in Tageseinrichtungen und Kindertagespflege",
        url: "https://www.gesetze-im-internet.de/sgb_8/__24.html",
        note: "Absatz 6 behandelt die örtliche Auskunft und Beratung. Die Dienstpläne, Fahrtzeiten und Nachrichten sind eigene Beispiele von Ordilo.",
      },
      mental,
      calendar,
    ],
    related: [
      "wochenplan-familie",
      "mental-load-familie",
      "morgenbriefing-wochenplan-whatsapp",
    ],
  },
  {
    slug: "familienorganisation-whatsapp",
    title: "Wie organisieren wir die Familie mit WhatsApp?",
    topic: "Familienchat",
    description:
      "Drei kurze Nachrichten für die Abholung, den Elternbrief und den Sportkurs. So bleiben Absprachen auffindbar, auch wenn sich die Uhrzeit ändert.",
    updated: "2026-12-26",
    answer:
      "Nutzt den Familienchat für Absprachen zwischen euch. Schreibt zu jeder Übergabe, wer was bis wann übernimmt. Eine Nachricht an Ordilo schickt ihr separat im direkten WhatsApp-Chat. Dort könnt ihr nach freigegebenen Familieninfos fragen und Erinnerungen bestätigen.",
    sections: [
      {
        id: "wer",
        title: "Was gehört in den Familienchat?",
        body: `**„Ich hole Mia am Mittwoch um 15 Uhr ab. Kannst du am Donnerstag übernehmen?“** Auf diese Nachricht kann die andere Person direkt antworten. Ist die Antwort offen, bleibt die Abholung ungeklärt.

Ergänzt wiederkehrende Absprachen im [Familienkalender](/ratgeber/familienkalender-organisieren). Eine kurze Nachricht wie „Mach ich“ verliert ihren Zusammenhang, sobald dazwischen ein Foto und die Einkaufsliste auftauchen.`,
      },
      {
        id: "brief",
        title: "Wie kann ich aus einem Foto eine Erinnerung machen?",
        body: `Schneide fremde Namen und Kontaktdaten aus dem Foto. Schick es im verbundenen Einzelchat an Ordilo und frag: **„Bis wann muss die Unterschrift in der Schule sein?“** Prüfe, ob die Antwort zur Rückgabefrist gehört. Auf demselben Zettel steht oft auch das Datum des Ausflugs.

Am Vorabend kannst du schreiben: „Erinnere mich morgen um 7 Uhr an die Unterschrift.“ Prüfe die Uhrzeit und bestätige den Vorschlag. Für einzelne [WhatsApp-Erinnerungen](/ratgeber/whatsapp-erinnerung-einstellen) gilt bei Ordilo ein Vorlauf von höchstens 23 Stunden.`,
      },
      {
        id: "neu",
        title: "Wie ändert man eine alte Trainingszeit?",
        body: `Schreib im Chat mit Ordilo **„Mia hat ab jetzt donnerstags um 17 Uhr Schwimmen. Die alte Zeit um 15 Uhr gilt nicht mehr.“** Mit deiner Freigabe kann sich Ordilo die Änderung aus dem Satz merken. Frag nach: „Wann hat Mia Schwimmen?“ Korrigiere die Antwort bei Bedarf und überprüfe den Kalender separat.

Ordilo liest euren privaten Gruppenchat nicht mit. Teile nur, was im Familienbereich bekannt sein darf. Die [Anleitung zu den Freigaben](/ratgeber/whatsapp-familienassistent-einrichten) erklärt, wie du den Zugriff später wieder entziehst.`,
      },
    ],
    sources: [privacy, access],
    related: [
      "familienwissen-whatsapp",
      "whatsapp-familienassistent-einrichten",
      "familienkalender-oder-ki-assistent",
    ],
  },
];

export const covers: Record<string, string> = {
  "mental-load-familie": "schlaf",
  "familienorganisation-whatsapp": "familie",
  "familienkalender-oder-ki-assistent": "kalender",
  "kita-schulbriefe-organisieren": "schulbrief",
  "wochenplanung-berufstaetige-eltern": "erinnerung",
  "kindergeburtstag-planen": "regen",
  "ausflug-mit-kindern-whatsapp": "regen",
};
