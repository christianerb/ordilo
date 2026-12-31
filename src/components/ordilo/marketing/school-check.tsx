import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clockTime } from "@/lib/schemas/clock-time";
import { Input } from "@/components/ui/input";
import {
  checkSchoolDay,
  weekdays,
  type SchoolDay,
  type SchoolPlan,
} from "@/lib/schemas/school-check";

const blank = {
  end: "",
  lunch: "",
  pickup: "",
  care: false,
  person: false,
  allowed: false,
};
const example = { ...blank, end: "11:30", lunch: "12:15", pickup: "15:00" };
const fields = [
  ["end", "Schulschluss"],
  ["lunch", "Mittagessen"],
  ["pickup", "Abholung"],
] as const;

function Question({ text }: { text: string }) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Kopiert. Es wurde nichts gesendet.");
    } catch {
      setFeedback("Markiere den Text und kopiere ihn von Hand.");
    }
  }
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">So kannst du fragen</h3>
      <p className="select-all">{text}</p>
      <Button type="button" variant="outline" onClick={copy}>
        <Copy aria-hidden="true" />
        Frage kopieren
      </Button>
      <p className="text-sm" aria-live="polite">
        {feedback}
      </p>
    </div>
  );
}

export function SchoolCheck() {
  const [day, setDay] = useState<SchoolDay>("Dienstag");
  const [plans, setPlans] = useState<Partial<Record<SchoolDay, SchoolPlan>>>(
    {},
  );
  const sample = day === "Dienstag" && !plans[day];
  const plan = plans[day] ?? (sample ? example : blank);
  const result = checkSchoolDay(day, plan);
  const empty = !plan.end && !plan.lunch && !plan.pickup;

  const week = weekdays.map((name) => {
    const entry = plans[name];
    const checked =
      entry && (entry.end || entry.lunch || entry.pickup)
        ? checkSchoolDay(name, entry)
        : undefined;
    return { name, checked };
  });

  function update(changes: Partial<SchoolPlan>) {
    setPlans({ ...plans, [day]: { ...plan, ...changes } });
  }

  return (
    <>
      <div className="space-y-4 print:hidden">
        <p>
          Prüfe jeden Schultag einzeln. Trage die Zeiten ohne Namen ein. Lass
          das Mittagessen frei, wenn du die Zeit nicht kennst.
        </p>
        <div
          role="group"
          aria-label="Schultag"
          className="grid grid-cols-5 gap-1"
        >
          {week.map(({ name, checked }) => {
            const done = checked?.missing?.length === 0;
            const state = done ? "geklärt" : checked ? "offen" : "unbearbeitet";
            return (
              <button
                key={name}
                type="button"
                aria-label={name + ", " + state}
                className="focus-ring flex min-w-0 items-center justify-center gap-0.5 border border-border text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                onClick={() => setDay(name)}
                aria-pressed={day === name}
              >
                {name.slice(0, 2)}
                {done && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-lg font-semibold">
            {day}
            {sample && " · Beispielzeiten"}
          </legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {fields.map(([key, title]) => (
              <label
                key={key}
                className={
                  "min-w-0 text-sm font-semibold " +
                  (key === "pickup" ? "col-span-2 sm:col-span-1" : "")
                }
              >
                {title}
                <Input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={5}
                  placeholder="HH:MM"
                  className="mt-1 bg-background font-normal tabular-nums md:text-base"
                  value={plan[key]}
                  onBlur={() => {
                    const parsed = clockTime.safeParse(plan[key]);
                    if (parsed.success && plan[key] !== parsed.data)
                      update({ [key]: parsed.data });
                  }}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (!/^[0-9:]{0,5}$/.test(value)) return;
                    update({
                      [key]: value,
                      care: false,
                      ...(key === "lunch"
                        ? {}
                        : { person: false, allowed: false }),
                    });
                  }}
                />
              </label>
            ))}
          </div>
        </fieldset>
        {sample && (
          <button
            type="button"
            className="focus-ring text-sm text-primary underline"
            onClick={() => update(blank)}
          >
            Beispielzeiten löschen
          </button>
        )}
        {result.missing && (
          <fieldset className="space-y-1">
            <legend className="font-semibold">Was ist schon bestätigt?</legend>
            {(["care", "person", "allowed"] as const).map((key) => {
              if (key === "care" && result.direct) return null;
              const title = {
                care: `Die Betreuung übernimmt von ${result.end} bis ${result.pickup} Uhr. Der Treffpunkt steht fest.`,
                person: `Die Abholperson hat für ${result.pickup} Uhr zugesagt und kennt den Treffpunkt.`,
                allowed:
                  "Mit Schule oder Betreuung ist geklärt, dass diese Person abholen darf.",
              }[key];
              return (
                <label
                  key={key}
                  className="flex min-h-11 cursor-pointer items-start gap-3 py-1"
                >
                  <input
                    className="focus-ring mt-1 size-5 shrink-0 accent-primary"
                    type="checkbox"
                    checked={plan[key]}
                    onChange={(e) =>
                      update({
                        [key]: e.target.checked,
                        ...(key === "person" && !e.target.checked
                          ? { allowed: false }
                          : {}),
                      })
                    }
                  />
                  {title}
                </label>
              );
            })}
          </fieldset>
        )}
        <div role="status" aria-atomic="true" className="space-y-2">
          {empty ? (
            "Trage Schulschluss und Abholzeit ein."
          ) : result.error ? (
            result.error
          ) : (
            <>
              {result.interval != null && (
                <p>
                  {result.interval === 0
                    ? "Das Essen beginnt bei Schulschluss."
                    : `${result.interval} ${result.interval === 1 ? "Minute" : "Minuten"} bis zum Essen.`}{" "}
                  Die Essenszeit allein sagt nichts über die Aufsicht.
                </p>
              )}
              <p className="font-semibold">
                {result.missing.length
                  ? "Noch offen · " + result.missing.join(", ")
                  : day + " ist nach deinen Angaben geklärt."}
              </p>
              <p>{result.next}</p>
            </>
          )}
        </div>
        {result.question && (
          <Question key={result.question} text={result.question} />
        )}
        <p className="text-sm">
          Im Ausdruck stehen alle bearbeiteten Tage. Zurücksetzen leert die
          ganze Woche.
        </p>
        <p className="text-sm">
          Du nutzt Ordilo über WhatsApp?{" "}
          <a href="#woche" className="focus-ring underline">
            So siehst du die Vorlage „Einschulung“ an.
          </a>
        </p>
      </div>
      <div className="hidden print:block">
        <h3 className="mb-2 mt-3 text-xl font-semibold">
          Erste Schulwoche ab __________
        </h3>
        {week.map(({ name, checked }) => {
          return (
            <div key={name} className="break-inside-avoid border-b py-3">
              <strong>{name}</strong>
              {!checked ? (
                " · Noch nicht ausgefüllt"
              ) : checked.missing ? (
                <>
                  <p>
                    Schulschluss {checked.end} Uhr
                    {checked.lunch && " · Essen " + checked.lunch + " Uhr"} ·
                    Abholung {checked.pickup} Uhr
                  </p>
                  <p>
                    {checked.missing.length
                      ? "Offen · " + checked.missing.join(", ")
                      : "Nach deinen Angaben geklärt"}
                  </p>
                </>
              ) : (
                <p>{checked.error}</p>
              )}
              <p className="mt-2 flex items-end gap-3 text-sm">
                Treffpunkt und nächster Schritt
                <span className="grow border-b border-current" />
              </p>
            </div>
          );
        })}
      </div>
    </>
  );
}
