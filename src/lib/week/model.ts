import { z } from "zod";

export const label = z
  .string()
  .trim()
  .min(1)
  .max(86)
  .regex(/^[^\p{Cc}\p{Cf}<>]+$/u);
const day = z.iso.date();
const units = z.enum(["g", "ml", "Stück", "Packung", "Bund", "Dose", "EL", "TL"]);
export const ingredient = z.strictObject({
  name: label,
  amount: z.number().positive().max(100000),
  unit: units,
});
export type Ingredient = z.infer<typeof ingredient>;
export type Unit = Ingredient["unit"];
export const slot = z.enum(["Frühstück", "Brotdose", "Mittag", "Abend"]);
export type Slot = z.infer<typeof slot>;
export const portions = z.number().int().min(1).max(40);
const money = z.number().int().nonnegative().max(10000000); // cents
export const recipe = z.strictObject({
  id: label,
  title: label,
  servings: portions,
  minutes: z.number().int().min(1).max(1440),
  ingredients: z.array(ingredient).min(1).max(60),
  steps: z.array(z.string().trim().min(1).max(600)).min(1).max(40),
  slots: z.array(slot).min(1).max(4),
  source: z.string().max(1024).optional(),
  document: z.uuid().optional(),
  suitable: z.enum(["vegan", "vegetarisch", "gemischt", "unbekannt"]).default("unbekannt"),
  tags: z.array(label).max(12).default([]),
  allergens: z.array(label).max(30).default([]),
  checked: z.boolean().default(false),
});
export type Recipe = z.infer<typeof recipe>;
const meal = z.strictObject({
  day,
  slot,
  recipe: label,
  people: portions,
  extra: z.number().int().min(0).max(40).default(0),
  leftFrom: day.optional(),
  forSchool: z.boolean().optional(),
  cooked: z.boolean().default(false),
  fixed: z.boolean().default(false),
});
export type Meal = z.infer<typeof meal>;
export const foodRules = z.strictObject({
  people: portions,
  diet: z.enum(["vegan", "vegetarisch", "gemischt"]),
  exclude: z.array(label).max(40),
  dislikes: z.array(label).max(40),
  budget: money,
  minutes: z.number().int().min(5).max(180),
  slots: z.array(slot).min(1).max(4),
  briefing: z.boolean(),
});
export const preferences: z.infer<typeof foodRules> = {
  people: 4,
  diet: "gemischt",
  exclude: [],
  dislikes: [],
  budget: 0,
  minutes: 45,
  slots: ["Abend"],
  briefing: false,
};
export const errand = ingredient.extend({ id: label, by: label.optional(), reason: label.optional() });
export const lot = ingredient.extend({ id: label, expires: day.optional(), bought: day.optional() });
export const purchase = ingredient.extend({ cents: money.optional() });
export const receipt = z.strictObject({
  id: label,
  store: label,
  day,
  lines: z.array(purchase).min(1).max(160),
  refunds: z
    .array(z.strictObject({ id: label, day, cents: money.positive() }))
    .max(100)
    .optional(),
  reserved: z.array(errand).max(600).optional(),
  document: z.uuid().optional(),
});
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);
export const schoolDay = z.strictObject({
  member: z.uuid(),
  from: day,
  start: clock,
  end: clock,
  subjects: z.array(label).min(1).max(15),
  pack: z.array(label).max(20),
});
export const schoolBreak = z.strictObject({ member: z.uuid(), from: day, until: day });
export const transport = z.strictObject({
  day,
  event: z.union([z.uuid(), z.string().regex(/^school-[0-9a-f-]{36}$/u)]),
  bring: z.uuid().nullable(),
  collect: z.uuid().nullable(),
  travel: z.number().int().min(0).max(720),
  pack: z.array(label).max(24),
});
export const occasion = z.strictObject({
  day,
  peopleFromWeek: z.boolean().optional(),
  timeFromWeek: z.enum(["normal", "quick"]).optional(),
  people: z.number().int().min(0).max(40),
  minutes: z.number().int().min(5).max(240),
  lunch: label.optional(),
  note: label.optional(),
});
export const feedback = z.strictObject({
  recipe: label,
  rating: z.enum(["gern", "neutral", "meiden"]),
  note: z.string().trim().max(300),
});
export const offer = ingredient.extend({ id: label, store: label, until: day, cents: money.positive() });
export const weekly = foodRules
  .pick({ people: true, minutes: true, budget: true, diet: true, exclude: true })
  .partial()
  .extend({ start: day });
export const planner = z.strictObject({
  schema: z.literal(1),
  settings: foodRules,
  weeks: z.array(weekly).max(260).default([]),
  meals: z.array(meal).max(3000),
  recipes: z.array(recipe).max(400),
  manual: z.array(errand).max(400),
  pantry: z.array(lot).max(2000),
  receipts: z.array(receipt).max(2000),
  schoolWeeks: z.array(day).max(16).default([]),
  lessons: z.array(schoolDay).max(700).default([]),
  holidays: z.array(schoolBreak).max(400).default([]),
  rides: z.array(transport).max(900),
  days: z.array(occasion).max(730),
  reviews: z.array(feedback).max(600),
  offers: z.array(offer).max(250),
  changes: z
    .array(z.strictObject({ actor: label, day, description: z.string().min(1).max(220) }))
    .max(50)
    .default([]),
  claims: z
    .array(z.strictObject({ actor: label, key: z.string().max(110), through: day }))
    .max(500)
    .default([]),
  briefings: z.array(label).max(100).default([]),
});
export type Planner = z.infer<typeof planner>;
export type PlanEvent = {
  schoolPack?: string[];
  id: string;
  day: string;
  title: string;
  start: string | null;
  end: string | null;
  owner: string | null;
  attendees: string[];
  location: string | null;
  document: string | null;
};
export type Member = { id: string; name: string; account?: string | null };
export function emptyPlan(): Planner {
  return planner.parse({
    schema: 1,
    settings: preferences,
    meals: [],
    recipes: [],
    manual: [],
    pantry: [],
    receipts: [],
    rides: [],
    days: [],
    reviews: [],
    offers: [],
  });
}
export function shift(day: string, count: number) {
  return new Date(Date.parse(day) + count * 86400000).toISOString().slice(0, 10);
}
export function monday(day: string) {
  return shift(day, -((new Date(day).getUTCDay() + 6) % 7));
}
export function weekDays(day: string) {
  return Array.from({ length: 7 }, (_, i) => shift(monday(day), i));
}
export const shortDate = (d: string) => d.slice(8, 10) + "." + d.slice(5, 7) + ".";
export const euro = (cents: number) =>
  (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
export const norm = (value: string) =>
  value.trim().normalize("NFC").toLocaleLowerCase("de").replace(/\s+/gu, " ");
export class WeekError extends Error {}

export function settingsFor(p: Planner, day: string) {
  const override = p.weeks.find((w) => w.start === monday(day));
  if (!override) return p.settings;
  const diets = foodRules.shape.diet.options;
  const diet =
    override.diet && diets.indexOf(override.diet) < diets.indexOf(p.settings.diet)
      ? override.diet
      : p.settings.diet;
  return {
    ...p.settings,
    people: override.people ?? p.settings.people,
    minutes: override.minutes ?? p.settings.minutes,
    budget: override.budget ?? p.settings.budget,
    diet,
    exclude: Array.from(new Set([...p.settings.exclude, ...(override.exclude ?? [])])),
  };
}
