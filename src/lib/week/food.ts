import { ingredient, norm, WeekError, type Ingredient, type Unit } from "./model";

const units: Record<string, [Unit, number]> = {
  kg: ["g", 1000],
  g: ["g", 1],
  gramm: ["g", 1],
  l: ["ml", 1000],
  liter: ["ml", 1000],
  ml: ["ml", 1],
  stück: ["Stück", 1],
  stk: ["Stück", 1],
  x: ["Stück", 1],
  packung: ["Packung", 1],
  packungen: ["Packung", 1],
  bund: ["Bund", 1],
  dose: ["Dose", 1],
  dosen: ["Dose", 1],
  el: ["EL", 1],
  tl: ["TL", 1],
};
export const round = (n: number) => Math.round(n * 1000) / 1000;

export function parseFood(raw: string): Ingredient {
  const words = [
    "ein",
    "eine",
    "einen",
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
  const text = raw
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/^(\p{L}+) /u, (matched, word: string) => {
      const i = words.indexOf(norm(word));
      return i < 0 ? matched : String(Math.max(1, i - 2)) + " ";
    });
  const m =
    /^(\d+(?:[.,]\d{1,3})?)\s*(kg|gramm|g|liter|ml|l|stück|stk\.?|x|packungen?|packung|bund|dosen?|el|tl)?\s+(.+)$/iu.exec(
      text,
    );
  const [unit, factor] = units[norm(m?.[2] ?? "Stück").replace(".", "")] ?? ["Stück", 1];
  const result = ingredient.safeParse({
    name: m?.[3] ?? text,
    unit,
    amount: m ? round(Number(m[1].replace(",", ".")) * factor) : 1,
  });
  if (!result.success || !/\p{L}/u.test(result.data.name))
    throw new WeekError("Bitte gib ein Produkt mit Menge an, zum Beispiel 500 g Tomaten.");
  return result.data;
}

const singular = new Map(
  Object.entries({
    eier: "ei",
    tomaten: "tomate",
    äpfel: "apfel",
    möhren: "möhre",
    karotten: "möhre",
    karotte: "möhre",
    kartoffeln: "kartoffel",
    gurken: "gurke",
    bananen: "banane",
    zwiebeln: "zwiebel",
    brötchen: "brötchen",
    zitronen: "zitrone",
    paprikas: "paprika",
  }),
);
export const product = (name: string) => singular.get(norm(name)) ?? norm(name);
export const keyFor = (i: Ingredient) => i.unit + "|" + product(i.name);
export function quantity({ name, amount, unit }: Ingredient) {
  if (amount === 1 && unit === "Stück") return name;
  let display: string = unit;
  if (amount >= 1000 && (unit === "g" || unit === "ml")) {
    amount /= 1000;
    display = unit === "g" ? "kg" : "l";
  }
  return (
    amount.toLocaleString("de-DE", { maximumFractionDigits: 3 }) +
    " " +
    (unit === "Stück" ? "" : display + " ") +
    name
  );
}

export function aisle(name: string) {
  const n = norm(name);
  if (/dose|passierte|mark$|getrocknet|konserve/.test(n)) return "Konserven";
  if (
    /apfel|äpfel|tomat|kartoff|banane|zwiebel|knoblauch|möhre|karotte|gurke|zitrone|salat|paprika|birne|beere|spinat|kürbis|zucchini|brokkoli|pilz|kraut|kohl|avocado|lauch/.test(
      n,
    )
  )
    return "Obst & Gemüse";
  if (/brot|brötchen|toast|brezel|wrap/.test(n)) return "Backwaren";
  if (
    /milch|joghurt|käse|ei(er)?$|butter|quark|sahne|tofu|feta|mozzarella|skyr|lachs|fleisch|hähnchen/.test(n)
  )
    return "Kühlregal";
  if (
    /nudel|pasta|reis|couscous|linsen|hafer|mehl|kichererbs|bohnen|öl|salz|pfeffer|gewürz|zucker|spaghetti/.test(
      n,
    )
  )
    return "Vorrat";
  if (/saft|wasser|tee|kaffee/.test(n)) return "Getränke";
  return "Sonstiges";
}
