import { z } from "zod";

const limit = 32;
const item = z.string().min(1).max(56).regex(/^[\p{L}\p{M}\p{N} .,()&%+/'’-]+$/u)
  .refine(s => /\p{L}/u.test(s) && !/\d{5}|passwort|kennwort|\bpin\b|token|zugangscode/iu.test(s));
export const shoppingList = z.array(item).max(limit);
const key = (s: string) => s.normalize("NFC").toLowerCase().trim().replace(/ +/gu, " ");
// Match a complete source span, not a substring of a different product.
// Segmentation handles accents and punctuation without a product dictionary.
const segmenter = new Intl.Segmenter("de", { granularity: "word" });
export function groundedProducts(current: string, names: string[]) {
  const source = key(current);
  const boundaries = new Set(Array.from(segmenter.segment(source), part => part.index));
  boundaries.add(source.length);
  return names.every(raw => {
    const name = key(raw);
    if (!name) return false;
    for (let i = source.indexOf(name); i !== -1; i = source.indexOf(name, i + 1)) {
      if (boundaries.has(i) && boundaries.has(i + name.length)) return true;
    }
    return false;
  });
}

const help = "Mit „Familieneinkauf: Milch, Brot“ ergänzt du die gemeinsame Liste für alle in der Familie. „Eingekauft: Milch“ entfernt den Eintrag.";

export function shoppingCommand(text: string) {
  if (/^(?:(?:zeige? (?:mir )?)?(?:die |unsere )?einkaufsliste|was steht auf (?:der|unserer) einkaufsliste|was müssen wir (?:noch )?einkaufen)[?!.]*$/iu.test(text))
    return { kind: "shopping", op: "list" } as const;
  const match = /^(familieneinkauf|eingekauft|einkaufsliste)\s*:\s*([\s\S]*)$/iu.exec(text);
  if (!match) return;
  if (key(match[1]) === "einkaufsliste") return { kind: "shopping", op: "help" } as const;
  const items = match[2].split(/(?<!\d),|,(?!\d)|;|\r?\n/u).map(s => s.trim().normalize("NFC").replace(/ +/gu, " "));
  return { kind: "shopping", op: key(match[1]) === "eingekauft" ? "remove" : "add", items } as const;
}

type Command = NonNullable<ReturnType<typeof shoppingCommand>>;
export function editShopping(list: string[], cmd: Command): { text: string; updated?: string[] } {
  if (cmd.op === "help") return { text: help };
  if (cmd.op === "list") return { text: (list.length ?
    "Eure Einkaufsliste\n" + list.map(s => "• " + s).join("\n") : "Eure Einkaufsliste ist leer.") + "\n\n" + help };
  if (!shoppingList.safeParse(cmd.items).success)
    return { text: "Bitte bis zu 32 kurze Einträge ohne Links oder Zugangsdaten. Die Liste bleibt unverändert. " + help };
  const existing = new Set(list.map(key));
  const selected = new Set(cmd.items.map(key));
  if (cmd.op === "remove") {
    if (cmd.items.some(s => !existing.has(key(s)))) return {
      text: "Mindestens ein Eintrag fehlt oder heißt anders. Ich habe nichts entfernt. Schau unter „Einkaufsliste“ nach."
    };
    const updated = list.filter(s => !selected.has(key(s)));
    return { text: updated.length ? "Abgehakt. Noch auf eurer Liste\n" + updated.map(s => "• " + s).join("\n") :
      "Abgehakt. Eure Einkaufsliste ist leer.", updated };
  }
  const added = cmd.items.filter(s => {
    if (existing.has(key(s))) return false;
    existing.add(key(s));
    return true;
  });
  if (!added.length) return { text: "Das steht schon auf eurer Einkaufsliste." };
  if (list.length + added.length > limit) return { text: "Auf eure Liste passen 32 Einträge. Ich habe nichts hinzugefügt." };
  return { text: "Neu auf eurer gemeinsamen Einkaufsliste\n" + added.map(s => "• " + s).join("\n") +
    "\n\nMit „Einkaufsliste“ siehst du alles.", updated: [...list, ...added] };
}
