import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const choices = [
  [
    "Empfang bestätigen",
    "Den Erhalt auf dem angegebenen Weg bestätigen. Prüfe auch, ob es eine Umfrage gibt.",
  ],
  [
    "Antwort geben",
    "Die Antwort fristgerecht abschicken. Prüfe, ob auch bei einer Absage eine Rückmeldung nötig ist.",
  ],
  [
    "Unterschrift abgeben",
    "Offene Fragen klären, unterschreiben und den Abschnitt fristgerecht auf dem verlangten Weg abgeben.",
  ],
  [
    "Termin eintragen",
    "Zeit und Ort im Kalender prüfen. Bei einer Änderung den alten Eintrag ersetzen und allen Beteiligten Bescheid geben.",
  ],
  [
    "Kosten prüfen",
    "Nachsehen, ob schon eine Zahlung fällig ist. Fehlen Zahlungsangaben, einen Termin zum Nachfragen setzen.",
  ],
  [
    "Etwas mitbringen",
    "Am Vorabend die Sachen aus dem Brief bereitlegen und klären, wer sie mitnimmt.",
  ],
] as const;

const examples = {
  Bauernhof: {
    note: "Die Kita trifft sich am Mittwoch früher. Alle Erklärungen liegen vor. An die Kita geht nichts zurück.",
    tasks: [
      "Für den 20. Januar 2027 im Kalender 8:30 Uhr durch 8:10 Uhr am Gartentor ersetzen.",
      "Jo den neuen Treffpunkt und die Uhrzeit bestätigen lassen. Bei 20 Minuten Weg und 5 Minuten Puffer um 7:45 Uhr losgehen.",
    ],
  },
  Lesefest: {
    note: "Du hast den Erhalt schon bestätigt. Wegen deines Spätdienstes könnt ihr nicht zum Fest. Die Schule bittet auch bei einer Absage um eine Antwort.",
    tasks: [
      "Bis Dienstag, 19. Januar 2027, 18 Uhr in der Umfrage „Wir kommen nicht“ wählen und absenden.",
      "Prüfen, ob die App die Absage anzeigt. Für das Fest am Freitag brauchst du keinen Kalendereintrag.",
    ],
  },
  Klassenfahrt: {
    note: "Die Schule nennt 95 Euro. Die Frist im ersten Brief gilt für die Erklärung. Die Zahlungsangaben folgen später.",
    tasks: [
      "Die Erklärung zu Teilnahme und Kosten prüfen. Das unterschriebene Original bis Freitag, 22. Januar 2027, bei der Klassenleitung abgeben.",
      "Die Klassenfahrt vom 7. bis 9. Juni 2027 im Kalender vormerken.",
      "Eine eigene Erinnerung für den zweiten Brief setzen, etwa am 25. Januar. Das ist keine Zahlungsfrist.",
    ],
  },
};

const own = "Mein Brief";
type Mode = typeof own | keyof typeof examples;
const modes: Mode[] = [own, "Bauernhof", "Lesefest", "Klassenfahrt"];

export function LetterCheck() {
  const [mode, setMode] = useState<Mode>(own);
  const [selected, setSelected] = useState<string[]>([]);
  const [done, setDone] = useState<Partial<Record<Mode, string[]>>>({});
  const completed = done[mode] ?? [];
  const tasks = mode === own ? selected : examples[mode].tasks;
  const remaining = tasks.filter((task) => !completed.includes(task));
  const blank = mode === own && !tasks.length;

  function toggleChoice(task: string) {
    if (selected.includes(task)) {
      setSelected(selected.filter((item) => item !== task));
      setDone({ ...done, [own]: completed.filter((item) => item !== task) });
    } else {
      setSelected([...selected, task]);
    }
  }

  return (
    <>
      <p className="print:hidden">
        Nimm deinen Brief zur Hand oder probiere einen der drei Fälle aus. Du
        brauchst weder Namen noch ein Foto. Die Häkchen bleiben beim Wechsel
        erhalten, bis du die Seite neu lädst oder alles zurücksetzt.
      </p>
      <div
        role="group"
        aria-label="Brief wählen"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:hidden"
      >
        {modes.map((item) => (
          <Button
            key={item}
            type="button"
            variant={item === mode ? "default" : "outline"}
            className="px-1"
            aria-pressed={item === mode}
            onClick={() => setMode(item)}
          >
            {item}
          </Button>
        ))}
      </div>
      <p className="hidden font-semibold print:mt-2 print:block print:text-2xl">
        {mode === own ? "Mein Brief" : "Beispiel · " + mode}
      </p>
      {mode === own ? (
        <fieldset className="min-w-0 print:hidden">
          <legend className="mb-2 font-semibold">
            Was steht in deinem Brief?
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {choices.map(([label, task]) => (
              <label
                key={label}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded-ordilo-sm bg-muted px-3 py-2"
              >
                <input
                  type="checkbox"
                  className="focus-ring size-5 shrink-0 accent-primary"
                  checked={selected.includes(task)}
                  onChange={() => toggleChoice(task)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p>{examples[mode].note}</p>
      )}
      <p
        role="status"
        aria-atomic="true"
        className="font-semibold print:hidden"
      >
        {blank
          ? "Wähle oben aus, was zutrifft. Daraus entsteht deine Checkliste."
          : remaining.length
            ? `${mode} · ${remaining.length} von ${tasks.length} offen`
            : `${mode} · Alle ausgewählten Schritte abgehakt.`}
      </p>
      <fieldset className={blank ? "hidden print:block" : "min-w-0"}>
        <legend className="font-semibold">
          {blank ? "Was trifft zu?" : "Was hast du schon erledigt?"}
        </legend>
        {(blank ? choices.map(([, task]) => task) : tasks).map((task) => {
          const checked = completed.includes(task);
          return (
            <label
              className="flex min-h-12 cursor-pointer items-start gap-3 border-b py-3"
              key={task}
            >
              <input
                type="checkbox"
                className="focus-ring mt-1 size-5 shrink-0 accent-primary print:hidden"
                checked={checked}
                onChange={() =>
                  setDone({
                    ...done,
                    [mode]: checked
                      ? completed.filter((item) => item !== task)
                      : [...completed, task],
                  })
                }
              />
              <span aria-hidden="true" className="hidden shrink-0 print:inline">
                {checked ? "[x]" : "[  ]"}
              </span>
              {task}
            </label>
          );
        })}
      </fieldset>
      <p className="text-sm print:hidden">
        Halte für jede Rückgabe fest, wer sie bis wann übernimmt. Eine fehlende
        Frist klärst du mit der Einrichtung. Hier wird nichts verschickt.
      </p>
      <div className="hidden space-y-4 print:block">
        <p className="border-b pb-8">Wer übernimmt welche Rückgabe bis wann?</p>
        <p className="border-b pb-8">Wann und wo ist der Termin?</p>
        <p className="border-b pb-8">Wann hake ich nach?</p>
      </div>
      <details className="rounded-ordilo-sm bg-muted p-4 print:hidden">
        <summary className="focus-ring cursor-pointer font-semibold">
          Später daran denken mit Ordilo
        </summary>
        <p className="my-2 select-all">
          „Erinnere mich in 30 Minuten an den Elternbrief.“
        </p>
        <p>
          Schick den Satz bei Bedarf selbst im verbundenen WhatsApp-Chat an
          Ordilo. Prüfe Zeit und Text und tippe auf „Ja, erinner mich“. Eine
          einzelne{" "}
          <Link
            prefetch={false}
            className="focus-ring text-primary underline"
            href="/ratgeber/whatsapp-erinnerung-einstellen#beispiele"
          >
            WhatsApp-Erinnerung
          </Link>{" "}
          ist bis zu 23 Stunden im Voraus möglich. Für spätere Termine nutze
          deinen Kalender.
        </p>
      </details>
    </>
  );
}
