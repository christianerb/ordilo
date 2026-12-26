import {
  ArrowLeft,
  CircleHelp,
  Handshake,
  Minus,
  Pencil,
  UserRound,
  UsersRound,
} from "lucide-react";
import { useRef, useState } from "react";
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
const questions = [
  "Wer denkt an die Antwort auf den Elternbrief?",
  "Wer vereinbart Termine und plant den Weg dorthin?",
  "Wer merkt, wenn etwas fürs Abendessen fehlt?",
  "Wer merkt, dass die Schuhe zu klein werden?",
  "Wer organisiert Ersatz, wenn die Betreuung ausfällt?",
  "Wer denkt rechtzeitig an Geburtstagsgeschenke?",
  "Wer behält Rechnungen und Fristen im Blick?",
  "Wer plant Pausen und freie Zeit für euch ein?",
];

export function MentalLoad() {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [step, setStep] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const answered = Object.values(answers);
  const done = step === tasks.length;
  const task = tasks[step];
  const open = tasks.find((t) => answers[t] === "Offen");
  const mine = tasks.find((t) => answers[t] === "Ich");

  function go(next: number) {
    setStep(next);
    requestAnimationFrame(() => title.current?.focus());
  }

  return (
    <>
      <div className="check-progress print:hidden">
        <div aria-hidden="true">
          {tasks.map((t) => (
            <span key={t} data-filled={!!answers[t]} />
          ))}
        </div>
        <span role="status">
          {answered.length} von {tasks.length} beantwortet
        </span>
      </div>
      <div className="check-step print:hidden">
        <p className="journal-label">
          {done
            ? "Deine Auswertung"
            : "Frage " + (step + 1) + " von " + tasks.length}
        </p>
        <h3 ref={title} tabIndex={-1} className="family-display">
          {done ? "So verteilt sich die Kopfarbeit." : questions[step]}
        </h3>
        {!done && (
          <>
            <p>Denk an die letzten zwei Wochen. Wähle eine Antwort.</p>
            <div className="check-answers">
              {choices.map((choice, i) => {
                const Icon = [
                  UserRound,
                  UsersRound,
                  Handshake,
                  CircleHelp,
                  Minus,
                ][i];
                return (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={answers[task] === choice}
                    onClick={() => {
                      setAnswers({ ...answers, [task]: choice });
                      go(
                        answered.length === tasks.length
                          ? tasks.length
                          : step + 1,
                      );
                    }}
                  >
                    <Icon size={20} aria-hidden="true" />
                    {choice}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="check-back"
              onClick={() =>
                go(answered.length === tasks.length ? tasks.length : step - 1)
              }
              disabled={step === 0 && answered.length < tasks.length}
            >
              <ArrowLeft size={17} aria-hidden="true" />{" "}
              {answered.length === tasks.length ? "Zur Auswertung" : "Zurück"}
            </button>
          </>
        )}
      </div>
      <div
        className={done ? "check-result" : "check-result hidden print:block"}
      >
        <div className="check-counts">
          {choices.map((choice) => (
            <span key={choice}>
              <strong>{answered.filter((a) => a === choice).length}</strong>
              {choice}
            </span>
          ))}
        </div>
        <p className="my-4">
          {open
            ? "Klärt zuerst „" +
              open +
              "“. Wer bemerkt den nächsten Schritt und wer springt ein?"
            : mine
              ? "Was würde dich bei „" +
                mine +
                "“ entlasten? Vereinbart eine Übergabe oder streicht einen Schritt."
              : "Was fehlt auf der Liste? Vergleicht eure Antworten und besprecht, welcher Bereich am meisten Zeit kostet."}
        </p>
        <ul>
          {tasks.map((t, i) => (
            <li key={t}>
              <span>{t}</span>
              <button
                type="button"
                onClick={() => go(i)}
                aria-label={t + " ändern"}
              >
                {answers[t] ?? "—"}
                <Pencil size={14} className="print:hidden" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <PlanInput
        label="Was ändern wir bis nächste Woche?"
        hint="Zum Beispiel übernimmt Alex die Kita-Post."
      />
      <p className="text-sm text-muted-foreground">
        Jede Aufgabe zählt einmal, unabhängig vom Aufwand. Der Check ist eine
        Gesprächshilfe ohne medizinische Bewertung.
      </p>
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
