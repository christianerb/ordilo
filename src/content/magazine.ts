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
    title: "Wochenplanung für berufstätige Eltern",
    topic: "Job und Familie",
    description:
      "So passen Frühdienst, Meetings und Kita-Abholung in eine Woche. Mit einer Rechnung für den Heimweg und einer klaren Übergabe bei Verspätung.",
    updated: "2026-12-26",
    answer:
      "Rechnet von der Abholzeit zurück. Zieht Fußweg, Fahrzeit und einen Puffer ab. Erst dann seht ihr, wann die Arbeit spätestens enden muss. Tragt für jeden knappen Tag eine zuständige Person und eine bestätigte Vertretung ein.",
    sections: [
      {
        id: "rueckwaerts",
        title: "Wann muss ich wirklich aus dem Büro?",
        body: `Die Kita schließt um 16:30 Uhr. Vom Bahnhof braucht Sam zehn Minuten zu Fuß. Die Bahn fährt 22 Minuten, der Weg vom Büro zum Gleis dauert acht. Mit zehn Minuten Reserve bleiben **50 Minuten** für den Weg.

16:30 Uhr minus 50 Minuten ergibt 15:40 Uhr. Das ist die späteste rechnerische Abfahrt aus dem Büro. Fährt die passende Bahn schon um 15:44 Uhr, muss Sam um 15:36 Uhr los. Im Kalender blockt Sam den Weg ab 15:30 Uhr. So kann das Meeting davor ein paar Minuten länger dauern.`,
      },
      {
        id: "uebergabe",
        title: "Wie kann eine Woche mit wechselnden Diensten aussehen?",
        body: `| Tag | Engpass | Absprache am Sonntag |
| --- | --- | --- |
| Montag | Alex hat Frühdienst | Sam bringt, Alex holt ab |
| Dienstag | Sam ist im Büro | Abfahrt um 15:30 Uhr, Alex ist erreichbar |
| Mittwoch | Beide haben Spätdienst | Oma hat zugesagt, Abholberechtigung ist geprüft |
| Donnerstag | Teamsitzung bis 16 Uhr | Alex arbeitet von zu Hause und holt ab |
| Freitag | Dienstplan für nächste Woche kommt | Sam prüft ihn und schlägt die Übergaben vor |

Geht nur die Tage durch, an denen es eng wird. Für den Rest reicht eure normale Aufteilung. Eine leere Version könnt ihr aus der [Wochenplan-Vorlage](/ratgeber/wochenplan-familie) übernehmen.`,
      },
      {
        id: "ausfall",
        title: "Was schreiben wir, wenn die Bahn ausfällt?",
        body: `**„Mein Zug fällt aus. Kannst du Mia heute bis 16:30 Uhr abholen? Bitte bestätige bis 15:45 Uhr. Sonst rufe ich die Kita an.“**

Eine abgeschickte Nachricht ist noch keine Übergabe. Bis zur Zusage bleibt Sam verantwortlich. Klärt mit der Kita vorab, wen ihr bei Verspätungen erreicht und welche Personen abholen dürfen.

Wer die Vertretung organisiert, übernimmt auch die Rückfragen. Wechselt euch beim Prüfen des neuen Dienstplans ab. Das ist eine kleine Möglichkeit, [Mental Load zu teilen](/ratgeber/mental-load-familie).`,
      },
    ],
    sources: [mental, calendar],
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
