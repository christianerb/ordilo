import { z } from "zod";

export const subscriptions = z.strictObject({
  last: z.number().int().nonnegative(),
  entries: z.array(z.strictObject({
    id: z.number().int().positive(),
    title: z.string().min(1).max(48),
    cents: z.number().int().positive().max(999999),
    annual: z.boolean(),
  })).max(12),
});
type Ledger = z.infer<typeof subscriptions>;
const help = "Schreib „Abo: Musik 9,99 € monatlich“ oder „Abo: Verein 120 € jährlich“. „Meine Abos“ zeigt deine privaten Einträge. Keine Kontodaten senden.";
const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const amount = (cents: number) => euro.format(cents / 100);
const year = (item: Ledger["entries"][number]) => item.cents * (item.annual ? 1 : 12);

export function subscriptionCommand(text: string) {
  if (/^(?:meine abos|was kosten meine abos|abo-check)[?!.]*$/iu.test(text)) return { op: "list" } as const;
  const create = /^abo:\s*([\p{L}][\p{L}\p{M} &+\d-]{0,47}?) ([1-9]\d{0,3}|0)(?:,(\d{1,2}))? *(?:€|euro) (monatlich|jährlich)[.!]?$/iu.exec(text);
  if (create) {
    const title = create[1].trim().normalize("NFC").replace(/ +/gu, " ");
    const cents = Number(create[2]) * 100 + Number((create[3] ?? "").padEnd(2, "0"));
    if (cents && !/\d{4}|passwort|kennwort|\bpin\b|token|geheim|code|iban/iu.test(title))
      return { op: "add", title, cents, annual: /^j/iu.test(create[4]) } as const;
  }
  const remove = /^abo #?([1-9]\d{0,8}) (?:aus (?:der|meiner) liste entfernen|eintrag löschen)[.!]?$/iu.exec(text);
  if (remove) return { op: "remove", id: Number(remove[1]) } as const;
  const compare = /^was spare ich ohne abo #?([1-9]\d{0,8})[?!.]*$/iu.exec(text);
  if (compare) return { op: "compare", id: Number(compare[1]) } as const;
  if (/^abo(?:\s*:| #?\d)/iu.test(text)) return { op: "help" } as const;
}

export function changeCosts(prior: Ledger | undefined, cmd: NonNullable<ReturnType<typeof subscriptionCommand>>): { text: string; updated?: Ledger } {
  const { entries, last } = prior ?? { entries: [], last: 0 };
  if (cmd.op === "help") return { text: help };
  if (cmd.op === "add") {
    const { title, cents, annual } = cmd;
    const existing = entries.find(item => item.title.toLowerCase() === title.toLowerCase());
    if (existing) return { text: "Abo " + existing.id + " hat schon diesen Namen. Prüfe „Meine Abos“." };
    if (entries.length >= 12) return { text: "Du hast bereits zwölf Abos gespeichert. Prüfe „Meine Abos“." };
    const id = last + 1;
    const item = { id, title, cents, annual };
    return { text: "Abo " + id + " ist unter „Meine Abos“ privat gespeichert. Das sind " + amount(year(item)) + " im Jahr.",
      updated: { last: id, entries: [...entries, item] } };
  }
  const sum = entries.reduce((n, item) => n + year(item), 0);
  if (cmd.op === "list") {
    if (!entries.length) return { text: help };
    const sorted = [...entries].sort((a, b) => year(b) - year(a));
    const rows = sorted.map(i => "• Abo " + i.id + " · " + i.title + " · " + amount(i.cents) + (i.annual ? " jährlich" : " monatlich"));
    return { text: "Deine Einträge kosten zusammen " + amount(sum) + " im Jahr. Das sind im Schnitt " +
      amount(sum / 12) + " im Monat.\n" + rows.join("\n") + "\n\n„Was spare ich ohne Abo " + sorted[0].id +
      "?“ rechnet es vor. „Abo " + sorted[0].id + " aus der Liste entfernen“ löscht nur den Eintrag." };
  }
  const found = entries.find(item => item.id === cmd.id);
  if (!found) return { text: "Diesen Eintrag finde ich nicht. Prüfe „Meine Abos“." };
  if (cmd.op === "remove") return { text: "Eintrag entfernt. Der Vertrag läuft unverändert weiter.",
    updated: { last, entries: entries.filter(item => item !== found) } };
  return { text: "Ohne „" + found.title + "“ wären es " + amount(sum - year(found)) + " pro Jahr. Mögliche Ersparnis bei gleichbleibenden Preisen für zwölf volle Monate " +
    amount(year(found)) + ". Laufzeiten und Gebühren sind nicht berücksichtigt. Ich habe nichts gekündigt." };
}
