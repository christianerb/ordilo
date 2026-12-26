import { useState } from "react";
import Link from "next/link";
import { ArrowRight, TrainFront } from "lucide-react";
import { TimeInput } from "@/components/ordilo/time-input";
import { departureInput, planDeparture } from "@/lib/schemas/departure";

const example = {
  closing: "16:30",
  handover: "10",
  buffer: "10",
  travel: "40",
  departure: "15:34",
  toStop: "8",
  ride: "22",
  fromStop: "10",
  finish: "",
};

function minutes(n: number) {
  return n === 1 ? "1 Minute" : n + " Minuten";
}

export function DeparturePlanner() {
  const [values, setValues] = useState(example);
  const [transit, setTransit] = useState(false);
  const parsed = departureInput.safeParse({
    ...values,
    route: { ...values, mode: transit ? "transit" : "direct" },
  });
  const plan = parsed.success ? planDeparture(parsed.data) : null;

  function field(key: keyof typeof example, label: string) {
    const id = "pickup-" + key;
    const value = values[key];
    const isTime = key === "closing" || key === "departure" || key === "finish";
    const invalid = parsed.error?.issues.some(
      (issue) => issue.path.at(-1) === key,
    );
    const change = (next: string) =>
      setValues((prev) => ({ ...prev, [key]: next }));
    return (
      <div className="min-w-0">
        <label htmlFor={id} className="mb-1 block text-sm font-semibold">
          {label}
        </label>
        <div className="print:hidden">
          {isTime ? (
            <TimeInput
              placeholder="HH:MM"
              id={id}
              value={value}
              onChange={change}
              aria-invalid={invalid}
              aria-describedby={invalid ? id + "-error" : undefined}
              className="text-base tabular-nums"
            />
          ) : (
            <div className="relative">
              <input
                id={id}
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={invalid}
                aria-describedby={invalid ? id + "-error" : undefined}
                aria-label={label + " in Minuten"}
                value={value}
                onChange={(event) => change(event.target.value)}
                className="focus-ring w-full min-w-0 pr-12 pl-3 text-base tabular-nums"
              />
              <span
                aria-hidden="true"
                className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground"
              >
                Min.
              </span>
            </div>
          )}
          {invalid && (
            <span id={id + "-error"} className="text-sm text-[#963912]">
              {isTime
                ? "Uhrzeit als HH:MM eingeben."
                : "Ganze Minuten von 0 bis 999 eingeben."}
            </span>
          )}
        </div>
        <span className="hidden print:block">
          {value ? value + (isTime ? " Uhr" : " Min.") : "–"}
        </span>
      </div>
    );
  }

  return (
    <>
      <p className="print:hidden">
        Wann musst du los, damit noch Zeit für Jacke, Schuhe und ein Gespräch
        bleibt? Passe die Beispielwerte an. Alle Zeiten gelten für denselben
        Tag.
      </p>
      <div className="grid grid-cols-2 items-end gap-3">
        {field("closing", "Kita schließt")}
        {field("handover", "Zeit in der Kita")}
        {field("buffer", "Puffer für den Weg")}
        {field("finish", "Feierabend (optional)")}
      </div>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 border-y border-border py-3 font-semibold print:hidden">
        <input
          type="checkbox"
          checked={transit}
          onChange={(e) => setTransit(e.target.checked)}
          className="size-5 shrink-0 accent-primary"
        />
        Mit Bus oder Bahn planen
        <TrainFront size={19} className="ml-auto shrink-0" aria-hidden="true" />
      </label>
      {transit ? (
        <div className="grid grid-cols-2 items-end gap-3">
          {field("departure", "Abfahrt laut Fahrplan")}
          {field("toStop", "Zur Haltestelle")}
          {field("ride", "Fahrt mit Umstiegen")}
          {field("fromStop", "Weiter zur Kita")}
          <p className="col-span-2 text-sm text-muted-foreground">
            Nutze deinen Fahrplan. Plane beim Weg zur Haltestelle Zeit zum
            Einsteigen ein. Der Puffer bleibt für Verspätungen nach der Abfahrt.
          </p>
        </div>
      ) : (
        field("travel", "Gesamter Weg bis zur Kita")
      )}
      <div role="status" aria-atomic="true" className="pickup-result">
        {!plan &&
          "Prüfe die markierten Eingaben, damit wir die Abfahrtszeit berechnen können."}
        {plan?.kind === "previousDay" &&
          "Du müsstest schon am Vortag los. Der Rechner gilt für Wege am selben Tag."}
        {plan?.kind === "tooLate" && (
          <>
            <strong>
              Diese Verbindung ist {minutes(plan.missing)} zu spät für deinen
              Zeitplan.
            </strong>
            <p>
              Suche eine Abfahrt um spätestens {plan.lastConnection} Uhr. Prüfe
              danach auch die Fahrtdauer.
            </p>
          </>
        )}
        {plan?.kind === "ok" && (
          <>
            <div className="pickup-times">
              <div>
                Spätestens los<strong>{plan.leave} Uhr</strong>
              </div>
              <ArrowRight aria-hidden="true" size={22} />
              <div>
                Ankunft laut Plan<strong>{plan.arrival} Uhr</strong>
              </div>
            </div>
            <p>
              Bis {plan.atDoor} Uhr solltest du an der Kita sein. Dann bleibt
              die eingeplante Zeit vor Schließung.
            </p>
            {plan.margin !== null && (
              <p className="mt-2 font-semibold">
                {plan.margin < 0
                  ? "Dein Feierabend ist " +
                    minutes(-plan.margin) +
                    " zu spät. Kläre eine frühere Übergabe oder eine Vertretung."
                  : plan.margin === 0
                    ? "Du musst direkt nach Feierabend los."
                    : "Zeit zwischen Feierabend und Aufbruch: " +
                      minutes(plan.margin) +
                      "."}
              </p>
            )}
          </>
        )}
      </div>
      <div className="pickup-notes hidden print:block">
        <p>Abholtag und Uhrzeit</p>
        <p>Wer holt ab?</p>
        <p>Wer klärt bis wann die Vertretung?</p>
      </div>
      {plan?.kind === "ok" && (plan.margin === null || plan.margin >= 0) && (
        <div className="space-y-2 print:hidden">
          <h3 className="font-semibold">Zum Kopieren für den Ordilo-Chat</h3>
          <p className="select-all rounded-ordilo-sm bg-muted p-3">
            „Erinnere mich um {plan.leave} Uhr daran, zur Kita aufzubrechen.“
          </p>
          <p className="text-sm text-muted-foreground">
            Für die nächsten 23 Stunden kannst du den Satz selbst im verbundenen
            WhatsApp-Chat senden. Prüfe Tag und Uhrzeit und bestätige den
            Vorschlag.{" "}
            <Link
              className="underline underline-offset-4"
              href="/ratgeber/whatsapp-erinnerung-einstellen"
            >
              So funktioniert die Erinnerung
            </Link>
          </p>
        </div>
      )}
    </>
  );
}
