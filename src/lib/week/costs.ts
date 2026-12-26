import { type Planner, WeekError, euro } from "./model";

export function spending(p: Planner, during: (day: string) => boolean) {
  let gross = 0,
    unknown = 0,
    credits = 0;
  for (const bill of p.receipts) {
    if (during(bill.day))
      for (const item of bill.lines) {
        if (item.cents === undefined) unknown++;
        else gross += item.cents;
      }
    for (const entry of bill.refunds ?? []) if (during(entry.day)) credits += entry.cents;
  }
  return { net: gross - credits, credits, gross, unknown };
}
export function credit(p: Planner, billId: string, cents: number, today: string, id: string) {
  const bill = p.receipts.find((b) => b.id === billId);
  if (!bill || bill.day > today) throw new WeekError("Dieser Einkauf fehlt.");
  if (bill.lines.some((l) => l.cents === undefined))
    throw new WeekError("Für diese Gutschrift fehlt der Preis auf dem Bon.");
  const balance =
    bill.lines.reduce((a, l) => a + l.cents!, 0) - (bill.refunds ?? []).reduce((a, r) => a + r.cents, 0);
  if (cents > balance)
    throw new WeekError("Auf diesen Einkauf entfallen noch höchstens " + euro(balance) + ".");
  bill.refunds ??= [];
  if (bill.refunds.some((v) => v.id === id)) throw new WeekError("Diese Erstattung ist schon erfasst.");
  bill.refunds.push({ day: today, cents, id });
  return euro(cents) + " als Gutschrift erfasst. Der Vorrat bleibt unverändert.";
}
