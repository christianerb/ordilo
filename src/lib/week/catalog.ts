import { settingsFor } from "./model";
import { parseFood } from "./food";
import { recipe, type Planner, type Recipe, type Slot } from "./model";

function dish(
  id: string,
  title: string,
  minutes: number,
  items: string,
  steps: string,
  allergens = "",
  suitable: Recipe["suitable"] = "vegan",
  slots: Slot[] = ["Mittag", "Abend"],
  tags: string[] = [],
) {
  return recipe.parse({
    id,
    title,
    minutes,
    slots,
    tags,
    suitable,
    servings: 4,
    checked: true,
    source: "Ordilo",
    ingredients: items.split(";").map(parseFood),
    steps: steps.split("|"),
    allergens: allergens ? allergens.split(",") : [],
  });
}
const morning: Slot[] = ["Frühstück", "Brotdose"];
export const baseRecipes = [
  dish(
    "lemon",
    "Zitronen-Spaghetti",
    18,
    "400 g Spaghetti;2 Zitronen;40 ml Olivenöl;1 Bund Petersilie",
    "Spaghetti nach Packung kochen. Eine Tasse Kochwasser aufheben.|Zitronen auspressen, Petersilie hacken. Mit Öl und etwas Kochwasser unter die Nudeln heben.",
    "Weizen,Gluten",
  ),
  dish(
    "rice",
    "Bunte Reis-Pfanne",
    25,
    "300 g Reis;400 g Möhren;2 Paprika;200 g Erbsen;20 ml Rapsöl",
    "Reis nach Packung garen.|Möhren und Paprika würfeln. In Öl bei mittlerer Hitze 10 Minuten braten, Erbsen zugeben und vollständig durchgaren. Mit dem Reis mischen.",
  ),
  dish(
    "stew",
    "Roter Linsentopf",
    30,
    "300 g rote Linsen;400 g passierte Tomaten;300 g Möhren;1 Zwiebel;20 ml Rapsöl",
    "Zwiebel und Möhren klein schneiden. In Öl anschwitzen.|Linsen abspülen, mit Tomaten und 800 ml Wasser für vier Personen zugeben. 20 Minuten weich kochen und nach Bedarf Wasser nachgießen.",
    "",
    "vegan",
    undefined,
    ["Vorkochen", "Winter"],
  ),
  dish(
    "sheet",
    "Kartoffeln vom Blech",
    45,
    "1200 g Kartoffeln;500 g Möhren;2 Zwiebeln;40 ml Rapsöl;2 TL Paprikapulver",
    "Gemüse in kleine Spalten schneiden. Mit Öl und Paprikapulver mischen.|Bei 200 °C Umluft etwa 35 Minuten backen, nach der Hälfte wenden. Im Airfryer portionsweise bei 180 °C etwa 20 Minuten garen.",
    "",
    "vegan",
    undefined,
    ["Airfryer", "Herbst"],
  ),
  dish(
    "beans",
    "Mais-Bohnen-Salat",
    10,
    "2 Dosen Kidneybohnen;1 Dose Mais;2 Paprika;1 Zitrone;20 ml Olivenöl",
    "Vorgegarte Bohnen und Mais abgießen und abspülen. Paprika würfeln.|Mit Zitronensaft und Öl mischen.",
    "",
    "vegan",
    ["Brotdose", "Mittag", "Abend"],
    ["Sommer"],
  ),
  dish(
    "wrap",
    "Gurken-Wraps",
    10,
    "8 Wraps;1 Gurke;300 g Hummus;200 g Möhren",
    "Wraps nach Packung vorbereiten. Gurke und Möhren in dünne Streifen schneiden.|Mit Hummus bestreichen, belegen und fest aufrollen. Für unterwegs kühl halten.",
    "Sesam,Weizen,Gluten",
    "vegan",
    ["Brotdose", "Mittag", "Abend"],
  ),
  dish(
    "bulgur",
    "Couscous mit Tomaten",
    15,
    "300 g Couscous;400 g Tomaten;1 Gurke;30 ml Olivenöl;1 Zitrone",
    "Couscous nach Packung mit heißem Wasser quellen lassen.|Gemüse würfeln, Zitrone auspressen. Mit Öl und Couscous vermengen.",
    "Gluten,Weizen",
    "vegan",
    undefined,
    ["Sommer"],
  ),
  dish(
    "soup",
    "Möhren-Kartoffel-Suppe",
    35,
    "700 g Möhren;500 g Kartoffeln;1 Zwiebel;20 ml Rapsöl;200 ml Kokosmilch",
    "Gemüse schälen, würfeln und in Öl anschwitzen.|Knapp mit Wasser bedecken. 25 Minuten weich kochen, Kokosmilch einrühren und mit dem Stabmixer pürieren.",
    "",
    "vegan",
    undefined,
    ["Vorkochen", "Winter"],
  ),
  dish(
    "pumpkin",
    "Kürbis mit Kichererbsen",
    40,
    "900 g Hokkaido-Kürbis;2 Dosen Kichererbsen;1 Zwiebel;30 ml Olivenöl;1 TL Kreuzkümmel",
    "Kürbis entkernen, klein würfeln. Zwiebel in Spalten schneiden, vorgegarte Kichererbsen abgießen.|Alles mit Öl und Gewürz vermengen. Bei 200 °C Umluft etwa 30 Minuten weich backen.",
    "",
    "vegan",
    undefined,
    ["Herbst"],
  ),
  dish(
    "pasta",
    "Pasta mit Erbsen",
    20,
    "400 g Nudeln;300 g Erbsen;200 g Frischkäse;1 Zitrone",
    "Nudeln kochen, Erbsen nach Packungsangabe mitgaren.|Etwas Kochwasser abnehmen. Nudeln und Erbsen abgießen. Frischkäse mit Kochwasser und Zitronensaft verrühren und unterheben.",
    "Milch,Laktose,Gluten,Weizen",
    "vegetarisch",
  ),
  dish(
    "eggs",
    "Rührei mit Tomaten",
    12,
    "8 Eier;300 g Tomaten;20 ml Rapsöl;400 g Vollkornbrot",
    "Tomaten würfeln und in Öl anbraten.|Eier aufschlagen, verquirlen und zugeben. Unter Rühren vollständig stocken lassen. Mit Brot servieren.",
    "Ei,Gluten,Weizen",
    "vegetarisch",
    ["Frühstück", "Abend"],
  ),
  dish(
    "gnocchi",
    "Gnocchi mit Spinat",
    15,
    "800 g Gnocchi;300 g Spinat;250 g Tomaten;20 ml Olivenöl",
    "Gnocchi nach Packung garen und in Öl anbraten.|Gewaschenen Spinat und halbierte Tomaten zugeben. Unter Rühren durchgaren.",
    "Ei,Gluten,Weizen,Milch",
    "vegetarisch",
    undefined,
    ["Frühling"],
  ),
  dish(
    "oats",
    "Apfel-Haferbrei",
    10,
    "240 g Haferflocken;800 ml Haferdrink;2 Äpfel;1 TL Zimt",
    "Flocken mit Haferdrink aufkochen und 5 Minuten unter Rühren köcheln.|Äpfel reiben und mit Zimt unterheben.",
    "Hafer,Gluten",
    "vegan",
    ["Frühstück"],
  ),
  dish(
    "break",
    "Bananenquark",
    5,
    "500 g Quark;3 Bananen;120 g Haferflocken",
    "Bananen zerdrücken. Mit Quark und Flocken verrühren. Zum Mitnehmen dicht verschließen und kühl halten.",
    "Milch,Laktose,Gluten,Hafer",
    "vegetarisch",
    morning,
  ),
  dish(
    "box",
    "Gurkenbrote & Apfel",
    8,
    "400 g Vollkornbrot;150 g Frischkäse;1 Gurke;2 Äpfel",
    "Brot bestreichen und mit Gurkenscheiben belegen.|Äpfel in Spalten schneiden, getrennt einpacken und alles kühl halten.",
    "Milch,Laktose,Weizen,Gluten",
    "vegetarisch",
    morning,
  ),
  dish(
    "snack",
    "Hafer-Bananen-Taler",
    25,
    "4 Bananen;240 g Haferflocken;1 TL Zimt",
    "Bananen zerdrücken und mit den Flocken und Zimt mischen.|Flache Taler formen. Bei 180 °C Umluft etwa 18 Minuten backen. Auskühlen lassen.",
    "Gluten,Hafer",
    "vegan",
    morning,
  ),
  dish(
    "fruit",
    "Apfel-Birnen-Müsli",
    8,
    "2 Äpfel;2 Birnen;250 g Haferflocken;600 ml Haferdrink",
    "Obst waschen und klein schneiden. Mit Flocken und Haferdrink mischen. Zum Mitnehmen kühl halten.",
    "Hafer,Gluten",
    "vegan",
    morning,
  ),
];
export const cookbook = (p: Planner) => [...p.recipes, ...baseRecipes];
export const findRecipe = (p: Planner, id: string) => cookbook(p).find((r) => r.id === id);

// Conservative ingredient matching. Never infer absence of traces from labels.
const families = [
  [
    "nuss",
    "nüsse",
    "schalenfrüchte",
    "erdnüsse",
    "haselnüsse",
    "walnüsse",
    "mandeln",
    "cashews",
    "pistazien",
    "paranuss",
    "macadamia",
    "schalenfrucht",
    "erdnuss",
    "mandel",
    "haselnuss",
    "walnuss",
    "cashew",
    "pistazie",
    "pekannuss",
  ],
  ["milch", "laktose", "lactose", "käse", "joghurt", "sahne", "quark", "butter"],
  ["weizen", "gluten", "dinkel", "gerste", "roggen", "hafer"],
  ["soja", "tofu", "soya"],
  [
    "ei",
    "eier",
    "hühnerei",
    "hühnereier",
    "eipulver",
    "eiklar",
    "eigelb",
    "vollei",
    "eiernudel",
    "spiegelei",
    "rührei",
    "mayonnaise",
  ],
  ["sesam", "tahin", "hummus"],
];
export function exclusion(r: Recipe, p: Planner, day?: string) {
  const rules = day ? settingsFor(p, day) : p.settings;
  const fields = [r.title, ...r.allergens, ...r.ingredients.map((i) => i.name)].map((s) =>
    s.toLocaleLowerCase("de").normalize("NFC"),
  );
  for (const blocked of rules.exclude) {
    const b = blocked.toLocaleLowerCase("de").normalize("NFC");
    const terms = families.find((g) => g.includes(b)) ?? [b];
    if (
      terms.some((t) =>
        fields.some((f) =>
          t === "ei" || t === "eier" ? /(^|[^\p{L}])ei(er)?([^\p{L}]|$)/u.test(f) : f.includes(t),
        ),
      )
    )
      return blocked;
  }
  if (!r.checked || r.suitable === "unbekannt") return "Zutaten prüfen";
  const diet = rules.diet;
  if ((diet === "vegan" && r.suitable !== "vegan") || (diet === "vegetarisch" && r.suitable === "gemischt"))
    return "Ernährungsweise";
  return null;
}
