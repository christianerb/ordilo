"use client";

import { useRef, useState } from "react";
import { Clock3 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { clockTime } from "@/lib/schemas/clock-time";
import {
  checkHandover,
  clock,
  type Handover,
} from "@/lib/schemas/handover-check";

const blank = {
  shift: "",
  travel: "",
  care: "",
  from: "",
  until: "",
  confirmed: false,
};
const example = {
  shift: "16:45",
  travel: "30",
  care: "17:00",
  from: "16:50",
  until: "17:30",
  confirmed: false,
};

function duration(value: number) {
  return value === 1 ? "1 Minute" : value + " Minuten";
}

function Result({
  result,
  confirmed,
}: {
  result: ReturnType<typeof checkHandover>;
  confirmed: boolean;
}) {
  if (result.arrival === undefined) return <p>{result.error}</p>;
  const { arrival, gap, open } = result;
  const remaining = open.reduce((total, [a, b]) => total + b - a, 0);
  return (
    <>
      <p className="text-sm font-semibold tabular-nums">
        Ankunft um {clock(arrival)} Uhr
      </p>
      <p className="text-2xl font-semibold tracking-tight">
        {gap < 0
          ? duration(-gap) + " Zeit bis zur Übergabe"
          : gap === 0
            ? "Pünktlich, ohne Puffer"
            : remaining
              ? duration(remaining) + " offen"
              : "Die Zusage deckt die Lücke ab"}
      </p>
      {gap <= 0 ? (
        <p>Bei Verspätung gleich anrufen und klären, wer beim Kind bleibt.</p>
      ) : remaining ? (
        <>
          <p>
            Wer übernimmt{" "}
            {open
              .map(([a, b]) => "von " + clock(a) + " bis " + clock(b) + " Uhr")
              .join(" und ")}
            ?
          </p>
          {result.error ? (
            <p>{result.error}</p>
          ) : result.overlap === false ? (
            <p>Die Vertretung liegt außerhalb der Lücke.</p>
          ) : confirmed ? (
            <p>
              Die Zusage reicht nur für einen Teil der Zeit. Klärt auch die
              übrige Betreuung.
            </p>
          ) : (
            <p>Bis die Vertretung zusagt, bleibt die ganze Zeit offen.</p>
          )}
        </>
      ) : (
        <p>
          {result.handover
            ? duration(result.handover) + " für die Übergabe."
            : "Die Übergabe muss genau pünktlich klappen."}{" "}
          {result.buffer
            ? duration(result.buffer) + " Reserve bei Verspätung."
            : "Keine Reserve bei Verspätung."}
        </p>
      )}
    </>
  );
}

export function HandoverCheck() {
  const [plan, setPlan] = useState<Handover>(example);
  const first = useRef<HTMLInputElement>(null);
  const [sample, setSample] = useState(true);
  const result = checkHandover(plan);
  const needsCover = result.gap !== undefined && result.gap > 0;
  const empty = !plan.shift && !plan.travel && !plan.care;

  function field(key: Exclude<keyof Handover, "confirmed">, label: string) {
    const travel = key === "travel";
    return (
      <label
        className={
          "min-w-0 text-sm font-semibold" +
          (key === "care" ? " col-span-2 sm:col-span-1" : "")
        }
      >
        {label}
        <Input
          ref={key === "shift" ? first : undefined}
          className="mt-1 h-11 border-primary/60 bg-background font-normal tabular-nums md:text-base"
          type="text"
          autoComplete="off"
          inputMode="numeric"
          placeholder={travel ? "Minuten" : "HH:MM"}
          value={plan[key]}
          onChange={(event) => {
            const value = event.target.value;
            setSample(false);
            const baseChanged = key !== "from" && key !== "until";
            setPlan({
              ...plan,
              [key]: (travel ? /^\d{0,3}$/ : /^[0-9:]{0,5}$/).test(value)
                ? value
                : "",
              confirmed: false,
              ...(sample && baseChanged ? { from: "", until: "" } : {}),
            });
          }}
          onBlur={() => {
            if (travel) return;
            const parsed = clockTime.safeParse(plan[key]);
            if (parsed.success && parsed.data !== plan[key])
              setPlan({ ...plan, [key]: parsed.data });
          }}
        />
      </label>
    );
  }

  return (
    <div
      className="mt-5 space-y-4 rounded-ordilo-md bg-muted p-4 sm:p-6"
      role="group"
      aria-label="Übergabe nach der Schicht"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <Clock3 size={20} aria-hidden="true" />
          {sample ? "Beispiel vom 19. Januar" : "Deine Zeiten"}
        </h3>
        <button
          type="button"
          className="focus-ring min-h-11 text-sm font-semibold text-primary underline underline-offset-4"
          onClick={() => {
            setSample(empty);
            setPlan(empty ? example : blank);
            first.current?.focus();
          }}
        >
          {empty
            ? "Beispiel laden"
            : sample
              ? "Eigene Zeiten eintragen"
              : "Zeiten löschen"}
        </button>
      </div>
      <p className="text-sm">
        Für einen Tag. Gib zum Beispiel 1645 für 16:45 Uhr ein. Plane beim Weg
        auch Wartezeiten ein.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {field("shift", "Schichtende")}
        {field("travel", "Weg in Minuten")}
        {field("care", "Betreuung bis")}
      </div>
      {needsCover && (
        <fieldset className="min-w-0">
          <legend className="mb-2 font-semibold">
            Vertretung, falls angefragt
          </legend>
          <div className="grid grid-cols-2 gap-3">
            {field("from", "Vertretung von")}
            {field("until", "Vertretung bis")}
          </div>
          <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-primary"
              disabled={!result.overlap}
              checked={plan.confirmed}
              onChange={(event) =>
                setPlan({ ...plan, confirmed: event.target.checked })
              }
            />
            Die Vertretung hat für diese Zeit zugesagt.
          </label>
        </fieldset>
      )}
      <div
        role="status"
        aria-atomic="true"
        className="space-y-1 rounded-ordilo-sm bg-[var(--paper)] p-4 leading-relaxed"
      >
        {empty ? (
          "Trage Schichtende, Weg und Betreuungsende ein."
        ) : (
          <Result result={result} confirmed={plan.confirmed} />
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Die Zeiten bleiben nur auf dieser Seite. Der Check sendet keine
        Nachricht und richtet keine Erinnerung ein.
      </p>
    </div>
  );
}
