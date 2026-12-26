import { useState } from "react";
import { Button } from "@/components/ui/button";

const field =
  "focus-ring mt-1 min-h-11 w-full min-w-0 rounded-ordilo-sm border border-border bg-background px-3 text-base";
const tasks = [
  "Elternpost lesen und Rückgaben prüfen",
  "Termine vereinbaren und Anfahrt planen",
  "Essen planen und Vorräte prüfen",
  "Kleidung und nächste Größe im Blick behalten",
  "Betreuung bei Ausfällen organisieren",
  "Geburtstage und Geschenke vorbereiten",
  "Rechnungen und Fristen im Blick behalten",
  "Pausen und freie Zeit für alle einplanen",
];
const choices = ["Ich", "Andere", "Geteilt", "Offen", "Entfällt"];

export function MentalLoad() {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answered = Object.values(answers);
  const open = tasks.find((task) => answers[task] === "Offen");
  const mine = tasks.find((task) => answers[task] === "Ich");
  return (
    <>
      <p>
        Wer hat in den letzten zwei Wochen von sich aus daran gedacht? Füllt den
        Check erst einzeln aus. Jede Zeile zählt einmal, unabhängig vom Aufwand.
        Eine Gesprächshilfe ohne medizinische Bewertung.
      </p>
      <div className="divide-y divide-border">
        {tasks.map((task) => (
          <label
            key={task}
            className="grid items-center gap-1 py-2 sm:grid-cols-[1fr_10rem]"
          >
            {task}
            <select
              className={field}
              value={answers[task] ?? ""}
              onChange={(event) => {
                const next = { ...answers };
                if (event.target.value) next[task] = event.target.value;
                else delete next[task];
                setAnswers(next);
              }}
            >
              <option value="">Auswählen</option>
              {choices.map((choice) => (
                <option key={choice}>{choice}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div
        role="status"
        className="space-y-2 rounded-ordilo-sm bg-background p-4"
      >
        <strong>
          {answered.length} von {tasks.length} beantwortet
        </strong>
        <p>
          {choices
            .map(
              (choice) =>
                choice +
                " " +
                answered.filter((answer) => answer === choice).length,
            )
            .join(" · ")}
        </p>
        {open ? (
          <p>
            Klärt zuerst „{open}“. Wer bemerkt den nächsten Schritt und wer
            springt ein?
          </p>
        ) : mine ? (
          <p>
            Was würde dich bei „{mine}“ entlasten? Vereinbart eine Übergabe oder
            streicht einen Schritt.
          </p>
        ) : (
          answered.length === tasks.length && (
            <p>
              Was fehlt auf der Liste? Vergleicht eure Antworten und besprecht,
              welcher Bereich am meisten Zeit kostet.
            </p>
          )
        )}
      </div>
      <PlanInput
        label="Was ändern wir bis nächste Woche?"
        hint="Zum Beispiel übernimmt Alex die gesamte Kita-Post."
      />
    </>
  );
}

function PlanInput({ label, hint }: { label: string; hint: string }) {
  const [value, setValue] = useState("");
  return (
    <label className="block min-w-0 break-inside-avoid font-medium">
      {label}
      <input
        className={field + " font-normal print:hidden"}
        autoComplete="off"
        maxLength={150}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={hint}
      />
      <span className="hidden min-h-8 border-b font-normal print:block">
        {value}
      </span>
    </label>
  );
}

export function Week() {
  return (
    <>
      <p>
        Schreibt für jeden Tag Termin, Zuständigkeit und Ersatz auf. Lasst freie
        Tage leer, wenn ihr sie später per Hand ausfüllen wollt.
      </p>
      <PlanInput label="Woche ab" hint="Datum" />
      {[
        "Montag",
        "Dienstag",
        "Mittwoch",
        "Donnerstag",
        "Freitag",
        "Samstag",
        "Sonntag",
      ].map((day) => (
        <PlanInput
          key={day}
          label={day}
          hint="15 Uhr Sport · Kim fährt · Jo als Ersatz"
        />
      ))}
    </>
  );
}

const chores = [
  "Bad putzen",
  "Küche wischen",
  "Böden saugen",
  "Müll wegbringen",
  "Wäsche waschen",
  "Bettwäsche wechseln",
  "Staub wischen",
  "Flur reinigen",
];

export function Cleaning() {
  const [people, setPeople] = useState(2);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState(chores);
  return (
    <>
      <p>
        Wählt eure Aufgaben aus. Der Plan verteilt sie reihum. Tauscht schwere
        Aufgaben bei Bedarf und besprecht, wer an Nachschub denkt.
      </p>
      <label className="block print:hidden">
        Personen
        <select
          className={field}
          value={people}
          onChange={(e) => {
            setPeople(Number(e.target.value));
            setOffset(0);
          }}
        >
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <fieldset className="grid sm:grid-cols-2 print:hidden">
        <legend className="font-semibold">Diese Woche</legend>
        {chores.map((task) => (
          <label key={task} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={selected.includes(task)}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, task]
                    : selected.filter((t) => t !== task),
                )
              }
            />
            {task}
          </label>
        ))}
      </fieldset>
      <div role="status" className="space-y-2">
        {selected.length
          ? Array.from({ length: people }, (_, i) => (
              <p key={i}>
                <strong>Person {i + 1}</strong> ·{" "}
                {selected
                  .filter((_, j) => (j + offset) % people === i)
                  .join(", ") || "frei"}
              </p>
            ))
          : "Wählt mindestens eine Aufgabe aus."}
      </div>
      <Button
        className="print:hidden"
        disabled={people === 1 || !selected.length}
        onClick={() => setOffset((offset + 1) % people)}
      >
        Für nächste Woche tauschen
      </Button>
    </>
  );
}

export function Emergency() {
  const [options, setOptions] = useState<string[]>([]);
  const extras = {
    Kinder: [
      "Abholberechtigte und Kontakt zur Betreuung",
      "Ablauf nach der Schule",
    ],
    Haustiere: ["Versorgung, Tierarzt und Schlüssel"],
    Pflege: ["Pflegedienst und Ablageort des aktuellen Pflegeplans"],
    Wohnung: ["Hausverwaltung und Absperrhähne"],
  };
  return (
    <>
      <p>
        Wählt aus, was zu euch passt. Ergänzt Telefonnummern und sensible
        Angaben erst von Hand auf dem Ausdruck.
      </p>
      <fieldset className="flex flex-wrap gap-4 print:hidden">
        <legend className="mb-1 font-semibold">Zusätzliche Themen</legend>
        {Object.keys(extras).map((item) => (
          <label key={item} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={options.includes(item)}
              onChange={(e) =>
                setOptions(
                  e.target.checked
                    ? [...options, item]
                    : options.filter((i) => i !== item),
                )
              }
            />
            {item}
          </label>
        ))}
      </fieldset>
      <ul className="space-y-3">
        {[
          "Stand und nächster Prüftermin",
          "Vertrauensperson und Vertretung",
          "Hausarzt und Ort des Medikamentenplans",
          "Ablageort wichtiger Originale und Vollmachten",
          ...Object.entries(extras).flatMap(([k, v]) =>
            options.includes(k) ? v : [],
          ),
        ].map((item) => (
          <li key={item} className="break-inside-avoid border-b pb-7">
            □ {item}
          </li>
        ))}
      </ul>
    </>
  );
}
