import { rideInput } from "@/lib/agent/household-tools";
import { languageTag } from "@/lib/agent/locale";
import { suggestedEdit } from "./actions";
import { shoppingCommand } from "@/lib/agent/shopping";
import { draft } from "./draft";
import { z } from "zod";
import { monday, shift, shortDate, slot, type Slot, norm } from "./model";

export const page = z.enum([
  "home",
  "check",
  "needs",
  "meals",
  "day",
  "shopping",
  "stock",
  "cookbook",
  "recipe",
  "step",
  "money",
  "calendar",
  "rules",
  "offers",
  "receipts",
  "feedback",
]);
export type Page = z.infer<typeof page>;
export const focus = z.strictObject({
  day: z.iso.date(),
  asOf: z.iso.date().optional(),
  slot,
  view: page,
  offset: z.number().int().min(0).max(5000),
  recipe: z.string().max(86).optional(),
  revision: z.uuid().nullable(),
  legacy: z.uuid().nullable(),
  choices: z.array(z.string().max(180)).max(3),
  draft: draft.optional(),
  rideQuestion: z.strictObject({
    missing:z.enum(["person","when","event"]), input:rideInput, until:z.iso.datetime(),
  }).optional(),
  pendingRide: z.strictObject({
    input:rideInput, passenger:z.uuid(),driver:z.uuid(),snapshot:z.string().length(64),
    language:languageTag,until:z.iso.datetime(),
  }).optional(),
  proposed: z.strictObject({
    edit: suggestedEdit,
    addBasis: z.string().length(64).optional(),
    expires: z.iso.datetime(),
    schedule: z.string().length(64).nullable(),
  }).optional(),
  undo: z.string().max(34000).optional(),
});
export type Focus = z.infer<typeof focus>;
export type Choice = [title: string, request: string];
export const names = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
export function weekday(d: string) {
  return names[(new Date(d).getUTCDay() + 6) % 7];
}
export function when(d: string) {
  return weekday(d).slice(0, 2) + " " + shortDate(d);
}
export const dayWord = "(?:heute|morgen|übermorgen|" + names.join("|") + ")";
export const clean = (text: string) =>
  text
    .normalize("NFC")
    .trim()
    .replace(/[.!?]+$/u, "")
    .replace(/^(?:hey ordilo[, ]+|ordilo[, ]+|bitte )/iu, "")
    .replace(/[, ]+bitte$/iu, "")
    .trim();
export function targetDay(text: string, today: string, prior?: Focus) {
  const raw = norm(text).replace(/(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)s\b/gu, "$1"),
    next = /nächste[rns]? woche/u.test(raw);
  const mondayThis = monday(today);
  const match = new RegExp("(?:^|\\s)(" + dayWord + ")(?=\\s|$|[,.:])", "iu").exec(raw);
  const d = match?.[1];
  if (d === "heute") return today;
  if (d === "morgen" || d === "übermorgen") return shift(today, d === "morgen" ? 1 : 2);
  if (d) {
    const n = names.findIndex((name) => norm(name) === d);
    const day = shift(mondayThis, n);
    if (next || /nächsten /u.test(raw)) return shift(day, 7);
    if (/diese[rns]? woche/u.test(raw)) return day;
    const contextual = prior && monday(prior.day) > mondayThis;
    return contextual ? shift(monday(prior.day), n) : day < today ? shift(day, 7) : day;
  }
  if (next) return shift(mondayThis, 7);
  if (/diese[rns]? woche/u.test(raw)) return today;
  return prior?.day ?? today;
}
export function targetSlot(text: string, prior?: Focus): Slot {
  return slot.options.find((s) => norm(text).includes(norm(s))) ?? prior?.slot ?? "Abend";
}
export const numberWords = [
  "null",
  "eins",
  "zwei",
  "drei",
  "vier",
  "fünf",
  "sechs",
  "sieben",
  "acht",
  "neun",
  "zehn",
  "elf",
  "zwölf",
];
export const peopleWord = "(\\d{1,2}|" + numberWords.join("|") + ")";
export const numberOf = (text: string) => (Number.isFinite(+text) ? +text : numberWords.indexOf(norm(text)));

// These questions may refer to a plan in the current conversation.
// Explicit navigation commands always stay in the local planner.
export const logisticsQuestion = /^(?:wer (?:holt|bringt)|wann (?:haben wir|ist)|was (?:müssen wir|brauchen wir) mitnehmen)\b/u;

// Local controls are a closed menu and explicitly delimited commands.
// Free text always goes to the interpreter, including replies to a card.
const controls = new Set([
  "einkauf", "einkaufsmodus", "einkaufen", "essensplan", "wochenmenü", "essensplanung", "essensregeln",
  "wochenbudget", "kochbuch", "vorrat", "vorräte", "kühlschrank", "ausgaben", "angebote", "kochmodus",
  "rezept", "brotdose", "wochenessen", "mahlzeiten", "essensbriefing", "familienverlauf", "zutaten",
]);
const scheduleControls = new Set([
  "familienwoche","familiencheck","wochencheck","fahrdienst","fahrplan","packliste","familienlogistik",
  "pausenbrot","stundenplan","schulfrei","einladung","vorbereitung",
]);

export function weekControl(text: string) {
  const value = text.normalize("NFC").trim();
  const shopping = shoppingCommand(value);
  if (shopping) return shopping.op === "list" ? "list" : "listEdit";
  if (/^\d+(?:\s*(?:,|und)\s*\d+)*$/iu.test(value)) return "rows";
  const label = value.toLocaleLowerCase("de");
  if (["weiter","zurück","nächster schritt","rückgängig"].includes(label)) return "follow";
  // A command payload must be introduced by a colon, an inventory
  // operator or a numeric row identifier from a prior card.
  const key = label.split(":",1)[0].trim();
  if (/^rezept [1-9]\d{0,3}$/u.test(label)) return "menu";
  if (scheduleControls.has(key)) return "schedule";
  if ((key === "einkauf" && key !== label) || /^einkauf [+-] /u.test(label)) return "listEdit";
  if (controls.has(key) || /^vorrat [+-] /u.test(label)) return "menu";
  if (/^(?:einkauf|vorrat) \d+(?: |$)/u.test(label)) return "follow";
}
