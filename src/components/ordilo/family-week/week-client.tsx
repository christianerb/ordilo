"use client";
import { useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ShoppingBasket,
  ChefHat,
  CalendarDays,
  Carrot,
} from "lucide-react";
import { WeekClient, initial } from "../../../../packages/week-client/src";
import { createClient } from "@/lib/supabase/client";
import { useMountEffect } from "@/lib/hooks/use-mount-effect";
import { shift, shortDate, monday } from "@/lib/week/model";
import type { WeekView } from "@/lib/week/view";
import type { Command } from "@/lib/week/actions";
import { Button } from "@/components/ui/button";
import { Cart, Stock } from "./shopping";
import { Agenda, Cookbook, Settings } from "./agenda";
export type Panel = { week: WeekView; change: (command: Command) => Promise<boolean> };
const tabs = [
  ["Woche", CalendarDays],
  ["Einkauf", ShoppingBasket],
  ["Kochbuch", ChefHat],
  ["Vorrat", Carrot],
] as const;

export function FamilyWeek({
  family,
  actor,
  area,
  date,
}: {
  family: string;
  actor: string;
  area?: string | null;
  date?: string | null;
}) {
  const ref = useRef<WeekClient<WeekView> | null>(null);
  const [state, set] = useState(initial<WeekView>);
  const [tab, select] = useState<string>(tabs.find(([name]) => name.toLowerCase() === area)?.[0] ?? "Woche");
  const { week, busy, notice, error, pending } = state;
  useMountEffect(() => {
    const db = createClient();
    const client = new WeekClient<WeekView>({
      actor,
      family,
      uuid: () => crypto.randomUUID(),
      request: fetch.bind(window),
      load: async (k) => window.localStorage.getItem(k),
      persist: async (k, v) =>
        v === null ? window.localStorage.removeItem(k) : window.localStorage.setItem(k, v),
      render: set,
    });
    ref.current = client;
    void client.start(date && /^20\d{2}-\d{2}-\d{2}$/.test(date) ? date : undefined);
    const refresh = () => {
      if (!document.hidden && navigator.onLine) void client.refresh();
    };
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    const id = setInterval(refresh, 45000);
    const channel = db
      .channel("week-" + family + "-" + actor)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "week_versions", filter: "family_id=eq." + family },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "calendar_events", filter: "family_id=eq." + family },
        refresh,
      )
      .subscribe();
    return () => {
      ref.current = null;
      client.dispose();
      clearInterval(id);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
      void db.removeChannel(channel);
    };
  });
  const change = (cmd: Command) => ref.current?.change(cmd) ?? Promise.resolve(false);
  const move = (days: number) => {
    if (week) void ref.current?.refresh(days ? shift(week.start, days) : monday(week.today));
  };
  return (
    <section aria-label="Familienwoche" className="space-y-4 pb-8">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-label="Vorige Woche"
            disabled={!week || busy || !!pending.length}
            onClick={() => move(-7)}
          >
            <ChevronLeft />
          </Button>
          <h2 className="font-semibold text-[var(--petrol)] tabular-nums">
            {week ? shortDate(week.start) + " – " + shortDate(week.through) : "Familienwoche"}
          </h2>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Nächste Woche"
            disabled={!week || busy || !!pending.length}
            onClick={() => move(7)}
          >
            <ChevronRight />
          </Button>
        </div>
        <div className="flex gap-1">
          {week && week.start !== monday(week.today) && (
            <Button size="sm" variant="outline" onClick={() => move(0)} disabled={busy || !!pending.length}>
              Heute
            </Button>
          )}
          <Button
            variant="ghost"
            aria-label="Aktualisieren"
            size="icon"
            disabled={busy}
            onClick={() => void ref.current?.refresh()}
          >
            <RefreshCw className={busy ? "animate-spin" : ""} />
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-muted p-3 text-sm">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm font-medium text-primary">
          {notice}
        </p>
      )}
      {!week && !error && <p role="status">Ich lade eure Woche …</p>}
      {week && (
        <>
          <nav aria-label="Woche und Einkauf" className="grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1">
            {tabs.map(([name, Icon]) => (
              <button
                key={name}
                onClick={() => select(name)}
                aria-pressed={tab === name}
                className={
                  "flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium sm:flex-row sm:gap-2 sm:text-sm " +
                  (tab === name ? "bg-card text-primary shadow-sm" : "text-muted-foreground")
                }
              >
                <Icon size={17} />
                {name}
                {name === "Einkauf" && week.cart.list.length > 0 && (
                  <span className="hidden tabular-nums sm:inline">{week.cart.list.length}</span>
                )}
              </button>
            ))}
          </nav>
          <fieldset disabled={busy} key={week.start} className="min-w-0 space-y-4 disabled:opacity-70">
            {tab === "Woche" && (
              <>
                <Agenda week={week} change={change} />
                <Settings week={week} change={change} />
              </>
            )}
            {tab === "Einkauf" && (
              <Cart
                week={week}
                change={change}
                pending={pending}
                check={(ticket) => void ref.current?.check(ticket, navigator.onLine)}
              />
            )}
            {tab === "Vorrat" && <Stock week={week} change={change} />}
            {tab === "Kochbuch" && <Cookbook week={week} change={change} />}
          </fieldset>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Auch per WhatsApp unter „Familienwoche“. Änderungen sind für die Erwachsenen eurer Familie
            sichtbar.
          </p>
        </>
      )}
    </section>
  );
}
