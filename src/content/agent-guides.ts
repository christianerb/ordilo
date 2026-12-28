import type { Guide } from "./guides";

const access = {
  title: "Ordilo · WhatsApp verbinden",
  url: "/#verbinden",
  note: "Die Anleitung beschreibt Ordilo im Browser. Welche Funktionen du siehst, hängt von der Freischaltung und deinen Berechtigungen ab.",
};
const privacy = {
  title: "Ordilo · Datenschutzerklärung, Abschnitt 5a",
  url: "/datenschutz",
  note: "Welche Inhalte über WhatsApp verarbeitet werden und was nach dem Trennen gespeichert bleibt.",
};
const setup = "whatsapp-familienassistent-einrichten";
const reminders = "whatsapp-erinnerung-einstellen";
const briefing = "morgenbriefing-wochenplan-whatsapp";
const assistant = "ki-assistent-familie";

export const agentGuides: Guide[] = [
  {
    slug: "familienwissen-whatsapp",
    topic: "Gemeinsame Notizen",
    title: "Was merkt sich Ordilo in WhatsApp?",
    description:
      "Wo liegt die Schwimmbrille? Wann ist Training? So kannst du Familieninfos im Chat speichern, nachfragen, Fehler korrigieren und private Notizen abgrenzen.",
    updated: "2026-12-26",
    answer:
      "Mit deiner Freigabe merkt sich Ordilo Trainingszeiten, Vorlieben oder Ablageorte direkt aus euren WhatsApp-Nachrichten. Du schreibst oder sprichst ganz normal. Diese Angaben können auch anderen in eurer Familie helfen. Mit „Was hast du dir gemerkt?“ kannst du nachsehen, was Ordilo über euch weiß.",
    sections: [
      {
        id: "schwimmen",
        title: "Wie merkt sich Ordilo, wann mein Kind Schwimmen hat?",
        body: `Am Beckenrand kommt die Nachricht, dass sich die Trainingszeit ändert. Eine Woche später möchte jemand anders das Kind bringen. Statt den Hinweis im Chatverlauf zu suchen, könnt ihr Ordilo fragen. So sieht das am erfundenen Beispiel von Mia aus.

1. Schreib „Mia hat jetzt donnerstags um 15 Uhr Schwimmen.“
2. Ordilo merkt sich die Zeit von selbst. Eine Woche später fragst du „Wann hat Mia Schwimmen?“
3. Wenn der Kurs wechselt, frag „Was hast du dir gemerkt?“ und korrigiere die alte Zeit.
4. Frag noch einmal nach. So merkst du, ob noch eine alte Zeit im Umlauf ist.

Eine Änderung in der Notiz verschiebt keinen bereits eingetragenen Termin. Prüft den Kalender separat und informiert alle, die Mia abholen.`,
      },
      {
        id: "erinnern",
        title: "Erinnert mich Ordilo dann automatisch an die Tasche?",
        body: `**Merken und Erinnern sind zwei verschiedene Dinge.** Eine gespeicherte Info beantwortet später die Frage „Wo ist die Brille?“. Wenn dein Handy vor der Abfahrt eine Nachricht bekommen soll, sag auch, wann.

Schreib zum Beispiel „Erinnere mich in 30 Minuten an die Sporttasche“ und bestätige den Vorschlag. Für einzelne [Erinnerungen über WhatsApp](/ratgeber/whatsapp-erinnerung-einstellen) kannst du bis zu 23 Stunden vorausplanen. Für den regelmäßigen Überblick über Aufgaben und Termine gibt es den [Tagesplan](/ratgeber/morgenbriefing-wochenplan-whatsapp).`,
      },
      {
        id: "privat",
        title: "Wie bleibt eine Überraschung privat?",
        body: `Wenn die Familie das Geburtstagsgeschenk noch nicht entdecken soll, schreib als Text **„Privat: Geschenk im Dachboden“**. Solche Notizen sind an diese WhatsApp-Verbindung gebunden. Mit „Meine privaten Notizen“ kannst du sie nachsehen. Wer Zugriff auf dein Handy hat, kann den Chat trotzdem lesen.

Bei gewöhnlichen Texten und Sprachnachrichten kann sich Ordilo mit deiner Einwilligung auch von selbst Dinge für eure Familie merken. Sende keine Passwörter oder Zugangsdaten. Mit „Meine Freigaben“ prüfst du, worauf Ordilo zugreifen darf.`,
      },
      {
        id: "loeschen",
        title: "Wie lösche ich die alte Trainingszeit?",
        body: `Frag zuerst „Was hast du dir gemerkt?“. Übernimm den genauen Wortlaut der veralteten Notiz, etwa „Vergiss Mia hat mittwochs um 16 Uhr Schwimmen“. Kontrolliere anschließend die Antwort und frag zur Sicherheit nach der Trainingszeit.

Das Entfernen einer Notiz löscht keine bereits gesendeten WhatsApp-Nachrichten. Auch das [Trennen der Verbindung](/ratgeber/whatsapp-familienassistent-einrichten) lässt gemeinsam gespeicherte Informationen in Ordilo bestehen.`,
      },
    ],
    sources: [privacy, access],
    related: [setup, reminders, briefing],
  },
  {
    slug: "ausflug-mit-kindern-whatsapp",
    topic: "Ausflüge planen",
    title: "Familienausflüge mit KI in WhatsApp planen",
    description:
      "Was machen wir am Samstag bei Regen? So lässt du Ordilo im Internet nach Ausflügen suchen und vergleichst Anfahrt, Eintritt und Öffnungszeiten.",
    updated: "2026-12-26",
    answer:
      "Schreib Ordilo in WhatsApp, wo ihr losfahrt, wann ihr Zeit habt und was euch wichtig ist. Ordilo kann im Internet nach Ausflugszielen suchen und euch einen Vorschlag machen. Prüft vor der Abfahrt beim Veranstalter, ob noch Plätze frei sind und was ihr als Familie bezahlt.",
    sections: [
      {
        id: "frage",
        title: "Was schreibe ich, wenn der geplante Ausflug ins Wasser fällt?",
        body: `Freitagabend, für Samstag ist Dauerregen angesagt. Der Spielplatz fällt aus. Um 15 Uhr kommt Besuch, um 14 Uhr möchtet ihr wieder zu Hause sein. Mit dieser Frage hat Ordilo genug Anhaltspunkte für eine erste Auswahl.

Wenn sich das Wetter ändert, kannst du im selben Chat nachlegen. **„Mia möchte immer noch Sterne sehen. Für Samstag ist jetzt Regen angesagt. Such bitte eine Vorstellung für Siebenjährige in Hamburg und zeig mir die Seite des Veranstalters.“** Nenne den Tag mit Datum, wenn unklar ist, welches Wochenende gemeint ist. Einen automatischen Wetteralarm richtest du damit nicht ein.

**„Such im Internet zwei Ausflüge für Kinder in Hamburg bei Regen. Wir starten Samstag um 10 Uhr am Hauptbahnhof und wollen um 14 Uhr zurück sein. Was würdest du mit Bus und Bahn nehmen?“**

Der öffentliche Treffpunkt genügt. Lass eure genaue Adresse und die Namen der Kinder weg. Wenn der Eintritt entscheidend ist, ergänze im selben Text euer Budget und die Zahl der Erwachsenen und Kinder.`,
      },
      {
        id: "vergleich",
        title: "Wie wird aus zwei Vorschlägen eine Entscheidung?",
        body: `Angenommen, Ordilo schlägt ein Museum mit freiem Rundgang und eine Vorstellung mit festem Beginn vor. Die folgenden Zeiten sind erfunden und zeigen, warum sich das Nachrechnen lohnt.

| Samstagvormittag | Museum | Vorstellung |
| --- | --- | --- |
| Hinfahrt ab 10 Uhr | 25 Minuten | 40 Minuten |
| Vor Ort | Rundgang bis 12 Uhr | Beginn um 12 Uhr, Ende um 13 Uhr |
| Rückfahrt | 25 Minuten | 40 Minuten |
| Zurück am Bahnhof | 12:25 Uhr | 13:40 Uhr |
| Zeit bis 14 Uhr | 95 Minuten | 20 Minuten |

Wenn ihr vom Bahnhof noch eine halbe Stunde nach Hause braucht, fällt die Vorstellung raus. Beim Museum bleibt sogar Zeit fürs Mittagessen. Fragt bei der nächsten Suche direkt nach der **spätesten Rückfahrt**. Dann lässt sich auch ein längerer Hinweg gut einschätzen.`,
      },
      {
        id: "pruefen",
        title: "Was muss ich vor dem Losfahren selbst prüfen?",
        body: `- Gilt die Öffnungszeit für diesen Samstag oder nur für normale Wochenenden?
- Braucht ihr ein Zeitfenster und gibt es dafür noch Karten?
- Ist der Familienpreis günstiger als eure Einzelkarten?
- Gibt es auf der Rückfahrt eine Baustelle oder einen Ersatzbus?

Ordilo kann öffentliche Informationen nachschlagen. Eine Empfehlung reserviert keine Plätze. Wenn die Suche keine verlässliche Auskunft gibt, schaut beim Anbieter oder im Fahrplan nach. Für Hamburg findet ihr unten zwei direkte Anlaufstellen.`,
      },
      {
        id: "kalender",
        title: "Wie landet der Ausflug im Familienkalender?",
        body: `Habt ihr euch entschieden, schreibt eine eigene Nachricht mit Datum, Uhrzeit und Ziel. Zum Beispiel „Trag für Samstag von 10 bis 13 Uhr den Museumsbesuch in unseren Familienkalender ein.“ Prüft das Datum und bestätigt den Vorschlag im Chat, wenn er stimmt.

Ein [Hinweis vor dem Aufbruch](/ratgeber/whatsapp-erinnerung-einstellen) kann euch am Samstag noch an die Fahrkarten erinnern. Wenn die Websuche oder der Kalender für euren Chat nicht verfügbar ist, könnt ihr den Plan auch direkt im [Familienkalender](/ratgeber/familienkalender-organisieren) festhalten.`,
      },
    ],
    sources: [
      {
        title: "Hamburger Verkehrsverbund",
        url: "https://www.hvv.de/",
        note: "Fahrpläne und aktuelle Änderungen für die tatsächliche Verbindung.",
      },
      {
        title: "Hamburg Tourismus",
        url: "https://www.hamburg-tourism.de/",
        note: "Ausflugsziele in Hamburg. Die Beispielrechnung verwendet keine echten Veranstaltungsdaten.",
      },
      access,
    ],
    related: [briefing, "familienkalender-organisieren", reminders],
  },
  {
    slug: assistant,
    topic: "KI im Familienalltag",
    title: "KI-Assistent für Familien – was kann er übernehmen?",
    description:
      "Am Beispiel einer Klassenfahrt siehst du, wie ihr per WhatsApp den Elternbrief mit Terminen und Aufgaben verbindet und welche Entscheidungen bei euch bleiben.",
    updated: "2026-12-26",
    answer:
      "Ein KI-Assistent für Familien kann aus einem Elternbrief Fristen heraussuchen, Fragen zu gespeicherten Unterlagen beantworten und an offene Aufgaben erinnern. Ordilo kann sich mit deiner Erlaubnis auch von selbst melden, zum Beispiel vor dem Start in die Schulwoche.",
    sections: [
      {
        id: "klassenfahrt",
        title: "Was passiert mit dem Brief zur Klassenfahrt?",
        body: `Am Montag landet ein Zettel mit drei Daten auf dem Küchentisch. In unserem erfundenen Beispiel fährt die Klasse am 12. Juni los. Die Schule braucht aber schon am 8. Mai eine Unterschrift und bis 22. Mai die Anzahlung. Wer nur „Klassenfahrt“ in den Juni schreibt, sieht im Mai einen leeren Kalender.

Scanne alle Seiten und prüfe, ob der Abschnitt unter der gestrichelten Linie lesbar ist. Gerade da steht oft, **wohin die Rückmeldung muss**. Frag Ordilo per WhatsApp „Bis wann braucht die Schule was von uns?“ und vergleiche die Antwort mit der Fundstelle.

| Angabe im Brief | Was ihr eintragt | Wann es erledigt ist |
| --- | --- | --- |
| Rückmeldung bis 8. Mai | Am 7. Mai unterschreiben und in die Postmappe legen | Die Schule hat den Abschnitt |
| Anzahlung bis 22. Mai | Betrag und Empfänger prüfen, Zahlung rechtzeitig einplanen | Zahlung geprüft |
| Abfahrt 12. Juni, 8 Uhr | Treffpunkt und Zeit für den Weg eintragen | Abholung und Hinfahrt sind geklärt |`,
      },
      {
        id: "auswahl",
        title: "Wann reicht unser Familienkalender?",
        body: `Wenn beide die Daten schon kennen und vor allem wissen wollen, wer wann wo sein muss, reicht oft ein [gemeinsamer Kalender](/ratgeber/familienkalender-organisieren). Für das Packen eignet sich eine Liste, die ihr jedes Jahr wieder hervorholt.

Ein Assistent hilft bei der Frage, die später im Bus auftaucht. „Mussten wir Bettwäsche mitgeben?“ Dafür braucht er den passenden Brief und die Erlaubnis, ihn zu lesen. Fehlt die Packliste, bleibt diese Frage offen. Auch aus einer leeren Suche lässt sich kein „Nein“ ableiten.`,
      },
      {
        id: "verantwortung",
        title:
          "Wie verhindert ihr, dass doch wieder eine Person an alles denkt?",
        body: `Teilt die ganze Aufgabe auf. Wer die Anzahlung übernimmt, prüft auch den Betrag, kümmert sich um die Überweisung und hakt sie ab. Das [Wochenbriefing](/ratgeber/morgenbriefing-wochenplan-whatsapp) ist ein Anlass, offene Punkte zu besprechen. Es sagt euch nicht, ob die Schule das Geld erhalten hat.

Probiert es eine Woche mit einem Vorgang. Kann die zweite Person am Freitag sagen, was offen ist, wer es übernimmt und wo die letzte Nachricht der Schule liegt? Falls ihr noch suchen müsst, schaut zuerst nach unterschiedlichen Namen für dieselbe Fahrt und nach neueren Briefen mit Änderungen.`,
      },
    ],
    sources: [access, privacy],
    related: [setup, "kita-schulbriefe-organisieren", "mental-load-familie"],
  },
  {
    slug: setup,
    topic: "WhatsApp einrichten",
    title: "WhatsApp mit Ordilo verbinden und Zugriff prüfen",
    description:
      "So richtest du den Familienassistenten bei WhatsApp ein, prüfst die Freigabe und trennst deine Nummer wieder. Mit einem Test ohne private Unterlagen.",
    updated: "2026-12-26",
    answer:
      "Öffne in Ordilo im Browser die Familieneinstellungen, tippe auf „Verbindungen anzeigen“ und dann auf „WhatsApp verbinden“. Sende den vorbereiteten Code im Chat. Kehre zu Ordilo zurück, aktualisiere die Liste und prüfe deine Nummer, bevor du den Zugriff erlaubst.",
    sections: [
      {
        id: "vorher",
        title: "Was gebe ich schon mit dem ersten Klick frei?",
        body: `Über „Ordilo auf WhatsApp ausprobieren“ öffnest du den Chat. Wenn du die vorbereitete Nachricht sendest, kannst du Mias Woche ohne Konto durchspielen. WhatsApp verarbeitet dabei schon deine Nummer und die Nachricht. Die Geschichte verwendet feste Antworten. Schick noch keine persönlichen Daten. Für den Einstieg im Browser kannst du [Mias Woche direkt auf der Seite öffnen](/#whatsapp).

Die Verknüpfung für deine Familie beginnt im eigenen Ordilo-Konto. Starte sie selbst und verwende den vorbereiteten Chat. Sobald du den Code abschickst, verarbeitet WhatsApp (Meta) deine Nummer, die Nachricht und Versanddaten. Ordilo ordnet damit die Nummer deiner Anfrage zu.

**Wenn die Nummer nicht stimmt oder du die Anfrage nicht selbst gestartet hast, gib sie nicht frei.** Gerade auf einem gemeinsam genutzten Gerät lohnt sich der zweite Blick. Gib den Verbindungscode nicht an andere weiter.`,
      },
      {
        id: "zugriff",
        title: "Welche Familieninfos können im Chat auftauchen?",
        body: `Mit der Lesefreigabe kann Ordilo Aufgaben anzeigen. Zusammen mit deiner KI-Einwilligung können auch Familienprofile, Termine und bestätigte Dokumente in Antworten einfließen. Ordilo kann sich Angaben aus Text und Sprache für die Familie merken. Auch wer nur eine kurze Antwort sieht, kann dadurch etwas aus euren Unterlagen erfahren.

Prüfe vorab, wer deine Benachrichtigungen auf dem Sperrbildschirm lesen kann. Fragen, Auszüge und Sprachnachrichten können an OpenAI gehen. Schick keine Passwörter oder Zugangsdaten. Wenn ihr WhatsApp dafür nicht nutzen möchtet, bleibt bei der App oder im Browser.`,
      },
      {
        id: "test",
        title: "Wie teste ich die Verbindung ohne einen echten Brief?",
        body: `1. Lege in Ordilo für heute eine harmlose Testaufgabe wie „Kresse gießen“ an.
2. Sende „Was steht heute an?“ im verbundenen Chat.
3. Vergleiche die Antwort mit der Aufgabenliste und entferne den Testeintrag wieder.

Fehlt „WhatsApp verbinden“, lade zuerst die Verbindungen in den Familieneinstellungen. Bleibt die Schaltfläche aus, steht die Verknüpfung dort gerade nicht zur Verfügung. Erscheint nach dem Senden nur eine Anfrage, tippe auf „Aktualisieren“ und prüfe die offenen Freigaben.`,
      },
      {
        id: "trennen",
        title: "Wie entferne ich die Verbindung?",
        body: `Sende **„Stopp“** im Chat oder wähle **„Trennen“** in Ordilo. Bereits gesendete Nachrichten bleiben in WhatsApp. Dokumente, Aufgaben, Termine und geteilte Familieninfos bleiben in Ordilo, bis ihr sie dort löscht.

Willst du nur die täglichen Nachrichten abbestellen, reicht „Morgenbriefing aus“. Weitere Befehle findest du in der [Anleitung zu Briefings](/ratgeber/morgenbriefing-wochenplan-whatsapp).`,
      },
    ],
    sources: [
      access,
      privacy,
      {
        title: "WhatsApp · Datenschutzrichtlinie für die europäische Region",
        url: "https://www.whatsapp.com/legal/privacy-policy-eea",
        note: "Angaben des Messengers zur eigenen Datenverarbeitung.",
      },
    ],
    related: [reminders, briefing, "familienwissen-whatsapp"],
  },
  {
    slug: reminders,
    topic: "Erinnerungen",
    title: "WhatsApp-Erinnerung einstellen – mit Text oder Stimme",
    description:
      "Eine Erinnerung im Ordilo-Chat anlegen, Uhrzeit prüfen und bestätigen. Drei Nachrichten zum Ausprobieren und die Grenze für kurzfristige Erinnerungen.",
    updated: "2026-12-26",
    answer:
      "Schreib im verbundenen WhatsApp-Chat mit Ordilo zum Beispiel „Erinnere mich in 30 Minuten an die Sporttasche“. Prüfe Tag, Uhrzeit und Text. Tippe auf „Ja, erinner mich“. Eine einzelne Chat-Erinnerung ist bis zu 23 Stunden im Voraus möglich.",
    sections: [
      {
        id: "beispiele",
        title: "Wie formuliere ich die Erinnerung?",
        body: `Gib Ordilo eine Zeit und eine Handlung. „Turnen“ kann bedeuten, dass du losfahren, die Tasche packen oder das Kind abholen willst. Was soll auf dem Display stehen, wenn du gerade mit etwas anderem beschäftigt bist?

| Situation | Nachricht an Ordilo |
| --- | --- |
| Du stellst die Waschmaschine an | Erinnere mich in 90 Minuten an die Wäsche. |
| Du gehst gleich zum Training | Erinnere mich in 30 Minuten an die Sporttasche. |
| Der Zettel muss morgen mit | Erinnere mich morgen um 7 Uhr an den Schulbrief. |

Das letzte Beispiel passt, wenn es heute schon nach 8 Uhr ist. Zwischen heute 7 Uhr und morgen 7 Uhr liegen normalerweise 24 Stunden. Das wäre für diese Funktion zu früh.`,
      },
      {
        id: "sprache",
        title: "Kann ich eine Sprachnachricht schicken?",
        body: `Mit entsprechender Freigabe kannst du den Wunsch einsprechen. Sag die Uhrzeit möglichst deutlich. Gerade „viertel acht“ ist je nach Region missverständlich. „Sieben Uhr fünfzehn“ lässt sich im Vorschlag leichter prüfen.

**Lies die Uhrzeit in Ordilos Antwort.** Stimmt der Vorschlag nicht, tippe auf „Abbrechen“ und formuliere den Wunsch neu. Die Schaltfläche zum Bestätigen gilt höchstens 15 Minuten und verfällt spätestens zum geplanten Zeitpunkt. Eine alte Anfrage im Chat ist kein Nachweis für eine aktive Erinnerung.`,
      },
      {
        id: "spaeter",
        title: "Wie erinnere ich mich an etwas in drei Wochen?",
        body: `Lege eine Aufgabe mit Fälligkeit oder einen Kalendereintrag an. Für die Klassenfahrt braucht ihr vielleicht schon eine Woche vorher Geld für die Anzahlung. Tragt den Tag ein, an dem ihr handeln müsst. Vergleicht das Datum bei einer wichtigen Frist mit dem Original und plant einen zweiten Hinweis im Kalender ein.

Für einen regelmäßigen Überblick über mehrere Aufgaben kannst du ein [Morgenbriefing einrichten](/ratgeber/morgenbriefing-wochenplan-whatsapp). Das fasst den Tag zusammen. Eine Nachricht zu einer bestimmten Minute ist damit nicht zugesichert.`,
      },
    ],
    sources: [access, privacy],
    related: [
      "sprachnachricht-aufgabe",
      setup,
      briefing,
      "familienkalender-organisieren",
    ],
  },
  {
    slug: briefing,
    topic: "Tages- und Wochenplanung",
    title: "Morgenbriefing und Wochenplan per WhatsApp einrichten",
    description:
      "Mit diesen Ordilo-Befehlen bestellst du deinen Tagesplan oder Wochenüberblick per WhatsApp, passt die Uhrzeit an und schaltest Nachrichten wieder aus.",
    updated: "2026-12-26",
    answer:
      "Sende „Morgenbriefing an um 7:30“ an Ordilo in WhatsApp, wenn du jeden Morgen deine Aufgaben und Termine sehen möchtest. Für den Wochenüberblick schreibst du „Wochenbriefing an sonntags um 18:30“. Beides setzt eine verbundene Nummer und die Freischaltung für automatische Nachrichten voraus.",
    sections: [
      {
        id: "befehle",
        title: "Welche Befehle kann ich direkt kopieren?",
        body: `Sende jeweils eine Zeile als eigene Nachricht. Prüfe danach, welche Zeit Ordilo bestätigt. Für einen späteren Start kannst du den Befehl mit einer neuen Uhrzeit schicken.

| Dein Ziel | Text für den Chat |
| --- | --- |
| Jeden Morgen um halb acht planen | Morgenbriefing an um 7:30 |
| Den täglichen Überblick auf acht verschieben | Morgenbriefing an um 8 Uhr |
| Sonntags die nächste Woche besprechen | Wochenbriefing an sonntags um 18:30 |
| Aktive Zeiten nachsehen | Meine Briefings |
| Nur den täglichen Überblick beenden | Morgenbriefing aus |
| Nur den Wochenüberblick beenden | Wochenbriefing aus |

Mit „Stopp“ trennst du die gesamte Verbindung. Wenn du Ordilo weiter Fragen stellen willst, schalte die beiden Übersichten einzeln aus.`,
      },
      {
        id: "sonntag",
        title: "Warum lohnt sich der Blick auf die Woche schon am Sonntag?",
        body: `In unserem Beispiel steht für Mittwoch um 15 Uhr Schwimmen im Kalender. Der Elternabend beginnt um 17 Uhr. Auf dem Papier passt beides. Wer nach dem Schwimmen noch nach Hause fährt, Essen macht und die Kinder zur Betreuung bringt, sieht das vielleicht anders.

Geht beim Wochenüberblick drei Fragen durch. **Wer fährt? Was muss vorher fertig sein? Wer springt ein, wenn es später wird?** Haltet das Ergebnis bei der jeweiligen Aufgabe fest. Für Mittwochmorgen reicht dann ein kurzer Blick auf den Tagesplan. Eine [Wochenplan-Vorlage](/ratgeber/wochenplan-familie) hilft, wenn ihr diese Runde lieber am Küchentisch macht.`,
      },
      {
        id: "ausbleiben",
        title: "Was prüfe ich, wenn das Briefing fehlt?",
        body: `1. Sende „Meine Briefings“ und vergleiche Uhrzeit und Wochentag mit deiner Erwartung. Achte bei Reisen auf die Zeitzone.
2. Prüfe die [Verbindung und den Zugriff](/ratgeber/whatsapp-familienassistent-einrichten). Eine Antwort auf deine Frage bedeutet noch nicht, dass automatische Nachrichten freigeschaltet sind.
3. Sieh auch in den Mitteilungen der Ordilo-App nach. Außerhalb des WhatsApp-Antwortfensters kann Ordilo auf eine App-Benachrichtigung ausweichen, wenn dafür ein Gerät registriert ist.

Bei einer dringenden Abfahrt oder Abgabefrist hilft ein zusätzlicher Wecker. Für einen einzelnen Hinweis am selben Tag eignet sich eine [kurzfristige Erinnerung](/ratgeber/whatsapp-erinnerung-einstellen).`,
      },
    ],
    sources: [access, privacy],
    related: [reminders, "ausflug-mit-kindern-whatsapp", "wochenplan-familie"],
  },
];
