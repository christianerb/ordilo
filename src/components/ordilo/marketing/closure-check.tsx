import Link from "next/link";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { clockTime } from "@/lib/schemas/clock-time";
import { weekdays } from "@/lib/schemas/school-check";
import {
  checkClosure,
  interval,
  duration,
  type Times,
  type ClosureDay,
} from "@/lib/schemas/closure-check";

const empty = { from: "", until: "" };
const request = { ...empty, confirmed: false };
const blank = { free: false, need: empty, offers: [request, request] };
const free = { ...blank, free: true };
const shift = { free: false, need: { from: "06:30", until: "14:30" } };
const sample = [
  free,
  {
    ...shift,
    offers: [{ from: "06:15", until: "14:45", confirmed: true }, request],
  },
  {
    ...shift,
    offers: [
      { from: "07:15", until: "14:45", confirmed: true },
      { from: "06:20", until: "07:15", confirmed: false },
    ],
  },
  free,
  {
    ...shift,
    offers: [
      { from: "06:15", until: "14:10", confirmed: true },
      { from: "14:10", until: "14:45", confirmed: false },
    ],
  },
];

type Result = ReturnType<typeof checkClosure>;
const range = ({ from, until }: Times) => from + " bis " + until + " Uhr";
const labels = ["Betreuung mit Wegen", "Betreuungszeit 1", "Betreuungszeit 2"];
function status(result: Result) {
  switch (result.state) {
    case "blank":
      return "noch leer";
    case "free":
      return "kein Bedarf";
    case "invalid":
      return labels[result.field] + " prüfen";
    case "planned":
      return result.missing ? result.missing + " Min. offen" : "abgedeckt";
  }
}

function TimePair({
  index,
  value,
  change,
  invalid,
}: {
  index: number;
  value: Times;
  change: (times: Times) => void;
  invalid: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {(["from", "until"] as const).map((key, i) => {
        const label =
          index === 0 ? ["Abfahrt", "Rückkehr"][i] : ["Von", "Bis"][i];
        return (
          <label key={key} className="min-w-0 text-sm font-medium">
            {label}
            <Input
              inputMode="numeric"
              autoComplete="off"
              placeholder="HH:MM"
              maxLength={5}
              aria-label={index === 0 ? label : label + " · " + labels[index]}
              aria-invalid={invalid}
              aria-describedby={invalid ? "closure-result" : undefined}
              className="mt-1 bg-background tabular-nums md:text-base"
              value={value[key]}
              onChange={(event) => {
                const time = event.target.value;
                if (/^[0-9:]*$/.test(time)) change({ ...value, [key]: time });
              }}
              onBlur={() => {
                const parsed = clockTime.safeParse(value[key]);
                if (parsed.success && parsed.data !== value[key])
                  change({ ...value, [key]: parsed.data });
              }}
            />
          </label>
        );
      })}
    </div>
  );
}

function DayResult({ result }: { result: Result }) {
  if (result.state === "blank")
    return (
      <>
        Wann musst du los und wann bist du wieder da? Gib beide Zeiten ein, zum
        Beispiel 0630 und 1430.
      </>
    );
  if (result.state === "free")
    return <>Für diesen Tag brauchst du keine Betreuung.</>;
  if (result.state === "invalid")
    return (
      <>
        {labels[result.field]} prüfen. Gib beide Uhrzeiten ein, etwa 06:30 und
        14:30. Das Ende muss später am selben Tag liegen.
      </>
    );
  return (
    <>
      <p className="font-semibold">
        {result.missing
          ? result.missing + " Min. offen"
          : "Die ganze Zeit ist abgedeckt."}
      </p>
      <div
        aria-hidden="true"
        className="my-3 flex h-3 overflow-hidden rounded-full bg-background"
      >
        {result.segments.map((s) => (
          <span
            key={s.from}
            className={
              s.covered ? "bg-primary" : "border-y border-primary bg-background"
            }
            style={{ width: (100 * duration(s)) / duration(result.need) + "%" }}
          />
        ))}
      </div>
      {result.segments.map((s) => (
        <p key={s.from} className="tabular-nums">
          {s.covered ? "Zugesagt" : "Offen"} · {range(s)}
        </p>
      ))}
      {result.gaps.length > 0 && (
        <p className="mt-3 text-sm">
          Frag gezielt nach der offenen Zeit.{" "}
          <a
            className="focus-ring underline underline-offset-4"
            href="#nachhaken"
          >
            Nachrichten zum Kopieren
          </a>
        </p>
      )}
    </>
  );
}

const toggle =
  "focus-ring min-w-0 border border-border px-1 text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground";

export function ClosureCheck() {
  const [example, setExample] = useState(false);
  const [own, setOwn] = useState({ days: weekdays.map(() => blank), index: 0 });
  const [sam, setSam] = useState({ days: sample, index: 2 });
  const { days, index } = example ? sam : own;
  const update = example ? setSam : setOwn;
  const day = days[index];
  const week = days.map(checkClosure);
  const result = week[index];
  const missing = week.flatMap((r, i) =>
    r.state === "planned" && r.missing
      ? [weekdays[i] + " " + r.missing + " Min."]
      : [],
  );
  const reviewed = week.filter(
    (r) => r.state === "free" || r.state === "planned",
  ).length;
  const invalid = (field: number) =>
    result.state === "invalid" && result.field === field;
  function edit(patch: Partial<ClosureDay>) {
    update({
      index,
      days: days.map((d, i) => (i === index ? { ...d, ...patch } : d)),
    });
  }
  return (
    <>
      <div data-sentry-block="" className="space-y-4 print:hidden">
        <p>
          Wann fehlt dir jemand? Plane von der Abfahrt bis zur Rückkehr. Pro Tag
          kannst du zwei Betreuungszeiten eintragen. Nur feste Zusagen zählen.
        </p>
        <div
          className="grid grid-cols-2 gap-2"
          role="group"
          aria-label="Plan wählen"
        >
          <button
            type="button"
            className={toggle}
            aria-pressed={!example}
            onClick={() => setExample(false)}
          >
            Meine Woche
          </button>
          <button
            type="button"
            className={toggle}
            aria-pressed={example}
            onClick={() => setExample(true)}
          >
            Sams Woche
          </button>
        </div>
        {example && (
          <p className="text-sm">
            Beispiel vom 2. bis 6. August 2027. Jo prüft den früheren Start am
            Mittwoch. Opa kann Freitag länger bleiben. Bestätige seine zweite
            Zeit am Freitag.
          </p>
        )}
        <div
          role="group"
          aria-label="Wochentag"
          className="grid grid-cols-5 gap-1"
        >
          {week.map((r, i) => (
            <button
              type="button"
              key={i}
              aria-pressed={i === index}
              aria-label={weekdays[i] + ", " + status(r)}
              className={toggle}
              onClick={() => update({ days, index: i })}
            >
              {weekdays[i].slice(0, 2)}
            </button>
          ))}
        </div>
        <p className="text-sm font-semibold" aria-live="polite">
          {reviewed} von 5 Tagen geprüft
          {missing.length > 0
            ? " · Offen · " + missing.join(" · ")
            : reviewed === 5
              ? " · Keine Lücke"
              : null}
        </p>
        <div key={index + ":" + example} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">{weekdays[index]}</h3>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={day.free}
                onChange={(e) => edit({ free: e.target.checked })}
                className="focus-ring size-5 accent-primary"
              />
              Keine Betreuung nötig
            </label>
          </div>
          {!day.free && (
            <>
              <TimePair
                index={0}
                value={day.need}
                invalid={invalid(0)}
                change={(need) => edit({ need })}
              />
              <p className="text-sm">
                Uhrzeiten ohne Namen, etwa 07:15 oder 0715. Lass ungenutzte
                Zeiten leer. Ändert sich eine Zusage, setze den Haken neu.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {day.offers.map((offer, i) => {
                  const replace = (times: Times, confirmed: boolean) =>
                    edit({
                      offers: day.offers.map((o, j) =>
                        j === i ? { ...times, confirmed } : o,
                      ),
                    });
                  return (
                    <fieldset
                      key={i}
                      className="min-w-0 rounded-ordilo-sm bg-muted px-3 pb-1"
                    >
                      <legend className="float-left mb-1 w-full pt-3 font-semibold">
                        {labels[i + 1]}
                      </legend>
                      <div className="clear-both">
                        <TimePair
                          index={i + 1}
                          value={offer}
                          invalid={invalid(i + 1)}
                          change={(times) => replace(times, false)}
                        />
                        <label className="mt-1 flex min-h-11 items-center gap-2 text-sm">
                          <input
                            aria-label={labels[i + 1] + " fest zugesagt"}
                            className="focus-ring size-5 accent-primary"
                            type="checkbox"
                            checked={offer.confirmed}
                            disabled={!interval.safeParse(offer).success}
                            onChange={(e) => replace(offer, e.target.checked)}
                          />
                          Fest zugesagt
                        </label>
                      </div>
                    </fieldset>
                  );
                })}
              </div>
            </>
          )}
        </div>
        <div id="closure-result" role="status" aria-atomic="true">
          <DayResult result={result} />
        </div>
        <details className="rounded-ordilo-sm bg-muted p-4">
          <summary className="focus-ring cursor-pointer font-semibold">
            Wie denke ich ans Nachfragen?
          </summary>
          <p className="mt-2">
            Trag einen eigenen Termin für den Rückruf ein. Sam fragt am 4. Juni
            um 12 Uhr nach, obwohl die Betreuung erst am 4. August nötig ist.
            Für die nächsten 23 Stunden kannst du im verbundenen Ordilo-Chat
            eine{" "}
            <Link
              prefetch={false}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring underline underline-offset-4"
              href="/ratgeber/whatsapp-erinnerung-einstellen#beispiele"
            >
              WhatsApp-Erinnerung<span className="sr-only"> (neuer Tab)</span>
            </Link>{" "}
            anlegen.
          </p>
          <p className="mt-2">
            Schreib zum Beispiel „Erinnere mich in 30 Minuten ans Nachfragen“.
            Prüfe die Uhrzeit und tippe auf „Ja, erinner mich“. Der Planer
            selbst sendet nichts.
          </p>
        </details>
      </div>
      <div
        data-sentry-block=""
        className="hidden print:block print:leading-snug"
      >
        <h3 className="mb-4 mt-1 text-lg font-semibold">
          {example
            ? "Sams Woche · Beispiel vom 2. bis 6. August 2027"
            : "Meine Woche ab __________________"}
        </h3>
        {week.map((r, i) => (
          <div
            key={i}
            className="min-h-[41mm] break-inside-avoid border-t border-primary py-3 tabular-nums"
          >
            <div className="mb-2 flex items-baseline justify-between gap-2 font-semibold text-primary">
              <p className="text-lg">{weekdays[i]}</p>
              {r.state !== "blank" && <p>{status(r)}</p>}
            </div>
            {r.state === "planned" && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <p>Bedarf · {range(r.need)}</p>
                  <div>
                    {r.slots.map((s, j) => (
                      <p key={j}>
                        {s.confirmed ? "Zugesagt" : "Unbestätigt"} · {range(s)}
                      </p>
                    ))}
                  </div>
                </div>
                {r.gaps.length > 0 && (
                  <p className="font-semibold">
                    Offen · {r.gaps.map(range).join(" und ")}
                  </p>
                )}
              </>
            )}
            {(r.state === "blank" || r.state === "invalid") && (
              <>
                <p>
                  Bedarf _____________________ &nbsp; Zugesagt von / bis
                  __________________________
                </p>
                <p className="mt-2">
                  Offen
                  __________________________________________________________________
                </p>
              </>
            )}
            {r.state !== "free" && (
              <p className="mt-2 flex items-baseline gap-3">
                Wer fragt wann nach?
                <span className="grow border-b border-current" />
              </p>
            )}
          </div>
        ))}
        <p className="border-t border-primary pt-2 text-sm">
          Plane von der Abfahrt bis zur Rückkehr. Rechne nur mit festen Zusagen.
        </p>
      </div>
    </>
  );
}
