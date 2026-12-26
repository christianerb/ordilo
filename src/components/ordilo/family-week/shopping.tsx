"use client";
import { useState } from "react";
import { Check, Plus, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { euro, shortDate, WeekError } from "@/lib/week/model";
import { parseFood, quantity } from "@/lib/week/food";
import type { Panel } from "./week-client";

function Add({ change, stock = false }: Pick<Panel, "change"> & { stock?: boolean }) {
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget,
          fields = new FormData(form);
        try {
          const items = String(fields.get("items"))
            .split(/;|,(?!\d)/u)
            .map(parseFood);
          const expires = String(fields.get("expires") || "") || undefined;
          setError("");
          if (
            await change(
              stock
                ? { type: "stock", items: items.map((i) => ({ ...i, expires })) }
                : { type: "add", items },
            )
          )
            form.reset();
        } catch (err) {
          setError(err instanceof WeekError ? err.message : "Bitte prüfe die Eingabe.");
        }
      }}
    >
      {stock && (
        <label className="flex items-center gap-2 text-sm">
          Haltbar bis
          <Input className="w-auto" type="date" name="expires" />
        </label>
      )}
      <div className="flex gap-2">
        <Input required name="items" placeholder="1,5 l Milch, 6 Eier" aria-label="Produkte und Mengen" />
        <Button aria-label={stock ? "Vorrat ergänzen" : "Auf die Liste"}>
          <Plus /> Ergänzen
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

function Spending({ week }: { week: Panel["week"] }) {
  const { estimate, unknown } = week.cart;
  const left = (week.weekRules ?? week.settings).budget - week.spentWeek - estimate;
  return (
    <div className="rounded-2xl bg-primary p-4 text-primary-foreground">
      <div className="flex justify-between gap-3">
        <div>
          <p className="text-sm">Diese Woche erfasst</p>
          <p className="text-xl font-semibold tabular-nums">{euro(week.spentWeek)}</p>
        </div>
        <div className="text-right">
          <p className="text-sm">Einkauf geschätzt</p>
          <p className="text-xl font-semibold tabular-nums">
            {estimate || !unknown ? euro(estimate) : "offen"}
          </p>
        </div>
      </div>
      <div className="mt-2 text-xs">
        {(week.weekRules ?? week.settings).budget > 0 && (
          <p>{left < 0 ? euro(-left) + " über Budget" : euro(left) + " übrig"} bei bekannten Preisen</p>
        )}
        {!!week.weekCosts?.credits && <p>Davon abgezogen · {euro(week.weekCosts.credits)} erstattet</p>}
        {!!week.weekCosts?.unknown && <p>{week.weekCosts.unknown} gekaufte Positionen ohne Preis</p>}
        {unknown > 0 && <p>{unknown} offene Positionen ohne Preis</p>}
        <p>
          Monat {week.month} · {euro(week.spentMonth)} erfasst
        </p>
      </div>
    </div>
  );
}
export function Cart({
  week,
  change,
  pending,
  check,
}: Panel & { pending: string[]; check: (ticket: string) => void }) {
  const { list, restock } = week.cart;
  const [compact, toggle] = useState(false);
  const last = week.receipts[0];
  return (
    <>
      {!compact && <Spending week={week} />}
      <Add change={change} />
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">{list.length - pending.length} offen</h3>
        <Button variant="outline" aria-pressed={compact} size="sm" onClick={() => toggle(!compact)}>
          {compact ? "Details zeigen" : "Im Laden"}
        </Button>
      </div>
      {!!pending.length && <p role="status">{pending.length} Häkchen warten auf die Verbindung.</p>}
      {last?.store === "Abgehakt" && (
        <Button variant="secondary" onClick={() => void change({ type: "undoBuy", id: last.id })}>
          <Undo2 /> Letztes Abhaken zurücknehmen
        </Button>
      )}
      {!list.length && (
        <div className="rounded-2xl border border-dashed p-6 text-center">
          <Check className="mx-auto mb-2 text-primary" />
          Nichts offen. Ergänze einen Wunsch oder plane euer Essen.
        </div>
      )}
      {Array.from(new Set(list.map((r) => r.group))).map((group) => (
        <section key={group} className="rounded-2xl border bg-card px-4 py-2">
          <h4 className="py-2 text-sm font-medium text-muted-foreground">{group}</h4>
          <ul className="divide-y">
            {list
              .filter((r) => r.group === group)
              .map((row) => {
                const marked = pending.includes(row.ticket);
                return (
                  <li key={row.key} className="py-1">
                    <button
                      className="flex min-h-12 w-full items-center gap-3 text-left"
                      role="checkbox"
                      aria-checked={marked}
                      onClick={() => check(row.ticket)}
                    >
                      <span className="grid size-6 shrink-0 place-items-center rounded-lg border border-primary">
                        {marked && <Check size={18} />}
                      </span>
                      <span className={"grow break-words font-medium " + (marked ? "line-through" : "")}>
                        {quantity(row)}
                      </span>
                      {row.estimate !== null && (
                        <span className="text-sm tabular-nums">≈ {euro(row.estimate)}</span>
                      )}
                    </button>
                    {!compact && (
                      <div className="mb-2 ml-9 space-y-1 text-xs leading-relaxed text-muted-foreground">
                        <p>{row.reasons.join(" · ")}</p>
                        {row.owner && !row.mine ? (
                          <p>Übernommen von {row.owner}</p>
                        ) : (
                          <button
                            className="min-h-8 font-medium text-primary underline"
                            onClick={() => void change({ type: "claim", keys: [row.key], release: row.mine })}
                          >
                            {row.mine ? "Für mich reserviert · Freigeben" : "Ich übernehme das"}
                          </button>
                        )}
                        {row.best && (
                          <p>
                            {row.best.store} · {row.best.packs} × für zusammen {euro(row.best.cost)} bis{" "}
                            {shortDate(row.best.until)}
                          </p>
                        )}
                        {!!row.change && (
                          <p>
                            {euro(Math.abs(row.change))} {row.change > 0 ? "teurer" : "günstiger"} als zuletzt
                          </p>
                        )}
                        {week.manual
                          .filter((m) => row.manual.includes(m.id))
                          .map((m) => (
                            <button
                              key={m.id}
                              className="min-h-8 text-primary underline"
                              onClick={() => void change({ type: "remove", id: m.id })}
                            >
                              Extra streichen · {quantity(m)}
                            </button>
                          ))}
                      </div>
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      {!compact && restock.length > 0 && (
        <section>
          <h4 className="mb-2 font-semibold">Wieder nötig?</h4>
          <div className="flex flex-wrap gap-2">
            {restock.map((i) => (
              <Button
                variant="outline"
                key={i.name + i.unit}
                onClick={() => void change({ type: "add", items: [i] })}
              >
                <Plus />
                {quantity(i)}
              </Button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
export function Stock({ week, change }: Panel) {
  return (
    <>
      <Spending week={week} />
      <h3 className="font-semibold">Eure Vorräte · {week.expiring} bald fällig</h3>
      <Add change={change} stock />
      <div className="divide-y rounded-2xl border bg-card px-4">
        {!week.pantry.length && (
          <p className="py-5 text-sm text-muted-foreground">
            Noch keine Vorräte. Schick auch ein Foto an WhatsApp und antworte mit „Vorrat erkennen“.
          </p>
        )}
        {week.pantry.map((item) => (
          <details key={item.id + item.amount + item.expires} className="py-3">
            <summary className="cursor-pointer font-medium">
              {quantity(item)}
              {item.expires && (
                <span className="ml-2 text-sm text-muted-foreground">
                  {item.expires < week.today ? "Datum vorbei" : "bis"} {shortDate(item.expires)}
                </span>
              )}
            </summary>
            <form
              className="mt-3 flex flex-wrap items-end gap-2 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                void change({
                  type: "adjust",
                  id: item.id,
                  amount: Number(fields.get("amount")),
                  expires: String(fields.get("expires")) || undefined,
                });
              }}
            >
              <label>
                Menge in {item.unit}
                <Input
                  className="w-28"
                  type="number"
                  step=".001"
                  min="0"
                  required
                  name="amount"
                  defaultValue={item.amount}
                />
              </label>
              <label>
                Haltbar bis
                <Input type="date" name="expires" defaultValue={item.expires} />
              </label>
              <Button>Speichern</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void change({ type: "adjust", id: item.id, amount: 0 })}
              >
                Aufgebraucht
              </Button>
            </form>
          </details>
        ))}
      </div>
      <h3 className="font-semibold">Letzte Einkäufe</h3>
      {week.receipts.map((r) => (
        <details className="rounded-2xl border bg-card p-4" key={r.id}>
          <summary className="cursor-pointer">
            {shortDate(r.day)} · {r.store} · {r.lines.length} Positionen
          </summary>
          {r.lines.map((l, i) => (
            <p className="my-2 text-sm" key={i}>
              {quantity(l)} · {l.cents === undefined ? "ohne Preis" : euro(l.cents)}
            </p>
          ))}
          {r.credits?.map((credit, k) => (
            <p key={k}>
              {shortDate(credit.day)} · {euro(credit.cents)} erstattet
            </p>
          ))}
          {r.lines.every((l) => l.cents !== undefined) && (
            <form
              className="my-3 flex flex-wrap items-end gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const cents = Math.round(Number(new FormData(form).get("credit")) * 100);
                if (await change({ type: "refund", id: r.id, cents })) form.reset();
              }}
            >
              <label>
                Erstattung in Euro
                <Input name="credit" type="number" step="0.01" min="0.01" required />
              </label>
              <Button variant="outline">Gutschrift erfassen</Button>
            </form>
          )}
          <Button
            disabled={!!r.credits?.length}
            variant="outline"
            onClick={() => void change({ type: "undoBuy", id: r.id })}
          >
            Einkauf zurücknehmen
          </Button>
        </details>
      ))}
    </>
  );
}
