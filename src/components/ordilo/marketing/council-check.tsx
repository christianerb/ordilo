import { useState } from "react";
import Link from "next/link";

const starts = [
  "Jemand erinnerte",
  "Von selbst",
  "Bild oder Routine",
  "Nicht angefangen",
  "Kein Anlass",
] as const;
const answers = ["Ja", "Nein", "Unklar"] as const;
type Answer = (typeof answers)[number];
type Review = {
  start?: (typeof starts)[number];
  thought?: Answer;
  help?: Answer;
};

const examples = {
  Dienstag: {
    scene: "Kim fragt Jo nach dem Sport. Jo prüft den Plan und Liv packt. Mittwoch ist der Beutel sofort da.",
    result: "Kim musste den Anfang machen. Ob Liv Hilfe brauchte, wissen wir nicht.",
    agreement: "„Beim Abräumen prüfe ich den Stundenplan“, sagt Jo. „Ich lege ihn schon beim Tischdecken neben meinen Teller. Du brauchst mich morgen nicht daran zu erinnern.“",
  },
  Donnerstag: {
    scene: "Jo sieht die zusätzliche Sportstunde selbst. Liv bittet beim Knoten um Hilfe. Freitag ist der Beutel sofort da.",
    result: "Liv hat selbst ans Packen gedacht. Kim wollte trotzdem nachfragen. Auch eine Frage, die man für sich behält, kann Arbeit sein.",
    agreement: "„Ich melde mich, wenn etwas fehlt“, sagt Jo. „Am Freitag besprechen wir, ob du zwischendurch noch an die Tasche denken musstest.“ Liv behält den Haken mit dem Bild.",
  },
};

const views = ["Unser Fall", "Dienstag", "Donnerstag"] as const;

function Choices<T extends string>({
  question,
  options,
  value,
  onChoose,
}: {
  question: string;
  options: readonly T[];
  value?: T;
  onChoose: (option: T) => void;
}) {
  return (
    <fieldset className="min-w-0 print:hidden">
      <legend className="mb-2 font-semibold">{question}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            className="focus-ring grow border border-[#81988f] px-2 py-1 text-sm font-semibold hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            onClick={() => onChoose(option)}
          >
            {option}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const firstStep = {
  "Jemand erinnerte": "Verbindet den Start mit etwas, das ohnehin passiert. „Beim Abräumen schaue ich in den Plan. Du brauchst mich morgen nicht daran zu erinnern.“",
  "Von selbst": "Fragt die Person, die angefangen hat, was ihr geholfen hat. „Was möchtest du beim nächsten Mal genauso machen?“",
  "Bild oder Routine": "Behaltet den Hinweis für den nächsten Versuch bei. „Was hat dich daran erinnert? Würde das auch an einem hektischen Morgen klappen?“",
  "Nicht angefangen": "Probiert nur den ersten Handgriff zusammen. „Heute hängen wir den leeren Beutel an den Haken. Morgen packen wir ihn gemeinsam.“",
};
const thought = {
  Ja: "Auch stilles Nachprüfen kostet Kraft. Legt fest, wann die Aufgabe erledigt ist und wer sich meldet, falls etwas fehlt.",
  Nein: "Ihr musstet im Kopf nicht nachprüfen. Fragt beim nächsten Mal, ob das wieder so war.",
  Unklar: "Fragt reihum „Wann hast du zuletzt daran gedacht, auch wenn du nichts gesagt hast?“",
};
const help = {
  Ja: "Jemand hat um Hilfe gebeten. Haltet fest, was schon allein gelang und wobei eine Hand fehlte.",
  Nein: "Auch ohne Bitte kann Hilfe willkommen sein. Fragt „Welchen Teil möchtest du zusammen machen?“",
  Unklar: "Lasst offen, ob Hilfe nötig war. Fragt „Gab es einen Moment, an dem du dir Hilfe gewünscht hast?“",
};

function Suggestion({ start, thought: checked, help: asked }: Review) {
  if (start === "Kein Anlass")
    return (
      <p>
        Diesmal stand die Aufgabe gar nicht an. Probiert eure Abmachung beim
        nächsten passenden Anlass aus. Bis dahin bleibt die Frage offen.
      </p>
    );
  if (!start || !checked || !asked)
    return (
      <p className="print:hidden">
        {!start
          ? "Wählt zuerst, wie es losging. Gab es die Aufgabe gar nicht, passt „Kein Anlass“."
          : !checked
            ? "Hat noch jemand mitgedacht, auch ohne etwas zu sagen?"
            : "Fehlt nur noch die Frage nach der Hilfe. „Unklar“ ist auch eine Antwort."}
      </p>
    );
  return (
    <>
      <h3 className="text-lg font-semibold">Für eure nächste Abmachung</h3>
      <p>{firstStep[start]}</p>
      <p>{thought[checked]}</p>
      <p>{help[asked]}</p>
    </>
  );
}

export function CouncilCheck() {
  const [view, setView] = useState<(typeof views)[number]>("Unser Fall");
  const [own, setOwn] = useState<Review>({});
  const example = view === "Unser Fall" ? null : examples[view];
  const skipped = own.start === "Kein Anlass";

  return (
    <>
      <p className="print:hidden">
        Denkt an eine Aufgabe aus eurer Woche. Oder vergleicht zwei Abende
        aus Livs Beispiel. Beide Male war der Turnbeutel morgens sofort da.
      </p>
      <Choices
        question="Worüber wollt ihr sprechen?"
        options={views}
        value={view}
        onChoose={setView}
      />
      {!example && (
        <>
          <Choices
            question="Wie ging es los?"
            options={starts}
            value={own.start}
            onChoose={(start) =>
              setOwn(start === "Kein Anlass" ? { start } : { ...own, start })
            }
          />
          {own.start && !skipped && (
            <>
              <Choices
                question="Hat jemand im Kopf noch einmal geprüft, ob es klappt?"
                options={answers}
                value={own.thought}
                onChoose={(value) => setOwn({ ...own, thought: value })}
              />
              <Choices
                question="Hat jemand um Hilfe gebeten?"
                options={answers}
                value={own.help}
                onChoose={(value) => setOwn({ ...own, help: value })}
              />
            </>
          )}
          <section className="hidden print:block">
            <h3 className="text-lg font-semibold">Unser Fall</h3>
            <p className="council-line">Um welche Aufgabe ging es?</p>
            <p className="council-line">
              Wie ging es los? <strong>{own.start}</strong>
            </p>
            {!skipped && (
              <>
                <p className="council-line">
                  Im Kopf nachgeprüft? <strong>{own.thought}</strong>
                </p>
                <p className="council-line">
                  Um Hilfe gebeten? <strong>{own.help}</strong>
                </p>
              </>
            )}
          </section>
        </>
      )}
      <div role="status" aria-atomic="true" className="space-y-2 print:space-y-3">
        {example ? (
          <>
            <h3 className="text-lg font-semibold">Livs Woche am {view}</h3>
            <p>{example.scene}</p>
            <p>{example.result}</p>
            <p className="font-semibold">So könnte es weitergehen</p>
            <p>{example.agreement}</p>
          </>
        ) : (
          <Suggestion {...own} />
        )}
      </div>
      <section className="hidden pt-3 print:block">
        <h3 className="text-lg font-semibold">Unser nächster Versuch</h3>
        <p className="council-line">Was probieren wir aus?</p>
        <p className="council-line">Wer fängt an und was erinnert daran?</p>
        <p className="council-line">Wobei wünschen wir uns Hilfe?</p>
        <p className="council-line">Wann sprechen wir wieder?</p>
      </section>
      <details className="rounded-2xl bg-muted p-4 print:hidden">
        <summary className="focus-ring cursor-pointer font-semibold">
          Wie erinnere ich mich selbst?
        </summary>
        <p className="mt-3">
          Wenn du allein planst, nimm einen festen Moment. „Beim Öffnen der
          Brotdose prüfe ich den Plan für morgen.“
        </p>
        <p className="mt-2">
          „Erinnere mich in 30 Minuten an den Stundenplan.“ Das kannst du heute
          im verbundenen WhatsApp-Chat an Ordilo schreiben. Prüfe die Uhrzeit
          und bestätige den Vorschlag. Eine einzelne Erinnerung geht bis zu
          23 Stunden im Voraus. Dieser Rückblick verschickt nichts.
        </p>
        <Link
          href="/ratgeber/whatsapp-erinnerung-einstellen#beispiele"
          target="_blank"
          rel="noopener noreferrer"
          prefetch={false}
          className="focus-ring mt-2 inline-block underline underline-offset-4"
        >
          Anleitung zur Erinnerung öffnen (neuer Tab)
        </Link>
      </details>
    </>
  );
}
