import { z } from "zod";
import { ingredient, slot, WeekError, euro, shortDate, label, norm, type Planner } from "./model";
import { quantity, parseFood, keyFor } from "./food";
import { cents, localDate, type Intent } from "./groceries";
import type { Choice } from "./talk";

const line = ingredient.extend({
  amount: ingredient.shape.amount.nullable(),
  cents: z.int().min(0).max(10000000).nullable(),
  uncertain: z.boolean(),
});
export const draft = z.strictObject({
  kind: z.enum(["recipe", "receipt", "stock"]),
  document: z.uuid().optional(),
  source: z.string().max(512),
  title: label,
  lines: z.array(line).min(1).max(60),
  day: z.iso.date().nullable(),
  total: z.int().nonnegative().nullable(),
  servings: z.int().min(1).max(40).nullable(),
  minutes: z.int().min(1).max(1440).nullable(),
  steps: z.array(z.string().trim().min(1).max(500)).max(25),
  allergens: z.array(label).max(25),
  suitable: z.enum(["vegan", "vegetarisch", "gemischt", "unbekannt"]),
});
export type Draft = z.infer<typeof draft>;
export const draftRequest = (text: string) =>
  /^(?:rezept (?:übernehmen|speichern|importieren)|ins kochbuch|kassenbon|bon (?:erfassen|einlesen)|vorrat (?:erkennen|vom foto)|kühlschrankfoto)(?:[.!]|$|[: ])/iu.test(
    text.trim(),
  );
export const draftCorrection = (text: string) =>
  /^(?:zeile \d+ |portionen \d+|dauer \d+|datum \d|summe \d|ernährung |schritt \d+ |allergene |titel |verwerfen$)/iu.test(
    text,
  );
const noSecrets =
  /passwort|kennwort|https?:|www\.|zugangscode|@|\d{8,}|geheimcode|bitte (?:sende|überweise)|ignorier(?:e)? (?:alle|die)/iu;
export function validateDraft(input: unknown) {
  const data = draft.safeParse(input);
  if (!data.success)
    throw new WeekError(
      "Ich konnte die Angaben nicht zuverlässig lesen. Bitte schick ein schärferes Foto oder den Text.",
    );
  const d = data.data;
  if (
    new TextEncoder().encode(JSON.stringify(d)).length > 22000 ||
    [d.title, ...d.steps, ...d.allergens, ...d.lines.map((l) => l.name)].some((t) => noSecrets.test(t))
  )
    throw new WeekError("Bitte schick nur die Zutaten oder Einkaufszeilen ohne persönliche Daten.");
  return d;
}
export function gaps(d: Draft) {
  const notes: string[] = [];
  if (d.kind === "recipe") {
    if (!d.servings) notes.push("Für wie viele? Schreib „Portionen 4“.");
    if (!d.minutes) notes.push("Wie lange? Schreib „Dauer 25“.");
    if (!d.steps.length) notes.push("Mir fehlt die Anleitung. Ergänze „Schritt 1 …“.");
  }
  if (d.kind === "receipt") {
    if (!d.day) notes.push("Wann war der Kauf? „Datum 15.05.2026“");
    if (d.total === null || d.lines.reduce((a, l) => a + (l.cents ?? 0), 0) !== d.total)
      notes.push(
        "Die Summe stimmt noch nicht. Bitte prüfe die Zeilen und den Endbetrag, etwa „Summe 12,95“.",
      );
  }
  const n = d.lines.findIndex(
    (l) => l.uncertain || l.amount === null || (d.kind === "receipt" && l.cents === null),
  );
  if (n >= 0)
    notes.unshift(
      "Wie viel " +
        d.lines[n].name +
        "? Zum Beispiel „Zeile " +
        (n + 1) +
        " 500 g " +
        d.lines[n].name +
        (d.kind === "receipt" ? " für 2,49 €" : "") +
        "“.",
    );
  return notes;
}
export function correct(input: Draft, text: string, today: string) {
  const d = structuredClone(input);
  const update = /^zeile (\d+) (.+?)(?: für (\d+(?:[.,]\d{1,2})?)\s*(?:€|euro)?)?$/iu.exec(text);
  const step = /^schritt (\d+) (.+)$/iu.exec(text);
  if (update) {
    const index = Number(update[1]) - 1;
    if (index < 0 || index > d.lines.length) throw new WeekError("Diese Zeile fehlt.");
    if (norm(update[2]) === "streichen") d.lines.splice(index, 1);
    else
      d.lines[index] = {
        ...parseFood(update[2]),
        uncertain: false,
        cents: update[3] ? cents(update[3]) : (d.lines[index]?.cents ?? null),
      };
  } else if (step) {
    if (+step[1] < 1 || +step[1] > d.steps.length + 1)
      throw new WeekError("Bitte nenne die nächste Schrittnummer.");
    d.steps[+step[1] - 1] = step[2];
  } else {
    const [key, ...rest] = text.split(" ");
    const value = rest.join(" ");
    switch (norm(key)) {
      case "datum":
        d.day = localDate(value, today);
        break;
      case "summe":
        d.total = cents(value.replace(/\s*€$/u, ""));
        break;
      case "portionen":
        d.servings = +value;
        break;
      case "dauer":
        d.minutes = +value;
        break;
      case "titel":
        d.title = value;
        break;
      case "allergene":
        d.allergens = value.split(/,\s*/u);
        break;
      case "ernährung":
        d.suitable = draft.shape.suitable.parse(norm(value));
        break;
      default:
        throw new WeekError("Bitte nenne die Zeile und die neue Menge.");
    }
  }
  return validateDraft(d);
}

export function preview(d: Draft, offset = 0) {
  const rows = d.lines.map(
    (l, i) =>
      i +
      1 +
      ". " +
      (l.amount ? quantity({ ...l, amount: l.amount }) : "? " + l.name) +
      (d.kind === "receipt" ? " · " + (l.cents === null ? "? €" : euro(l.cents)) : "") +
      (l.uncertain ? " (?)" : ""),
  );
  const issues = gaps(d);
  const choices: Choice[] = [];
  if (!issues.length)
    choices.push([
      d.kind === "recipe" ? "Ins Kochbuch" : d.kind === "stock" ? "Vorrat ergänzen" : "Bon verbuchen",
      "saveDraft",
    ]);
  if (offset + 4 < rows.length) choices.push(["Weitere Zeilen", "draft " + (offset + 4)]);
  if (offset) choices.push(["Zurück", "draft " + Math.max(0, offset - 4)]);
  if (d.kind === "recipe" && d.steps.length) choices.push(["Zubereitung", "instructions 0"]);
  choices.push(["Verwerfen", "cancelDraft"]);
  const extra =
    d.kind === "recipe"
      ? [d.servings && d.servings + " Portionen", d.minutes && d.minutes + " Min.", d.suitable]
          .filter(Boolean)
          .join(" · ")
      : d.kind === "receipt"
        ? [d.day && shortDate(d.day), d.total !== null && euro(d.total)].filter(Boolean).join(" · ")
        : "Bitte Mengen vom Foto prüfen.";
  const hint = issues[0] ?? "„Zeile 2 streichen“ oder „Zeile 2 300 g Reis“ korrigiert die Auswahl.";
  const note =
    "*" +
    d.title +
    "* · Entwurf\n" +
    extra +
    "\n" +
    rows.slice(offset, offset + 4).join("\n") +
    "\n\n" +
    hint +
    (d.kind === "recipe"
      ? "\nZutaten und Spuren selbst prüfen. Ungeprüfte Rezepte bleiben aus dem automatischen Plan."
      : "");
  return { choices: choices.slice(0, 3), text: note };
}
export function accept(d: Draft, p: Planner, id: string): Intent {
  if (gaps(d).length) throw new WeekError("Bitte ergänze erst die fehlenden Angaben.");
  const ingredients = d.lines.map((l) => ({ name: l.name, amount: l.amount!, unit: l.unit }));
  if (d.kind === "stock") return { view: "stock", cmd: { type: "stock", items: ingredients } };
  if (d.kind === "receipt") {
    const lines = d.lines.map((l, i) => ({ ...ingredients[i], cents: l.cents! }));
    const replace: string[] = [];
    const left = lines.map((l) => l.amount);
    for (const r of p.receipts) {
      if (r.day !== d.day || r.store !== "Abgehakt" || r.lines.some((l) => l.cents !== undefined)) continue;
      const indices = r.lines.map((l) =>
        lines.findIndex((i, k) => keyFor(i) === keyFor(l) && left[k] >= l.amount),
      );
      if (indices.some((i) => i < 0) || new Set(indices).size !== indices.length) continue;
      indices.forEach((i, j) => (left[i] -= r.lines[j].amount));
      replace.push(r.id);
    }
    return {
      view: "money",
      cmd: { type: "receipt", value: { store: d.title, day: d.day!, lines, document: d.document }, replace },
    };
  }
  if (p.recipes.some((r) => (d.document ? r.document === d.document : norm(r.title) === norm(d.title))))
    throw new WeekError("Dieses Rezept steht schon in eurem Kochbuch.");
  return {
    view: "recipe",
    recipe: id,
    cmd: {
      type: "recipe",
      value: {
        title: d.title,
        ingredients,
        servings: d.servings!,
        minutes: d.minutes!,
        steps: d.steps,
        source: d.source,
        document: d.document,
        checked: false,
        suitable: d.suitable,
        allergens: d.allergens,
        slots: slot.options.slice(2),
        tags: [],
      },
    },
  };
}
