import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SignupLink } from "./signup-link";

const field =
  "focus-ring mt-1 min-h-11 w-full min-w-0 rounded-ordilo-sm border border-border bg-background px-2";
const money = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});

export function Fees() {
  const [rows, setRows] = useState([{ amount: "", annual: false }]);
  const valid = rows.every(
    (row) => !row.amount || /^\d{1,7}([.,]\d{1,2})?$/.test(row.amount),
  );
  const cents = rows.reduce(
    (sum, row) =>
      sum +
      Math.round(Number(row.amount.replace(",", ".")) * 100) *
        (row.annual ? 1 : 12),
    0,
  );
  return (
    <>
      <p>
        Trage den Preis pro Abbuchung ein. Wir rechnen mit gleichbleibenden
        Preisen für zwölf Monate.
      </p>
      {rows.map(({ amount, annual }, index) => (
        <div key={index} className="grid gap-2 sm:grid-cols-2">
          <label>
            Abo {index + 1} in Euro
            <input
              className={field}
              inputMode="decimal"
              value={amount}
              placeholder="9,99"
              onChange={(event) =>
                setRows(
                  rows.map((row, i) =>
                    i === index ? { ...row, amount: event.target.value } : row,
                  ),
                )
              }
            />
          </label>
          <label>
            Abbuchung {index + 1}
            <select
              className={field}
              value={annual ? "Jahr" : "Monat"}
              onChange={(event) =>
                setRows(
                  rows.map((row, i) =>
                    i === index
                      ? { ...row, annual: event.target.value === "Jahr" }
                      : row,
                  ),
                )
              }
            >
              <option>Monat</option>
              <option>Jahr</option>
            </select>
          </label>
        </div>
      ))}
      <Button
        className="print:hidden"
        onClick={() => setRows([...rows, { amount: "", annual: false }])}
      >
        Abo hinzufügen
      </Button>
      <p role="status" className="font-semibold">
        {valid
          ? money.format(cents / 100) +
            " pro Jahr · im Schnitt " +
            money.format(cents / 1200) +
            " pro Monat"
          : "Bitte gib einen positiven Betrag mit bis zu sieben Stellen vor und zwei Stellen nach dem Komma ein."}
      </p>
    </>
  );
}

// Only count explicit calendar days. Never approximate contractual months.
export function noticeDate(end: string, days: string) {
  if (!/^[1-9]\d{0,2}$/.test(days) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return;
  const date = new Date(end + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== end
  )
    return;
  date.setUTCDate(date.getUTCDate() - Number(days));
  return date.toLocaleDateString("de-DE", {
    timeZone: "UTC",
    dateStyle: "long",
  });
}

export function Notice() {
  const [end, setEnd] = useState("");
  const [days, setDays] = useState("");
  const result = noticeDate(end, days);
  return (
    <>
      <p>
        Nur für eine feste Zahl von Kalendertagen vor einem bekannten
        Vertragsende. Ein Monat ist keine feste Zahl von Tagen. Für
        Monatsfristen oder Sonderregeln eignet sich dieser Rechner daher nicht.
      </p>
      <label className="block">
        Vertragsende
        <input
          className={field}
          type="date"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </label>
      <label className="block">
        Vorlauf in Kalendertagen (1 bis 999)
        <input
          className={field}
          inputMode="numeric"
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
      </label>
      <p role="status" className="font-semibold">
        {result
          ? "Rechnerischer Stichtag für den Zugang · " + result
          : "Bitte Datum und ganze Tage eintragen."}
      </p>
      <p>
        Plane den Zugang beim Anbieter früher ein. Wochenenden, Feiertage und
        Versandzeiten sind nicht berücksichtigt. Prüfe das Ergebnis am Vertrag.
      </p>
    </>
  );
}

const rules = [
  [
    "Pflicht · zwei Jahre ab Ende des Ausstellungsjahrs bei steuerpflichtigen Leistungen rund ums Grundstück (§ 14b UStG). Bei Bauarbeiten Beweisbedarf länger prüfen.",
    [
      "Handwerkerrechnung am Haus",
      "Gartenpflege am Grundstück",
      "Dachreparatur",
      "Heizungswartung",
      "Malerarbeiten am Haus",
    ],
  ],
  [
    "Empfehlung · dauerhaft im Original sichern. Ersatz und Nachweis können aufwendig sein.",
    [
      "Geburtsurkunde",
      "Heiratsurkunde",
      "Sterbeurkunde",
      "Scheidungsbeschluss",
      "Adoptionsbeschluss",
      "Schulabschlusszeugnis",
      "Ausbildungszeugnis",
      "Hochschulzeugnis",
      "Arbeitszeugnis",
      "Einbürgerungsurkunde",
    ],
  ],
  [
    "Empfehlung · mindestens bis zur Klärung des Rentenkontos behalten. Bei Lücken oder weiteren Ansprüchen länger sichern.",
    [
      "Gehaltsabrechnung",
      "Lohnabrechnung",
      "Sozialversicherungsmeldung",
      "Versicherungsverlauf",
      "Nachweis der Elternzeit",
      "Ausbildungsvertrag",
      "Nachweis von Pflegezeiten",
      "Nachweis über Kindererziehungszeiten",
    ],
  ],
  [
    "Empfehlung · während der Laufzeit und bis alle Ansprüche geklärt sind. Nach Vertragsende die einschlägige Verjährung prüfen.",
    [
      "Mietvertrag",
      "Übergabeprotokoll",
      "Kautionsbeleg",
      "Stromvertrag",
      "Gasvertrag",
      "Mobilfunkvertrag",
      "Internetvertrag",
      "Kreditvertrag",
      "Kfz-Versicherung",
      "Haftpflichtversicherung",
      "Hausratversicherung",
      "Lebensversicherung",
      "Kita-Vertrag",
      "Vereinsmitgliedschaft",
    ],
  ],
  [
    "Empfehlung · als Zahlungsnachweis aufheben. Drei Jahre ab Jahresende können bei regulärer Verjährung eine Orientierung sein. Sonderpflichten und offene Fälle prüfen.",
    [
      "Kontoauszug",
      "Überweisungsbeleg",
      "Quittung",
      "Mietzahlung",
      "Nebenkostenabrechnung",
      "Beitragsrechnung",
      "Kreditkartenabrechnung",
      "Reisekostenbeleg",
    ],
  ],
  [
    "Empfehlung · bei neuen beweglichen Sachen regelmäßig mindestens zwei Jahre ab Lieferung für Mängelrechte. Längere Garantie oder Versicherungsnachweis beachten.",
    [
      "Kaufbeleg",
      "Kassenbon",
      "Rechnung für Möbel",
      "Rechnung für Elektrogeräte",
      "Fahrradrechnung",
      "Handyrechnung beim Gerätekauf",
      "Online-Kaufbestätigung",
    ],
  ],
] as const;

export function Archive() {
  const [term, setTerm] = useState("");
  const matches = rules
    .map(([rule, names]) => ({
      rule,
      names: names.filter((name) =>
        name.toLowerCase().includes(term.trim().toLowerCase()),
      ),
    }))
    .filter((row) => row.names.length);
  return (
    <>
      <p>
        Für private Haushalte in Deutschland. Bei offenen Streitfällen,
        steuerlichen Besonderheiten oder beruflicher Nutzung vor dem
        Aussortieren Rat einholen.
      </p>
      <label className="block print:hidden">
        Dokument suchen
        <input
          type="search"
          className={field}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="z. B. Kontoauszug"
        />
      </label>
      <p role="status">
        {matches.reduce((n, row) => n + row.names.length, 0)} Treffer ·{" "}
        {matches.length
          ? "Quellen und Ausnahmen im Ratgeber unten."
          : "Versuche einen Wortteil oder lösche die Suche."}
      </p>
      <dl className="divide-y divide-border">
        {matches.map(({ rule, names }) => (
          <div key={rule} className="break-inside-avoid py-3">
            <dt className="font-semibold">{names.join(" · ")}</dt>
            <dd className="mt-1">{rule}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

const examples = [
  [
    "Schulausflug",
    "Bitte geben Sie den unterschriebenen Abschnitt bis 7. Mai zurück. Treffpunkt am 14. Mai ist um 8 Uhr am Tor.",
    "Bis 7. Mai unterschreiben und abgeben. Den Treffpunkt für den 14. Mai separat eintragen. Zu Kosten steht hier nichts.",
  ],
  [
    "Kursplatz",
    "Ihre Anmeldung ist vorgemerkt. Wir melden uns bis zum 18. Juni, falls ein Platz frei wird.",
    "Der Platz ist noch offen. Am 18. Juni den Posteingang prüfen. Der Brief nennt keinen Zahlungstermin.",
  ],
  [
    "Versicherung",
    "Bitte senden Sie uns bis 3. März eine Kopie des Kaufbelegs unter Angabe der Schadennummer.",
    "Beleg kopieren und mit Schadennummer rechtzeitig einreichen. Eine Erstattung wurde noch nicht zugesagt.",
  ],
];
export function Letter() {
  const [index, setIndex] = useState(0);
  return (
    <>
      <p>
        Fiktive Muster mit vorbereiteten Erklärungen. Hier wird kein Brief
        hochgeladen.
      </p>
      <label className="block">
        Beispiel auswählen
        <select
          className={field}
          value={index}
          onChange={(e) => setIndex(Number(e.target.value))}
        >
          {examples.map(([name], i) => (
            <option value={i} key={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div aria-live="polite">
        <blockquote className="border-l-2 border-primary pl-4">
          {examples[index][1]}
        </blockquote>
        <p className="mt-4 font-medium">{examples[index][2]}</p>
      </div>
      <p className="print:hidden">
        Für eigene Briefe braucht ihr ein Konto und eine Einwilligung in die
        KI-Verarbeitung. Prüft vorher den{" "}
        <a className="underline" href="/datenschutz">
          Datenschutz
        </a>
        .
      </p>
      <SignupLink className="focus-ring inline-block font-semibold underline print:hidden">
        Eigenen Brief mit Ordilo prüfen
      </SignupLink>
    </>
  );
}
