import { rideInput } from "@/lib/agent/household-tools";
import { languageTag } from "@/lib/agent/locale";
import { suggestedEdit } from "./actions";
import { shoppingQuestion } from "./shopping-questions";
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
const direct =
  /^(?:(?:familienwoche|familieneinkauf|einkaufsliste|einkauf|einkaufsmodus|einkaufen|eingekauft|gekauft|essensplan|wochenmenü|essensplanung|essensregeln|wochenbudget|kochbuch|vorrat|vorräte|kühlschrank|kassenbon|ausgaben|angebote?|fahrdienst|fahrplan|packliste|familienlogistik|kochmodus|rezept(?: speichern)?|brotdose|wochenessen|mahlzeiten|essensbriefing)(?:$|[ :])|(?:plane?|mach|erstelle|zeig|zeige|lies|was|wie|welche|wo|wer|wann|was fehlt|ich|wir|setz(?:e|t)?|schreib|pack|tu|füg|nimm|streich|tausch|tausche|wechsel|ändere|verschieb|gib|kannst|heute|morgen|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b.*(?:einkauf|aufs? (?:die |der |unsere |unserer )?liste|essen|koch|gericht|rezept|vorr[aä]|brotdose|familienwoche|wochenmenü|frühstück|mittag|abendessen|packliste|fahrdienst|bringt|holt .+ ab|im kühlschrank)|.+ (?:hab(?:e)? ich|haben wir) (?:schon|gekauft|besorgt)$)/iu;
const change = new RegExp(
  "^(?:(?:am |für )?" +
    dayWord +
    " (?:sind wir |essen wir |haben wir |gibt es |gibt's |ist |nur |doch |kein |keine |fällt |sind |kommt |holt |bringt |kochen wir |\\d)|wir sind " +
    dayWord +
    " |(?:tausch(?:e)?|wechsel|streich(?:e)?) (?:das essen (?:am )?)?" +
    dayWord +
    "(?:$| (?:bitte|abend|mittag|frühstück|brotdose)$))",
  "iu",
);
const follow =
  /^(?:doch |lieber |dann |und |dafür |noch |dazu |weniger |mehr |nur |ohne |mit |für |[0-9]+(?:$| )|das (?:erste|zweite|dritte)|geköchelt|gekocht|hat geschmeckt|war lecker|nie wieder|weitere?|weiter|zurück|nächster schritt|anderes|tauschen|fixieren|rückgängig|mach das rückgängig|alles gekauft|alles abgehakt|zutaten|anleitung|schritte|was brauche ich|wie geht das|kosten|reste|alternativen?|heute|morgen|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)/iu;
export const acceptsOffer = (text: string) =>
  /^ja,? mach(?:e)? ich$/iu.test(clean(text)) && !text.trim().endsWith("?");
export function candidate(text: string) {
  if (acceptsOffer(text)) return "follow";
  const t = clean(text);
  if (shoppingQuestion(t)) return "direct";
  if (/^(?:und )?haben wir /iu.test(t)) return "follow";
  if (shoppingCommand(t)) return "direct";
  if (/^(?:streich(?:e)? |entferne? |ersetze? |tausch(?:e)? .+ gegen |.+ statt .+)/iu.test(t))
    return "follow";
  if (/^(?:variante[: ]|unter \d+ minuten|höchstens \d+ minuten|maximal \d+ minuten)/iu.test(t))
    return "follow";
  if (
    /^(?:familiencheck|wochencheck|was fehlt (?:noch )?(?:für )?(?:heute|morgen|übermorgen)|was brauchen wir (?:noch )?(?:für )?(?:heute|morgen|übermorgen))/iu.test(
      t,
    )
  )
    return "direct";
  if (
    /^(?:pausenbrot|stundenplan|schulfrei|schulferien für|ferien für|wann (?:haben wir|sind wir) (?:alle )?frei|vorbereitung |einladung )/iu.test(
      t,
    )
  )
    return "direct";
  if (
    /^(?:ich (?:bringe?|hole?) .+ (?:vom|zum|zur|von der|von dem) |.*(?:diese|nächste) woche\b.*(?:vegetarisch|vegan|euro|€|auswärts|ohne |portionen))/iu.test(
      t,
    )
  )
    return "direct";
  if (
    /^(?:familienverlauf|was hat sich in der familienwoche geändert|ich (?:übernehme|gebe|kaufe) beim einkauf .+)$/iu.test(
      t,
    )
  )
    return "direct";
  if (/^(?:ich (?:übernehme|kaufe|gebe) |wer hat was geändert$|was hat sich geändert$)/iu.test(t))
    return "follow";
  if (
    /^(?:warum |wofür |einkäufe$|wie viel haben wir .*ausgegeben|was (?:brauchen wir|fehlt|gibt es|gibt’s)|wir haben noch |im kühlschrank |.* auf (?:die |unsere )?(?:einkaufs)?liste$|ich hab(?:e)? .* (?:gekauft|besorgt)$|(?:am )?\w+ (?:mensa|schulessen) )/iu.test(
      t,
    )
  )
    return "direct";
  if (/^\d+(?:\s*(?:,|und)\s*\d+)*$/u.test(t)) return "follow";
  if (direct.test(t) || change.test(t)) return "direct";
  if (follow.test(t)) return "follow";
}
