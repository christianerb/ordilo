"use client";

import { useState } from "react";
import {
  ArrowRight,
  BellRing,
  FileText,
  CalendarClock,
  Search,
  Sunrise,
  Backpack,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { OrdiloMark } from "../ordilo-mark";

const examples = [
  {
    label: "Merken",
    icon: Backpack,
    message: "Merk dir: Mia hat donnerstags um 15 Uhr Schwimmen.",
    reply: "Hab ich mir gemerkt.",
    next: "Eine Woche später",
    laterMessage: "Wann hat Mia Schwimmen?",
    laterReply: "Donnerstags um 15 Uhr.",
    note: "Mit deiner Freigabe kann sich Ordilo solche Infos für eure Familie merken. Frag im Chat „Was hast du dir gemerkt?“",
    guide: "familienwissen-whatsapp",
    link: "Was sich Ordilo merkt und wie du es änderst",
  },
  {
    label: "Mitdenken",
    icon: CalendarClock,
    message: "Hinweise an",
    reply:
      "Alles klar! Ich melde mich, falls sich Termine überschneiden oder am Nachmittag noch Aufgaben für heute offen sind.",
    next: "Später am Nachmittag",
    laterReply:
      "Für heute ist noch eine Aufgabe offen. Denk an die Unterschrift für Mias Klassenfahrt.",
    note: "Ordilo schickt dir höchstens einen solchen Hinweis am Tag und hält eure Ruhezeiten ein. Mit „Hinweise aus“ beendest du sie.",
    guide: "mental-load-familie",
    link: "So teilt ihr die Denkarbeit in der Familie",
  },
  {
    label: "Ideen finden",
    icon: Search,
    message:
      "Such mal im Internet. Was können wir Samstag bei Regen in Hamburg mit Kindern machen?",
    reply:
      "Ich würde ins Miniatur Wunderland gehen. Da könnt ihr in eurem Tempo durch die kleinen Welten laufen. Schaut vorher nach freien Zeitfenstern.",
    next: "Eine Alternative suchen",
    laterMessage: "Welche Idee hast du noch für Hamburg bei Regen?",
    laterReply:
      "Wie wäre es mit dem Planetarium im Stadtpark? Schaut, welche Vorstellung zum Alter der Kinder passt.",
    note: "Ordilo kann im Internet für euch nachsehen und Vorschläge machen. Prüft Preise und freie Plätze direkt beim Anbieter.",
    guide: "ausflug-mit-kindern-whatsapp",
    link: "So plant ihr einen Ausflug im Chat",
  },
  {
    label: "Tagesplan",
    next: "Am nächsten Morgen",
    laterReply:
      "Guten Morgen! Heute um 15 Uhr hat Mia Schwimmen. Denk auch an die Unterschrift für die Klassenfahrt.",
    icon: Sunrise,
    message: "Morgenbriefing an um 7:30",
    reply:
      "Alles klar! Ich schicke dir dein Morgenbriefing täglich gegen 07:30 Uhr.",
    note: "Mit „Meine Briefings“ prüfst du die Uhrzeit. „Morgenbriefing aus“ beendet den täglichen Überblick.",
    guide: "morgenbriefing-wochenplan-whatsapp",
    link: "Alle Befehle für deine Briefings",
  },
  {
    label: "Schulbrief",
    next: "Nachfragen",
    laterMessage: "Und wann kommt der Bus zurück?",
    laterReply:
      "Im Elternbrief steht Freitag gegen 16 Uhr. Der Bus hält wieder vor der Turnhalle.",
    icon: FileText,
    message: "Wo fährt der Bus zur Klassenfahrt ab?",
    reply:
      "Laut Elternbrief trifft sich Mias Klasse um 8 Uhr vor der Turnhalle. Der Bus fährt um 8:15 Uhr ab.",
    note: "Für Fragen zu bestätigten Briefen braucht Ordilo deine Lesefreigabe und KI-Einwilligung.",
    guide: "ki-assistent-familie",
    link: "Wie ihr die Klassenfahrt plant",
  },
  {
    label: "Erinnerung",
    next: "Ja, erinner mich",
    laterReply: "14:30 Uhr · Denk an die Sporttasche!",
    icon: BellRing,
    message: "Erinnere mich in 30 Minuten an die Sporttasche.",
    reply: "Soll ich dich heute um 14:30 Uhr hier an „Sporttasche“ erinnern?",
    note: "Prüfe die Uhrzeit und tippe im Chat auf „Ja, erinner mich“. Einzelne Erinnerungen gehen bis zu 23 Stunden im Voraus.",
    guide: "whatsapp-erinnerung-einstellen",
    link: "Erinnerungen richtig einstellen",
  },
];

export function AgentDemo() {
  const [selected, setSelected] = useState(0);
  const [later, setLater] = useState(false);
  const example = examples[selected];
  const message = later ? example.laterMessage : example.message;
  return (
    <div className="grid items-start gap-8 lg:min-h-[25rem] lg:grid-cols-[1fr_1.1fr] lg:gap-16">
      <div>
        <h2
          id="whatsapp-heading"
          className="text-3xl font-semibold leading-tight tracking-[-0.03em] text-[var(--petrol-darker)] sm:text-5xl"
        >
          Weniger im Kopf behalten.
        </h2>
        <p className="mt-4 max-w-md text-lg leading-relaxed">
          Ein Foto vom Schulbrief, eine PDF oder eine Sprachnachricht reichen.
          Ordilo hilft im Chat weiter und sucht für euch auch im Internet.
          Probier die Beispiele aus.
        </p>
        <div
          role="group"
          aria-label="Chatbeispiel auswählen"
          className="mt-6 flex flex-wrap gap-2"
        >
          {examples.map(({ label, icon: Icon }, index) => (
            <button
              type="button"
              key={label}
              aria-pressed={selected === index}
              onClick={() => {
                setSelected(index);
                setLater(false);
              }}
              className="focus-ring press-scale flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-[var(--petrol)] transition-colors hover:bg-[var(--sand)] aria-pressed:bg-[var(--petrol)] aria-pressed:text-white"
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>
      <div aria-live="polite" aria-atomic="true">
        <p className="mb-3 text-sm text-[var(--mist-dark)]">
          Beispielchat · erfundene Daten
        </p>
        <div key={example.label + later} className="flex flex-col gap-3">
          {message && (
            <p className="landing-app-reveal landing-app-reveal--question max-w-[90%] self-end rounded-ordilo-md rounded-tr-sm bg-[var(--petrol)] px-5 py-3 text-white">
              {message}
            </p>
          )}
          <div className="landing-app-reveal landing-app-reveal--answer max-w-[92%] self-start rounded-ordilo-md rounded-bl-sm bg-white px-5 py-4 shadow-card">
            <div className="mb-1 flex items-center gap-1 font-semibold text-[var(--petrol)]">
              <OrdiloMark size={24} animate={false} /> Ordilo
            </div>
            {later ? example.laterReply : example.reply}
          </div>
        </div>
        <button
          type="button"
          className="focus-ring mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-ordilo-sm border border-[var(--petrol)]/30 px-4 text-sm font-semibold text-[var(--petrol)] hover:bg-white"
          onClick={() => setLater(!later)}
        >
          {later ? (
            <>
              <RotateCcw className="size-4" aria-hidden="true" /> Nochmal
              ansehen
            </>
          ) : (
            <>
              {example.next}{" "}
              <ArrowRight className="size-4" aria-hidden="true" />
            </>
          )}
        </button>
        <div className="mt-4 space-y-3">
          <p className="text-sm leading-relaxed text-[var(--mist-dark)]">
            {example.note}
          </p>
          <Link
            className="focus-ring inline-flex items-center gap-2 self-start text-sm font-semibold text-[var(--petrol)] hover:underline"
            href={`/ratgeber/${example.guide}`}
          >
            {example.link}{" "}
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
