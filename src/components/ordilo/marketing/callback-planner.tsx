import { useState } from "react";
import Link from "next/link";
import { Copy, ArrowRight } from "lucide-react";
import { TimeInput } from "@/components/ordilo/time-input";
import { Button } from "@/components/ui/button";
import {
  planCallback,
  reminderWarning,
  requestWarning,
} from "@/lib/schemas/callback";

const example: Parameters<typeof planCallback>[0] = {
  notice: "update",
  time: "10:00",
  by: "09:00",
  wait: "10",
  day: "heute",
};

const control =
  "focus-ring block mt-1 w-full min-w-0 px-3 bg-white font-normal text-base tabular-nums";

function CopyText({
  label,
  text,
  check,
}: {
  label: string;
  text: string;
  check?: () => string | undefined;
}) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    const warning = check?.();
    if (warning) return setFeedback(warning);
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Kopiert. Es wurde nichts gesendet.");
    } catch {
      setFeedback("Markiere den Text oben und kopiere ihn von Hand.");
    }
  }

  return (
    <div className="space-y-2">
      <p className="select-all">{text}</p>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Button type="button" variant="outline" onClick={copy}>
          <Copy aria-hidden="true" /> {label}
        </Button>
        <span aria-live="polite" className="text-sm">
          {feedback}
        </span>
      </div>
    </div>
  );
}

export function CallbackPlanner() {
  const [values, setValues] = useState(example);
  const { day, notice, time, by, wait } = values;
  const plan = planCallback(values);
  const timed = notice === "opening" || notice === "update";

  return (
    <>
      <p className="print:hidden">
        Niemand kann einspringen? Informiere die Arbeit direkt. Passe dann die
        Beispielzeiten für den Rückruf an. Es gilt die Berliner Zeit.
      </p>
      <div className="grid grid-cols-2 gap-3 text-sm font-semibold sm:grid-cols-3 print:hidden">
        <label className="col-span-2 min-w-0">
          Was meldet die Kita?
          <select
            className={control}
            value={notice}
            onChange={(e) =>
              setValues({
                ...values,
                notice: e.target.value as typeof notice,
                time: "",
              })
            }
          >
            <option value="unknown">Noch keine Uhrzeit</option>
            <option value="update">Nur eine neue Info</option>
            <option value="opening">Öffnung bestätigt</option>
            <option value="closed">Ganztägig geschlossen</option>
          </select>
        </label>
        {timed && (
          <div className="col-span-2 sm:col-span-1 min-w-0">
            <label className="mb-1 block" htmlFor="callback-time">
              {notice === "opening" ? "Geöffnet ab" : "Nächste Info um"}
            </label>
            <TimeInput
              id="callback-time"
              placeholder="HH:MM"
              className="text-base font-normal tabular-nums"
              value={time}
              onChange={(time) => setValues({ ...values, time })}
            />
          </div>
        )}
        <label className="min-w-0 sm:col-start-1">
          Tag
          <select
            className={control}
            value={day}
            onChange={(e) =>
              setValues({ ...values, day: e.target.value as typeof day })
            }
          >
            <option value="heute">Heute</option>
            <option value="morgen">Morgen</option>
          </select>
        </label>
        <div className="min-w-0">
          <label className="mb-1 block" htmlFor="callback-by">
            Rückruf bis
          </label>
          <TimeInput
            id="callback-by"
            placeholder="HH:MM"
            className="text-base font-normal tabular-nums"
            value={by}
            onChange={(by) => setValues({ ...values, by })}
          />
        </div>
        <label className="col-span-2 min-w-0 sm:col-span-1">
          Danach warten
          <select
            className={control}
            value={wait}
            onChange={(e) =>
              setValues({ ...values, wait: e.target.value as typeof wait })
            }
          >
            {["5", "10", "15", "30"].map((n) => (
              <option key={n} value={n}>
                {n} Minuten
              </option>
            ))}
          </select>
        </label>
      </div>
      <div role="status" aria-atomic="true">
        {"error" in plan ? (
          plan.error
        ) : (
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 text-center text-sm sm:text-base">
            <div>
              Rückruf bis
              <strong className="block whitespace-nowrap text-2xl tabular-nums sm:text-3xl">
                {by}
              </strong>
            </div>
            <ArrowRight aria-hidden="true" className="shrink-0 text-primary" />
            <div>
              Nachhaken
              <strong className="block whitespace-nowrap text-2xl tabular-nums sm:text-3xl">
                {plan.followUp}
              </strong>
            </div>
          </div>
        )}
      </div>
      {!("error" in plan) && (
        <>
          <h3 className="text-lg font-semibold">Deine Bitte an die Arbeit</h3>
          <CopyText
            key={plan.message}
            label="Bitte kopieren"
            text={plan.message}
            check={() => requestWarning(values, Date.now())}
          />
          <div className="space-y-2 border-t border-border pt-4 print:hidden">
            <h3 className="text-lg font-semibold">Falls der Anruf ausbleibt</h3>
            <p className="text-sm">
              Stell einen Wecker oder sende diesen Text selbst im verbundenen
              Ordilo-Chat. Prüfe und bestätige die{" "}
              <Link
                className="focus-ring underline"
                href="/ratgeber/whatsapp-erinnerung-einstellen"
              >
                WhatsApp-Erinnerung
              </Link>
              . Das geht bis zu 23 Stunden vorher (Berliner Zeit).
            </p>
            <CopyText
              key={plan.reminder}
              label="Erinnerungstext kopieren"
              text={plan.reminder}
              check={() => reminderWarning(day, plan.followUp, Date.now())}
            />
          </div>
        </>
      )}
    </>
  );
}
