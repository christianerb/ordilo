"use client";
import { useState } from "react";
import Link from "next/link";
import { CalendarDays, ChefHat, Lock, LockOpen, RefreshCw, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { euro, shortDate, slot, type Slot, norm } from "@/lib/week/model";
import { weekday } from "@/lib/week/talk";
import { quantity } from "@/lib/week/food";
import { scaled } from "@/lib/week/shopping";
import type { Panel } from "./week-client";

const selectStyle = "block min-h-10 w-full rounded-lg border bg-background px-2";
const section = "space-y-3 rounded-2xl border bg-card p-4";
const field = (f: FormData, name: string) => String(f.get(name) ?? "").trim();
const parts = (f: FormData, name: string) =>
  field(f, name)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
type Day = Panel["week"]["days"][number];

function Ride({ week, change, event: e }: Panel & { event: Day["schedule"][number] }) {
  const names = week.members.filter((m) => e.attendees.includes(m.id)).map((m) => m.name);
  const owner = week.members.find((m) => m.id === e.owner);
  const r = e.ride;
  return (
    <details className="border-t py-2" key={JSON.stringify(r)}>
      <summary className="cursor-pointer text-sm">
        <strong>
          {e.start ?? "Ganztags"} {e.title}
        </strong>
        {names.length > 0 && " · " + names.join(", ")}
        {e.depart && " · Los um " + e.depart}
      </summary>
      <div className="my-2 text-sm text-muted-foreground">
        {[e.location, owner?.name && "Zuständig · " + owner.name].filter(Boolean).join(" · ")}
        {e.document && (
          <Link className="ml-1 underline" href={"/dokumente?doc=" + e.document}>
            Dokument
          </Link>
        )}
      </div>
      <form
        className="grid gap-3 text-sm sm:grid-cols-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          const f = new FormData(ev.currentTarget);
          void change({
            type: "ride",
            value: {
              event: e.id,
              day: e.day,
              travel: +field(f, "travel"),
              bring: field(f, "bring") || null,
              collect: field(f, "collect") || null,
              pack: parts(f, "pack"),
            },
          });
        }}
      >
        {(["bring", "collect"] as const).map((key) => (
          <label key={key}>
            {key === "bring" ? "Bringt" : "Holt ab"}
            <select name={key} className={selectStyle} defaultValue={r?.[key] ?? ""}>
              <option value="">Offen</option>
              {week.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Fahrzeit in Minuten
          <Input type="number" min={0} max={720} name="travel" defaultValue={r?.travel ?? 0} />
        </label>
        <label>
          Packliste
          <Input
            placeholder="Schuhe, Wasser"
            name="pack"
            defaultValue={(r?.pack ?? e.schoolPack ?? []).join(", ")}
          />
        </label>
        <Button variant="outline">Fahrt speichern</Button>
      </form>
    </details>
  );
}
function MealEditor({ week, change, d, s }: Panel & { d: Day; s: Slot }) {
  const m = d.meals.find((x) => x.slot === s);
  const day = d.day;
  const [show, edit] = useState(false);
  const blocked = !!m?.blocked;
  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{s}</p>
          <p className="font-semibold">
            {m?.title ?? "Noch offen"}
            {m?.cooked && " ✓"}
          </p>
        </div>
        {!m?.cooked && (
          <Button variant="outline" size="sm" onClick={() => edit(!show)}>
            {show ? "Schließen" : m ? "Ändern" : "Auswählen"}
          </Button>
        )}
      </div>
      {m && (
        <p className="text-sm text-muted-foreground">
          {m.people} Portionen · {m.leftFrom ? "Reste vom " + shortDate(m.leftFrom) : m.minutes + " Min."}
          {!!m.extra && " · " + m.extra + " für morgen"}
          {m.minutes > d.limit && s === "Abend" && !m.leftFrom && " · Zeit wird knapp"}
        </p>
      )}
      {blocked && (
        <p role="alert" className="text-sm text-destructive">
          Bitte tauschen · {m?.blocked}
        </p>
      )}
      {m && !m.cooked && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => void change({ type: "swap", day, slot: s })}>
            <RefreshCw />
            Tauschen
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void change({ type: "lock", day, slot: s })}>
            {m.fixed ? <Lock /> : <LockOpen />}
            {m.fixed ? "Lösen" : "Festhalten"}
          </Button>
          {day <= week.today && !blocked && (
            <Button size="sm" onClick={() => void change({ type: "cook", day, slot: s })}>
              Gekocht
            </Button>
          )}
        </div>
      )}
      {show && (
        <form
          className="space-y-3 rounded-xl bg-muted p-3 text-sm"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const f = new FormData(ev.currentTarget);
            if (
              await change({
                type: "put",
                day,
                slot: s,
                id: field(f, "recipe"),
                people: +field(f, "people"),
                extra: +field(f, "extra"),
              })
            )
              edit(false);
          }}
        >
          <label>
            Gericht
            <select
              className={selectStyle}
              required
              name="recipe"
              defaultValue={blocked ? "" : (m?.recipe ?? "")}
            >
              <option value="">Rezept wählen</option>
              {week.recipes
                .filter((r) => !r.blocked)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} · {r.minutes} Min.
                  </option>
                ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label>
              Portionen
              <Input
                name="people"
                required
                type="number"
                min={1}
                max={40}
                defaultValue={m?.people ?? d.people}
              />
            </label>
            <label>
              Extra für morgen
              <Input name="extra" required type="number" min={0} max={40} defaultValue={m?.extra ?? 0} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button>Einplanen</Button>
            {m && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void change({ type: "clear", day, slot: s })}
              >
                Aus Plan nehmen
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
export function Agenda({ week, change }: Panel) {
  const [day, select] = useState(week.days.some((d) => d.day === week.today) ? week.today : week.start);
  const d = week.days.find((d) => d.day === day)!;
  const special = d.special;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Eure Familienwoche</h3>
        {week.through >= week.today && (
          <Button onClick={() => void change({ type: "fill" })}>
            <ChefHat />
            {week.days.some((d) => d.meals.length) ? "Freie Gerichte neu planen" : "Woche planen"}
          </Button>
        )}
      </div>
      {week.weekRules && (
        <p className="rounded-xl bg-muted p-3 text-sm">
          Nur diese Woche ·{" "}
          {[
            week.weekRules.people + " Personen",
            week.weekRules.diet,
            week.weekRules.minutes + " Min.",
            week.weekRules.budget ? "Ziel " + euro(week.weekRules.budget) : null,
            week.weekRules.exclude.length ? "Ohne " + week.weekRules.exclude.join(", ") : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <div className="grid grid-cols-7 gap-1">
        {week.days.map((x) => (
          <button
            key={x.day}
            aria-pressed={x === d}
            onClick={() => select(x.day)}
            className={
              "min-w-0 rounded-xl border px-1 py-3 text-center " +
              (x === d ? "bg-primary text-primary-foreground" : "bg-card")
            }
          >
            <span className="block text-xs">{weekday(x.day).slice(0, 2)}</span>
            <strong className="block text-lg">{x.day.slice(8)}</strong>
            <span className="hidden break-words text-xs md:mt-2 md:line-clamp-3">
              {x.meals.find((m) => m.slot === "Abend")?.title ?? (x.people ? "Offen" : "Auswärts")}
            </span>
            <span className="mt-2 flex justify-center gap-1" aria-label={x.schedule.length + " Termine"}>
              {x.conflicts.length > 0
                ? "!"
                : x.schedule
                    .slice(0, 3)
                    .map((e) => <span key={e.id} className="size-1.5 rounded-full bg-current" />)}
            </span>
          </button>
        ))}
      </div>
      <article key={d.day} className={section}>
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <CalendarDays size={19} />
          {weekday(d.day)}, {shortDate(d.day)}
        </h3>
        <p className="text-sm text-muted-foreground">
          {d.people ? d.people + " Personen · " + d.limit + " Min. zum Kochen" : "Auswärts"}
          {d.busy && " · voller Abend"}
        </p>
        {d.conflicts.map((msg, i) => (
          <p key={i} className="rounded-xl bg-accent p-3 text-sm">
            Zeit überschneidet sich · {msg}
          </p>
        ))}
        <details key={JSON.stringify(special)}>
          <summary className="cursor-pointer text-sm font-medium">Gäste, Zeit und Schulessen</summary>
          <form
            className="mt-3 grid grid-cols-2 gap-3 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void change({
                type: "day",
                value: {
                  day: d.day,
                  people: +field(f, "people"),
                  minutes: +field(f, "minutes"),
                  lunch: field(f, "lunch") || undefined,
                  note: field(f, "note") || undefined,
                },
              });
            }}
          >
            <label>
              Personen · 0 für auswärts
              <Input name="people" type="number" min={0} max={40} required defaultValue={d.people} />
            </label>
            <label>
              Minuten
              <Input name="minutes" type="number" min={5} max={240} required defaultValue={d.limit} />
            </label>
            <label>
              Schulessen
              <Input name="lunch" defaultValue={special?.lunch} />
            </label>
            <label>
              Wunsch oder Motto
              <Input name="note" defaultValue={special?.note} />
            </label>
            <Button className="col-span-2">Tag anpassen</Button>
          </form>
        </details>
        {d.away?.map((a) => (
          <p key={a}>{a}</p>
        ))}
        {d.schedule.map((e) => (
          <Ride key={e.id} week={week} change={change} event={e} />
        ))}
        <p className="text-xs text-muted-foreground">
          Frei ab einer Stunde · {d.free.join(", ") || "kein Zeitfenster"}
        </p>
        {special?.lunch && <p>Schulessen · {special.lunch}</p>}
        {d.people > 0 &&
          slot.options
            .filter(
              (s) =>
                (week.settings.slots.includes(s) || d.meals.some((m) => m.slot === s)) &&
                !(s === "Mittag" && special?.lunch),
            )
            .map((s) => <MealEditor key={s} d={d} s={s} week={week} change={change} />)}
      </article>
      <details className={section}>
        <summary className="cursor-pointer font-semibold">Zuletzt geändert</summary>
        {week.changes.map((item, k) => (
          <p key={k} className="text-sm">
            {shortDate(item.day)} · {item.by} · {item.description}
          </p>
        ))}
        {!week.changes.length && <p>Noch keine gemeinsamen Änderungen.</p>}
      </details>
    </>
  );
}
export function Settings({ week, change }: Panel) {
  const r = week.settings;
  return (
    <details className={section} key={JSON.stringify(r)}>
      <summary className="cursor-pointer font-semibold">Vorlieben & Regeln</summary>
      <form
        className="grid gap-3 text-sm sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const diet = field(f, "diet");
          void change({
            type: "settings",
            value: {
              people: +field(f, "people"),
              minutes: +field(f, "minutes"),
              budget: Math.round(+field(f, "budget") * 100),
              diet: diet === "vegan" || diet === "vegetarisch" ? diet : "gemischt",
              exclude: parts(f, "exclude"),
              dislikes: parts(f, "dislikes"),
              slots: slot.options.filter((s) => f.has(s)),
              briefing: false,
            },
          });
        }}
      >
        <label>
          Personen
          <Input name="people" type="number" defaultValue={r.people} required min={1} max={40} />
        </label>
        <label>
          Kochzeit in Minuten
          <Input name="minutes" type="number" min={5} max={180} required defaultValue={r.minutes} />
        </label>
        <label>
          Wochenbudget in € · 0 für offen
          <Input type="number" min={0} step=".01" name="budget" defaultValue={r.budget / 100} />
        </label>
        <label>
          Ernährung
          <select className={selectStyle} name="diet" defaultValue={r.diet}>
            {["gemischt", "vegetarisch", "vegan"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Ausschlüsse
          <Input name="exclude" placeholder="Sesam, Ei" defaultValue={r.exclude.join(", ")} />
        </label>
        <label>
          Nicht so gern
          <Input name="dislikes" defaultValue={r.dislikes.join(", ")} />
        </label>
        <fieldset className="flex flex-wrap gap-3 sm:col-span-2">
          <legend className="mb-1">Mahlzeiten</legend>
          {slot.options.map((s) => (
            <label key={s}>
              <input type="checkbox" name={s} defaultChecked={r.slots.includes(s)} /> {s}
            </label>
          ))}
        </fieldset>
        <label className="sm:col-span-2">
          <input
            name="briefing"
            type="checkbox"
            checked={week.briefing}
            onChange={(e) => void change({ type: "briefing", enabled: e.target.checked })}
          />{" "}
          Essen in meinem aktiven WhatsApp-Morgenbriefing
        </label>
        <p className="sm:col-span-2">Bei Allergien immer selbst Zutaten und Spuren prüfen.</p>
        <Button>Speichern</Button>
      </form>
    </details>
  );
}
export function Cookbook({ week, change }: Panel) {
  const [q, setQ] = useState("");
  const [people, setPeople] = useState(week.settings.people);
  const [few, setFew] = useState(false);
  const matches = week.recipes.filter(
    (r) =>
      (!few || r.ingredients.length <= 5) &&
      norm([r.title, ...r.tags, ...r.ingredients.map((i) => i.name)].join(" ")).includes(norm(q)),
  );
  return (
    <>
      <div className="flex flex-wrap gap-3 text-sm">
        <label className="grow">
          Rezept suchen
          <Input value={q} placeholder="Gericht, Zutat oder Gerät" onChange={(e) => setQ(e.target.value)} />
        </label>
        <label>
          Portionen
          <Input
            className="w-24"
            value={people || ""}
            type="number"
            min={1}
            max={40}
            onChange={(e) => setPeople(Math.max(0, Math.min(40, +e.target.value)))}
          />
        </label>
      </div>
      <label className="block text-sm">
        <input type="checkbox" checked={few} onChange={(e) => setFew(e.target.checked)} /> Bis zu fünf Zutaten
      </label>
      <p className="text-sm text-muted-foreground">
        Eigenes Rezept? Schick Text, Foto oder PDF an WhatsApp und antworte mit „Rezept speichern“.
      </p>
      {!matches.length && <p>Kein passendes Rezept gefunden.</p>}
      {matches.map((r) => (
        <details key={r.id} className={section}>
          <summary className="cursor-pointer">
            <strong>{r.title}</strong> · {r.minutes} Min. {r.rating?.rating === "gern" && "· Favorit"}
            {r.blocked && " · " + r.blocked}
          </summary>
          <div className="grid gap-3 sm:grid-cols-2">
            <ul className="space-y-1 text-sm">
              {scaled(r, people || 1).map((i, n) => (
                <li key={n}>{quantity(i)}</li>
              ))}
            </ul>
            <ol className="list-decimal space-y-2 pl-4 text-sm">
              {r.steps.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ol>
          </div>
          <p className="break-words text-xs text-muted-foreground">
            {r.source} · {r.allergens.join(", ") || "Allergene bitte prüfen"}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                if (!window.speechSynthesis) return;
                window.speechSynthesis.cancel();
                const line = new SpeechSynthesisUtterance(r.steps.join(". "));
                line.lang = "de-DE";
                window.speechSynthesis.speak(line);
              }}
            >
              <Volume2 /> Vorlesen
            </Button>
            <Button variant="ghost" onClick={() => window.speechSynthesis?.cancel()}>
              Stopp
            </Button>
            {(["gern", "neutral", "meiden"] as const).map((v) => (
              <Button
                key={v}
                variant={r.rating?.rating === v ? "default" : "outline"}
                onClick={() =>
                  void change({
                    type: "review",
                    value: { recipe: r.id, rating: v, note: r.rating?.note ?? "" },
                  })
                }
              >
                {v === "gern" ? "Gern wieder" : v === "meiden" ? "Meiden" : "Neutral"}
              </Button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void change({
                type: "review",
                value: {
                  recipe: r.id,
                  rating: r.rating?.rating ?? "neutral",
                  note: field(new FormData(e.currentTarget), "note"),
                },
              });
            }}
          >
            <Input
              name="note"
              aria-label="Rezeptnotiz"
              placeholder="Beim nächsten Mal …"
              maxLength={300}
              defaultValue={r.rating?.note}
            />
            <Button variant="outline">Merken</Button>
          </form>
        </details>
      ))}
    </>
  );
}
