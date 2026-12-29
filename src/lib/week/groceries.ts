import { buyer } from "./shopping-questions";
import { claim, recent } from "./household";
import { shoppingCommand, shoppingList } from "@/lib/agent/shopping";
import { type Planner, type Ingredient, WeekError, weekDays, norm, euro } from "./model";
import { type Command, type Context } from "./actions";
import { shopping } from "./shopping";
import { keyFor, parseFood, product, quantity } from "./food";
import type { Page, Focus, Choice } from "./talk";
import { z } from "zod";

export type Intent = {
  view: Page;
  cmd?: Command;
  note?: string;
  choices?: Choice[];
  offset?: number;
  recipe?: string;
  only?: boolean;
};
export const split = (text: string) =>
  text
    .split(/;|\n|(?<!\d),|,(?!\d)|\s+und\s+/iu)
    .map((s) => s.trim())
    .filter(Boolean);
export function foods(raw: string) {
  const items = split(raw);
  if (!items.length || !shoppingList.safeParse(items).success)
    throw new WeekError("Bitte schick nur kurze Produktnamen und Mengen ohne Links oder Zugangsdaten.");
  return items.map(parseFood);
}
export function localDate(value: string, today: string) {
  const m = /^(\d\d?)\.(\d\d?)\.?(\d{4})?$/u.exec(value);
  if (!m) throw new WeekError("Bitte nenne ein Datum wie 18.06.2027.");
  const year = m[3] ?? today.slice(0, 4);
  const suffix = "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
  const date = year + suffix;
  return z.iso.date().parse(!m[3] && date < today ? String(Number(year) + 1) + suffix : date);
}
export function cents(raw: string) {
  return Math.round(Number(raw.replace(",", ".")) * 100);
}
export const plain = ({ name, amount, unit }: Ingredient) => ({ name, amount, unit });
// Signed buttons and model tools share the same conflict and alternative offer.
export function claimIntent(
  p: Planner,
  c: Context,
  rows: ReturnType<typeof shopping>["list"],
  keys: string[],
  release: boolean,
): Intent {
  const { today } = c;
  for (const row of rows.filter((i) => keys.includes(i.key))) {
    const owner = claim(p, today, row.key);
    if (!owner || owner.actor === c.actor) continue;
    const available = rows.find((i) => !keys.includes(i.key) && !claim(p, today, i.key));
    const offer = available && !release && keys.length === 1 ? available : undefined;
    const choices: Choice[] = [["Einkaufsliste", "shopping"]];
    if (offer) choices.unshift(["Ja, mach ich", "take " + offer.key]);
    return {
      view: "shopping",
      only: true,
      choices,
      note:
        buyer(c, owner.actor, row) +
        (offer
          ? " Kannst du stattdessen " + quantity(offer) + " besorgen?"
          : keys.length > 1
            ? " Ich habe die Aufteilung so gelassen."
            : ""),
    };
  }
  return {
    view: "shopping",
    only: true,
    choices: [["Einkaufsliste", "shopping"]],
    cmd: { type: "claim", keys, release },
  };
}

export function groceries(
  p: Planner,
  c: Context,
  text: string,
  button?: string,
  prior?: Focus,
  modelForListEdits = false,
): Intent | undefined {
  const t = norm(text),
    today = c.today;
  const cart = () => shopping(p, today, weekDays(c.start)[6]).list;
  if (/^(?:was hat sich (?:in der familienwoche )?geändert|familienverlauf|wer hat was geändert)$/u.test(t))
    return {
      view: "home",
      only: true,
      note: "*Zuletzt in eurer Familienwoche*\n" + recent(p, c.members, c.actor),
      choices: [
        ["Einkaufsliste", "shopping"],
        ["Wochenessen", "meals"],
      ],
    };
  const take = button?.startsWith("take ") ? button.slice(5) : undefined;
  const assign = /^ich (übernehme|kaufe|gebe) (?:beim einkauf )?(.+?)(?: wieder frei| frei)?$/iu.exec(text);
  if (take || (assign && (prior?.view === "shopping" || t.includes("beim einkauf")))) {
    const rows = cart();
    if (
      take &&
      (!prior?.choices.includes("take " + take) ||
        prior.asOf !== today ||
        !rows.some((row) => row.key === take) ||
        claim(p, today, take))
    ) {
      throw new WeekError("Die Liste hat sich geändert. Schau kurz nach, was noch fehlt.");
    }
    const keys = take
      ? [take]
      : foods(assign![2]).map((i) => {
          const exact = rows.filter((row) => product(row.name) === product(i.name));
          const matches = exact.length
            ? exact
            : rows.filter((row) => product(row.name) === product(i.name.replace(/^(?:den|die|das) /iu, "")));
          if (matches.length !== 1)
            throw new WeekError(
              "Bei „" + i.name + "“ bin ich nicht sicher, was du meinst. Schau bitte kurz auf die Liste.",
            );
          return matches[0].key;
        });
    const release = !!assign && norm(assign[1]) === "gebe";
    return claimIntent(p, c, rows, keys, release);
  }
  if (prior?.view === "shopping") {
    const instead = /^(?:(?:doch )?lieber |doch )?(.+?) statt (.+)$/iu.exec(text);
    const change = /^(?:ersetze?|tausch(?:e)?) (.+?) (?:durch|gegen) (.+)$/iu.exec(text);
    if (instead || change) {
      const name = instead?.[2] ?? change![1];
      const choices = p.manual.filter((i) => product(i.name) === product(name));
      const replacement = foods(instead?.[1] ?? change![2]);
      if (choices.length !== 1 || replacement.length !== 1)
        throw new WeekError(
          "Das geht nur für einen eindeutigen Zusatz. Zutaten aus Rezepten änderst du über die Mahlzeit.",
        );
      const row = choices[0];
      const item = replacement[0];
      const explicit = norm(item.name) !== norm(instead?.[1] ?? change![2]);
      return {
        view: "shopping",
        cmd: { type: "replace", id: row.id, item: explicit ? item : { ...plain(row), name: item.name } },
      };
    }
    const drop = /^(?:streich(?:e)?|entferne?) (.+?)(?: von der liste)?$/iu.exec(text);
    if (drop) {
      const matches = p.manual.filter((i) => product(i.name) === product(drop[1]));
      if (matches.length !== 1)
        throw new WeekError(
          "Ich kann nur einen eindeutigen Zusatz streichen. Ein Rezept änderst du über den Tag.",
        );
      return { view: "shopping", cmd: { type: "remove", id: matches[0].id } };
    }
  }
  // Older signed cards can still carry the previous picker action.
  if (button === "numbers" || button?.startsWith("pick ")) {
    const offset = button === "numbers" ? 0 : Number(button.slice(5));
    const rows = cart();
    const page = rows.slice(offset,offset+2);
    if (!page.length) throw new WeekError("Öffne die aktuelle Einkaufsliste.");
    const choices: Choice[] = page.map((item,index) => [
      ("✓ " + (offset+index+1) + " " + item.name).slice(0,20), "buy " + (offset+index),
    ]);
    choices.push(offset + page.length < rows.length
      ? ["Weitere", "pick " + (offset + page.length)] : ["Zur Liste", "shopping"]);
    return {view:"shopping",only:true,choices,
      note:"Tippe auf den gekauften Artikel.\n"+page.map((item,i)=> (offset+i+1)+". "+quantity(item)).join("\n")};
  }
  const buy = (items: Ingredient[]): Intent => ({
    view: "shopping",
    cmd: { type: "buy", items: items.map(plain) },
    note: "✓ " + items.map(quantity).join(", ") + " abgehakt.",
  });
  const byIndex = (index: number) => {
    const row = cart()[index];
    if (!row) throw new WeekError("Diese Nummer steht nicht auf eurer Liste.");
    return row;
  };
  if (button?.startsWith("buy ")) return buy([byIndex(Number(button.slice(4)))]);
  if (prior?.view === "shopping" && /^\d+(?:\s*(?:,|und)\s*\d+)*$/u.test(t))
    return buy([...new Set(t.split(/\s*(?:,|und)\s*/u).map(Number))].map((n) => byIndex(n - 1)));
  const legacy = shoppingCommand(text);
  const done =
    /^(?:ich habe |ich hab )?(.+?) (?:hab(?:e)? ich|haben wir) (?:schon|gekauft|besorgt)$/iu.exec(text) ??
    /^(?:ich habe|ich hab|wir haben) (.+?) (?:schon )?(?:gekauft|besorgt)$/iu.exec(text) ??
    /^(?:gekauft|eingekauft)[: ]+(.+)$/iu.exec(text);
  if (done || legacy?.op === "remove") {
    const rows = cart();
    return buy(
      foods(done?.[1] ?? (legacy?.op === "remove" ? legacy.items.join(";") : "")).map((i) => {
        const candidates = rows.filter((r) => product(r.name) === product(i.name));
        const exact = candidates.filter((r) => keyFor(r) === keyFor(i) && i.amount === r.amount);
        const match =
          exact.length === 1
            ? exact[0]
            : candidates.length === 1 && i.unit === "Stück" && i.amount === 1
              ? candidates[0]
              : null;
        if (!match)
          throw new WeekError(
            "Bei „" +
              quantity(i) +
              "“ ist die Menge oder der Eintrag unklar. Ich habe nichts abgehakt. Schreib „Einkaufsliste“ und dann die Nummern.",
          );
        return match;
      }),
    );
  }
  const why = /^(?:warum|wofür) (?:brauchen wir )?(.+)$/iu.exec(text);
  if (why && prior?.view === "shopping") {
    const row = cart().find((i) => product(i.name) === product(why[1]));
    if (row)
      return {
        view: "shopping",
        note:
          quantity(row) +
          " für " +
          row.reasons.join(", ") +
          (row.change
            ? " · seit dem letzten Vergleich " +
              euro(Math.abs(row.change)) +
              (row.change > 0 ? " teurer" : " günstiger")
            : ""),
        only: true,
        choices: [
          ["Zur Liste", "shopping"],
          ["Abhaken", "buy " + cart().findIndex((i) => i.key === row.key)],
        ],
      };
  }
  // The shared WhatsApp chat can change topics mid-list. Only keep the
  // explicit list command here and let the agent interpret conversational edits.
  const add =
    /^(?:familieneinkauf|einkaufsliste|einkauf)\s*[:+]\s*(.+)$/iu.exec(text) ??
    (modelForListEdits ? null :
    /^(?:setz(?:e|t)?|schreib(?:e)?|pack(?:e)?|tu|füg(?:e)?) (?:bitte )?(.+?) (?:bitte )?auf (?:die |unsere )?(?:einkaufs)?liste(?: hinzu)?$/iu.exec(
      text,
    ) ??
    /^(.+?) (?:bitte )?auf (?:die |unsere )?(?:einkaufs)?liste$/iu.exec(text) ??
    (prior?.view === "shopping" ? /^(?:noch|dazu|und) (.+)$/iu.exec(text) : null));
  if (add || legacy?.op === "add") {
    if (/(?:\bnicht\b|\bkein(?:e|en)?\b|^was |^warum |^streich|^lösche|^ob |^soll )/iu.test(t))
      throw new WeekError("Ich habe nichts ergänzt. Schreib zum Beispiel „Brot auf die Liste“.");
    const items = foods(add?.[1] ?? (legacy?.op === "add" ? legacy.items.join(";") : ""));
    return { view: "shopping", cmd: { type: "add", items }, note: "+ " + items.map(quantity).join(", ") };
  }
  if (
    legacy?.op === "list" ||
    /^(?:einkauf|einkaufsmodus|einkaufen|was (?:brauchen wir|fehlt)(?: noch)?(?: zum einkaufen)?|zeig(?:e)? (?:mir )?(?:die |unsere )?einkaufsliste)(?: für (?:diese|nächste) woche)?$/iu.test(
      t,
    )
  )
    return { view: "shopping" };
  if (/^(?:vorrat|vorräte|kühlschrank|was (?:ist|haben wir) (?:noch )?im (?:vorrat|kühlschrank))$/iu.test(t))
    return { view: "stock" };
  const adjust = /^vorrat (\d+) auf (\d+(?:[,.]\d+)?)(?: bis (.+))?$/iu.exec(t);
  if (adjust) {
    const lot = [...p.pantry].sort((a, b) => (a.expires ?? "z").localeCompare(b.expires ?? "z"))[
      +adjust[1] - 1
    ];
    if (!lot || prior?.view !== "stock")
      throw new WeekError("Lass dir zuerst mit „Vorrat“ die aktuellen Nummern zeigen.");
    return {
      view: "stock",
      cmd: {
        type: "adjust",
        id: lot.id,
        amount: Number(adjust[2].replace(",", ".")),
        expires: adjust[3] ? localDate(adjust[3], today) : lot.expires,
      },
    };
  }
  const pantry =
    /^(?:vorrat\s*[:+]|im kühlschrank (?:ist|sind)|wir haben noch)\s*(.+?)(?: (?:haltbar )?bis (.+))?$/iu.exec(
      text,
    );
  if (pantry && (!t.startsWith("wir haben noch") || prior?.view === "stock")) {
    const expires = pantry[2] ? localDate(pantry[2], today) : undefined;
    return { view: "stock", cmd: { type: "stock", items: foods(pantry[1]).map((i) => ({ ...i, expires })) } };
  }
  if (
    /^(ausgaben|kosten|wochenbudget|was kostet (?:der |unser )?einkauf|wie viel haben wir (?:diesen monat )?ausgegeben)$/u.test(
      t,
    )
  )
    return { view: "money" };
  const budget = /^wochenbudget (?:auf )?(\d+(?:[.,]\d{1,2})?)\s*(?:€|euro)?$/u.exec(t);
  if (budget)
    return { view: "money", cmd: { type: "settings", value: { ...p.settings, budget: cents(budget[1]) } } };
  if (t === "angebote") return { view: "offers" };
  const offer = /^angebot[: ]+([^,]+),\s*([^,]+),\s*(\d+(?:[.,]\d{1,2})?)\s*(?:€|euro)?,\s*bis (.+)$/iu.exec(
    text,
  );
  if (offer)
    return {
      view: "offers",
      cmd: {
        type: "offer",
        value: {
          store: offer[1],
          ...parseFood(offer[2]),
          cents: cents(offer[3]),
          until: localDate(offer[4], today),
        },
      },
    };
  const refund =
    /^einkauf (\d+) (?:erstattung|gutschrift) (?:von )?(\d+(?:[.,]\d{1,2})?)\s*(?:€|euro)$/iu.exec(t);
  if (refund) {
    const bill = p.receipts.at(-Number(refund[1]));
    if (prior?.view !== "receipts" || !bill || !Number(refund[1]))
      throw new WeekError("Öffne erst „Einkäufe“ und nenne dann die Nummer auf deiner Liste.");
    return { view: "money", cmd: { type: "refund", id: bill.id, cents: cents(refund[2]) } };
  }
  const undo = /^einkauf (\d+) rückgängig$/iu.exec(text);
  if (undo) {
    const r = p.receipts.at(-Number(undo[1]));
    if (!r || prior?.view !== "receipts" || Number(undo[1]) < 1)
      throw new WeekError("Bitte rufe vorher „Einkäufe“ auf.");
    return { view: "receipts", cmd: { type: "undoBuy", id: r.id } };
  }
  if (t === "einkäufe") return { view: "receipts" };
}
