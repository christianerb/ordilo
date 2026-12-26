"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, RotateCcw } from "lucide-react";
import Link from "next/link";
import Image from "next/image";

const examples = [
  {
    label: "Merken",
    title: "Wann war noch mal Schwimmen?",
    art: "kalender",
    message: null,
    reply: "Hab ich mir gemerkt.",
    next: "Eine Woche später",
    laterMessage: "Wann hat Mia Schwimmen?",
    laterReply: (hour: number) => `Donnerstags um ${hour} Uhr.`,
    note: "Mit deiner Freigabe merkt sich Ordilo die Trainingszeit von selbst. Eine normale Nachricht reicht.",
    guide: "familienwissen-whatsapp",
    link: "Was sich Ordilo merkt und wie du es änderst",
  },
  {
    label: "Mitdenken",
    title: "Der Zettel für morgen",
    art: "schulbrief",
    message: "Hinweise an",
    reply:
      "Ich melde mich, wenn sich Termine überschneiden oder am Nachmittag noch etwas offen ist.",
    next: "Später am Nachmittag",
    laterReply:
      "Morgen muss der Zettel für die Klassenfahrt zurück. Hast du schon unterschrieben?",
    note: "Ordilo schickt dir höchstens einen solchen Hinweis am Tag und hält eure Ruhezeiten ein. Mit „Hinweise aus“ beendest du sie.",
    guide: "mental-load-familie",
    link: "So teilt ihr die Denkarbeit in der Familie",
  },
  {
    label: "Ideen finden",
    title: "Samstag im Regen",
    art: "familie",
    message:
      "Samstag regnet’s in Hamburg. Such uns was für die Kinder, am liebsten mit Zügen.",
    reply:
      "Wie wär’s mit dem Miniatur Wunderland? Da fahren die Züge von Hamburg bis in die Alpen.",
    next: "Noch eine Idee?",
    laterMessage: "Leider ausgebucht. Was geht noch?",
    laterReply:
      "Im Planetarium im Stadtpark gibt’s auch Kinderprogramme. Soll ich nach dem Spielplan schauen?",
    note: "Ordilo kann im Internet für euch nachsehen und Vorschläge machen. Prüft Preise und freie Plätze direkt beim Anbieter.",
    guide: "ausflug-mit-kindern-whatsapp",
    link: "So plant ihr einen Ausflug im Chat",
  },
  {
    label: "Tagesplan",
    next: "Am nächsten Morgen",
    laterReply: (hour: number) =>
      `Guten Morgen! Heute um ${hour} Uhr hat Mia Schwimmen. Denk auch an die Unterschrift für die Klassenfahrt.`,
    title: "Was steht heute an?",
    art: "erinnerung",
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
    title: "Wo hält der Bus?",
    art: "schulbrief",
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
    title: "Bloß die Tasche nicht vergessen",
    art: "erinnerung",
    message: "Erinnere mich in 30 Minuten an die Sporttasche.",
    reply: "Soll ich dich heute um 14:30 Uhr hier an „Sporttasche“ erinnern?",
    note: "Prüfe die Uhrzeit und tippe im Chat auf „Ja, erinner mich“. Einzelne Erinnerungen gehen bis zu 23 Stunden im Voraus.",
    guide: "whatsapp-erinnerung-einstellen",
    link: "Erinnerungen richtig einstellen",
  },
];

export function AgentDemo() {
  const [selected, setSelected] = useState(0);
  const [hour, setHour] = useState(15);
  const [later, setLater] = useState(false);
  const example = examples[selected];
  const followUp =
    typeof example.laterReply === "function"
      ? example.laterReply(hour)
      : example.laterReply;

  function choose(index: number) {
    setSelected((index + examples.length) % examples.length);
    setLater(false);
  }

  return (
    <div className="mx-auto max-w-[54rem] text-[#153e35]">
      <div className="mx-auto flex max-w-[26rem] items-center justify-between border-b border-[#153e35]/15 pb-2">
        <button
          type="button"
          className="focus-ring flex size-11 cursor-pointer items-center justify-center"
          onClick={() => choose(selected - 1)}
          aria-label="Vorheriges Beispiel"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </button>
        <label className="relative flex min-h-11 items-center gap-1 text-[15px] font-medium focus-within:ring-2">
          Beispiel {selected + 1} von {examples.length}
          <ChevronDown className="size-4" aria-hidden="true" />
          <select
            aria-label="Chatbeispiel auswählen"
            className="absolute inset-0 w-full cursor-pointer opacity-0"
            value={selected}
            onChange={(event) => choose(Number(event.target.value))}
          >
            {examples.map(({ label, title }, index) => (
              <option value={index} key={label}>
                {label} · {title}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="focus-ring flex size-11 cursor-pointer items-center justify-center"
          onClick={() => choose(selected + 1)}
          aria-label="Nächstes Beispiel"
        >
          <ArrowRight aria-hidden="true" className="size-5" />
        </button>
      </div>
      <div className="grid items-center gap-7 md:mt-12 md:grid-cols-2 md:gap-14">
        <div className="text-center">
          <Image
            key={example.art}
            src={`/ordilo-${example.art}.webp`}
            width={640}
            height={640}
            alt=""
            className="mx-auto size-40 mix-blend-multiply md:size-60"
            sizes="(min-width:768px) 240px, 160px"
          />
          <h2
            id="whatsapp-heading"
            className="family-display mx-auto max-w-[21rem] text-[2.4rem] sm:text-[2.8rem]"
          >
            {example.title}
          </h2>
        </div>
        <div className="mx-auto w-full max-w-[25rem]">
          <div className="space-y-4 text-base leading-snug text-[#1b3029]">
            <div className="flex flex-col gap-3">
              <p className="max-w-[89%] self-end rounded-[19px] rounded-br-[5px] bg-[#ddf3ce] px-4 py-3">
                {example.message ?? (
                  <>
                    Mia hat jetzt donnerstags um{" "}
                    <label className="relative inline-flex items-center gap-0.5 font-semibold underline decoration-[#153e35]/40 underline-offset-4 focus-within:ring-2">
                      {hour} Uhr{" "}
                      <ChevronDown aria-hidden="true" className="size-4" />
                      <select
                        aria-label="Uhrzeit fürs Schwimmen"
                        value={hour}
                        onChange={(event) => {
                          setHour(Number(event.target.value));
                          setLater(false);
                        }}
                        className="absolute inset-x-0 top-1/2 h-11 w-full -translate-y-1/2 cursor-pointer opacity-0"
                      >
                        {[15, 16, 17].map((time) => (
                          <option key={time} value={time}>
                            {time} Uhr
                          </option>
                        ))}
                      </select>
                    </label>{" "}
                    Schwimmen.
                  </>
                )}
              </p>
              <Reply key={example.label + hour} text={example.reply} />
            </div>
            <div aria-live="polite">
              {later && (
                <div className="flex flex-col gap-3">
                  {example.laterMessage && (
                    <p className="landing-app-reveal max-w-[89%] self-end rounded-[19px] rounded-br-[5px] bg-[#ddf3ce] px-4 py-3">
                      {example.laterMessage}
                    </p>
                  )}
                  <Reply text={followUp} />
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            className="focus-ring press-scale mx-auto mt-5 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#153e35] px-6 text-[15px] font-semibold text-white"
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
          <details className="mt-4 text-center text-sm text-[#52615e]">
            <summary className="focus-ring cursor-pointer py-3">
              So funktioniert’s in WhatsApp
            </summary>
            <p className="leading-relaxed">{example.note}</p>
            <Link
              href={`/ratgeber/${example.guide}`}
              className="focus-ring mt-2 inline-block font-semibold underline underline-offset-4"
            >
              {example.link}
            </Link>
          </details>
        </div>
      </div>
      <p className="mt-4 text-center text-sm text-[#52615e]">
        Demo mit Beispieldaten. Es wird nichts verschickt.
      </p>
    </div>
  );
}

function Reply({ text }: { text: string }) {
  return (
    <div className="relative max-w-[91%] self-start">
      <span
        aria-hidden="true"
        className="demo-typing absolute flex gap-1 rounded-xl rounded-tl-sm bg-[#f1eee6] p-3.5 text-[var(--petrol)]"
      >
        <i />
        <i />
        <i />
      </span>
      <p className="demo-reply landing-app-reveal rounded-[19px] rounded-bl-[5px] bg-[#f1eee6] px-4 py-3">
        <strong className="mb-1 block text-sm font-semibold text-[#276858]">
          Ordilo
        </strong>
        <span>{text}</span>
      </p>
    </div>
  );
}
