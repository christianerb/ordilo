import { credit } from "./costs";
import { changeSchool, classes } from "./school";
import { z } from "zod";
import {
  ingredient,
  lot,
  offer,
  receipt,
  slot,
  recipe,
  foodRules,
  weekly,
  settingsFor,
  euro,
  feedback,
  schoolDay,
  schoolBreak,
  transport,
  occasion,
  label,
  portions,
  type Planner,
  WeekError,
  weekDays,
  shift,
} from "./model";
import { fill, mealAt, cook, place, removeMeal } from "./plan";
import { matchCheckmarks, receive, reversePurchase, shopping } from "./shopping";
import { findRecipe } from "./catalog";
import { claim } from "./household";
import { keyFor, quantity } from "./food";
import type { Schedule } from "./schedule";

const position = { day: z.iso.date(), slot };
export const suggestedEdit = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("briefing"), enabled: z.boolean() }),
  z.strictObject({ type: z.literal("day"), value: occasion }),
  z.strictObject({ type: z.literal("school"), value: schoolDay }),
  z.strictObject({ type: z.literal("fill") }),
  z.strictObject({
    type: z.literal("claim"),
    keys: z.array(z.string().max(110)).min(1).max(50),
    release: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("add"),
    items: z.array(ingredient).min(1).max(50),
    reason: label.optional(),
  }),
  z.strictObject({ type: z.literal("buy"), items: z.array(ingredient).min(1).max(60) }),
]);
export const command = z.discriminatedUnion("type", [
  ...suggestedEdit.options,
  z.strictObject({ type: z.literal("replace"), id: label, item: ingredient }),
  z.strictObject({ type: z.literal("remove"), id: label }),
  z.strictObject({
    type: z.literal("stock"),
    items: z
      .array(lot.omit({ id: true, bought: true }))
      .min(1)
      .max(80),
  }),
  z.strictObject({
    type: z.literal("adjust"),
    id: label,
    amount: z.number().min(0).max(100000),
    expires: z.iso.date().optional(),
  }),
  z.strictObject({
    type: z.literal("receipt"),
    value: receipt.omit({ id: true, reserved: true, refunds: true }),
    replace: z.array(label).max(100).optional(),
  }),
  z.strictObject({ type: z.literal("refund"), id: label, cents: z.int().min(1).max(10000000) }),
  z.strictObject({ type: z.literal("undoBuy"), id: label }),
  z.strictObject({ type: z.literal("offer"), value: offer.omit({ id: true }) }),
  z.strictObject({ type: z.literal("deleteOffer"), id: label }),
  z.strictObject({ type: z.literal("planWeek"), rules: weekly, days: z.array(occasion).max(7) }),
  z.strictObject({ type: z.literal("schoolLunch") }),
  z.strictObject({ type: z.literal("settings"), value: foodRules }),
  z.strictObject({ type: z.literal("forgetSchool"), member: z.uuid(), day: z.iso.date() }),
  z.strictObject({ type: z.literal("holiday"), value: schoolBreak, remove: z.boolean() }),
  z.strictObject({ type: z.literal("ride"), value: transport }),
  z.strictObject({
    type: z.literal("put"),
    ...position,
    id: label,
    people: portions,
    extra: z.number().int().min(0).max(40),
  }),
  z.strictObject({ type: z.enum(["swap", "lock", "cook", "clear"]), ...position }),
  z.strictObject({ type: z.literal("recipe"), value: recipe.omit({ id: true }) }),
  z.strictObject({ type: z.literal("checked"), id: label, diet: foodRules.shape.diet }),
  z.strictObject({ type: z.literal("review"), value: feedback }),
]);
export type Command = z.infer<typeof command>;
export type Context = Schedule & { start: string; today: string; actor: string; id: string };
function applyEdit(p: Planner, c: Command, ctx: Context): string {
  const { today, start, events, id, actor } = ctx;
  const days = weekDays(start);
  if (
    ("day" in c && !days.includes(c.day)) ||
    ((c.type === "day" || c.type === "ride") && !days.includes(c.value.day))
  )
    throw new WeekError("Bitte wähle einen Tag in dieser Woche.");
  switch (c.type) {
    case "briefing":
      p.briefings = p.briefings.filter((x) => x !== actor);
      if (c.enabled) p.briefings.push(actor);
      return c.enabled
        ? "Dein Tagesbriefing enthält jetzt auch den Essensplan."
        : "Ich lasse den Essensplan in deinem Briefing wieder weg.";
    case "claim": {
      const list = shopping(p, today, days[6]).list;
      for (const key of c.keys) {
        const owner = claim(p, today, key);
        const item = list.find((row) => row.key === key);
        if (!item) throw new WeekError("Das steht nicht mehr auf der Einkaufsliste.");
        if (owner && owner.actor !== actor) throw new WeekError("Das bringt schon jemand mit.");
        if (c.release && !owner) throw new WeekError("Darum kümmert sich bisher niemand.");
      }
      p.claims = p.claims.filter((r) => !c.keys.includes(r.key) && r.through >= today);
      if (!c.release)
        p.claims.push(...Array.from(new Set(c.keys), (key) => ({ actor, key, through: days[6] })));
      const selected = list.filter((row) => c.keys.includes(row.key));
      const items =
        selected.length > 3
          ? "die " + selected.length + " Sachen"
          : new Intl.ListFormat("de-DE").format(selected.map(quantity));
      return c.release
        ? "Dann kann jemand anderes " + items + " mitbringen."
        : "Dann bringst du " + items + " mit.";
    }
    case "add":
      p.manual.push(
        ...c.items.map((item, k) => ({ ...item, id: id + "-" + k, by: actor, reason: c.reason })),
      );
      return "Auf eurer gemeinsamen Liste.";
    case "replace": {
      const row = p.manual.find((i) => i.id === c.id);
      if (!row) throw new WeekError("Dieser Zusatz ist nicht mehr auf der Liste.");
      for (const item of [row, c.item]) {
        const owner = claim(p, today, keyFor(item));
        if (owner && owner.actor !== actor)
          throw new WeekError("Eine andere Person hat den Einkauf übernommen. Bitte stimmt euch vorher ab.");
      }
      const before = quantity(row);
      Object.assign(row, c.item, { by: actor });
      return quantity(row) + " ersetzt " + before + ".";
    }
    case "remove": {
      const row = p.manual.find((i) => i.id === c.id);
      if (!row) throw new WeekError("Dieser Zusatz ist nicht mehr auf der Liste.");
      const owner = claim(p, today, keyFor(row));
      if (owner && owner.actor !== actor)
        throw new WeekError("Eine andere Person hat den Einkauf übernommen. Bitte stimmt euch vorher ab.");
      p.manual = p.manual.filter((i) => i.id !== c.id);
      return "Von der Liste gestrichen.";
    }
    case "buy": {
      const cart = shopping(p, today, days[6]);
      const keys = new Set<string>();
      for (const i of c.items) {
        const key = keyFor(i);
        if (keys.has(key) || cart.list.find((r) => r.key === key)?.amount !== i.amount)
          throw new WeekError("Eure Liste hat sich geändert. Bitte prüfe die offenen Mengen.");
        keys.add(key);
      }
      receive(p, { id, day: today, store: "Abgehakt", lines: c.items }, today);
      return "Einkauf abgehakt.";
    }
    case "stock":
      p.pantry.push(...c.items.map((item, k) => ({ ...item, id: id + "-" + k })));
      return c.items.length === 1
        ? "Ich habe " + quantity(c.items[0]) + " zum Vorrat gezählt."
        : "Die Sachen stehen jetzt im Vorrat.";
    case "adjust": {
      const l = p.pantry.find((i) => i.id === c.id);
      if (!l) throw new WeekError("Dieser Vorrat ist nicht mehr da.");
      l.amount = c.amount;
      l.expires = c.expires;
      p.pantry = p.pantry.filter((i) => i.amount > 0);
      return "Bestand korrigiert.";
    }
    case "receipt": {
      const ids = new Set(c.replace);
      const matched = matchCheckmarks(
        p.receipts.filter((r) => ids.has(r.id)),
        c.value,
      );
      if (matched.length !== (c.replace?.length ?? 0))
        throw new WeekError("Diese Käufe passen nicht zu dem Bon.");
      for (const rid of matched) reversePurchase(p, rid);
      receive(p, { ...c.value, id }, today);
      return "Einkauf und Vorrat aktualisiert.";
    }
    case "refund":
      return credit(p, c.id, c.cents, today, id);
    case "undoBuy":
      reversePurchase(p, c.id);
      return "Einkauf zurückgenommen.";
    case "offer":
      p.offers.push({ ...c.value, id });
      return "Angebot ist im Preisvergleich.";
    case "deleteOffer":
      p.offers = p.offers.filter((o) => o.id !== c.id);
      return "Angebot entfernt.";
    case "planWeek": {
      if (c.rules.start !== days[0] || days[6] < today)
        throw new WeekError("Bitte wähle eine aktuelle Woche.");
      p.weeks = [...p.weeks.filter((w) => w.start !== days[0]), c.rules];
      const rules = settingsFor(p, start);
      // Recompute only inherited values. Explicit daily overrides survive
      // changes to weekly portions, including days omitted in the follow-up.
      const inherited = p.days.filter(
        (d) =>
          d.day >= today &&
          days.includes(d.day) &&
          (d.peopleFromWeek || d.timeFromWeek) &&
          !c.days.some((update) => update.day === d.day),
      );
      for (const entry of [...c.days, ...inherited]) {
        const d = { ...entry };
        if (d.peopleFromWeek) d.people = rules.people;
        if (d.timeFromWeek)
          d.minutes = d.timeFromWeek === "quick" ? Math.min(15, rules.minutes) : rules.minutes;
        if (!days.includes(d.day) || d.day < today)
          throw new WeekError("Dieser Tag gehört nicht zur offenen Woche.");
        if (!d.people && p.meals.some((m) => m.day === d.day && (m.cooked || m.fixed)))
          throw new WeekError("An einem Auswärtstag steht ein festes Essen. Bitte löse erst die Fixierung.");
        applyEdit(p, { type: "day", value: d }, ctx);
      }
      const result = applyEdit(p, { type: "fill" }, ctx);
      return [
        "Nur diese Woche · " + rules.people + " Personen",
        rules.diet,
        rules.budget ? "Ziel " + euro(rules.budget) : null,
        rules.exclude.length ? "Ohne " + rules.exclude.join(", ") : null,
        ...c.days.map((d) => d.note),
        result,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    case "schoolLunch": {
      if (days[6] < today || !p.lessons.some((l) => ctx.members.some((m) => m.id === l.member)))
        throw new WeekError(
          "Dafür brauche ich einen Stundenplan. Schreib zum Beispiel „Stundenplan Mia Montag 8:00–13:15, Sport“.",
        );
      p.schoolWeeks = [...new Set([...p.schoolWeeks.filter((d) => shift(d, 6) >= today), days[0]])];
      const gaps = fill(p, start, today, events, undefined, ctx.members);
      return gaps.length
        ? "Keine passende Brotdose für " + gaps.join(", ")
        : "Pausenbrot für eure Schultage geplant. Fixierte Brotdosen bleiben stehen.";
    }
    case "fill": {
      if (days[6] < today) throw new WeekError("Diese Woche ist schon vorbei.");
      const open = fill(p, start, today, events);
      return open.length ? "Kein passendes Rezept für " + open.join(", ") + "." : "Euer Essensplan steht.";
    }
    case "day": {
      const v = c.value;
      p.days = [...p.days.filter((d) => d.day !== v.day), v];
      for (const m of p.meals.filter((m) => m.day === v.day && !m.cooked)) {
        if (!v.people || (v.lunch && m.slot === "Mittag")) {
          removeMeal(p, v.day, m.slot);
          continue;
        }
        if (m.leftFrom) {
          const source = mealAt(p, m.leftFrom, m.slot);
          if (!source || (source.cooked && source.extra < v.people))
            throw new WeekError("Für so viele Personen reichen die geplanten Reste nicht.");
          if (!source.cooked) source.extra = v.people;
        }
        if (!m.forSchool) m.people = v.people;
      }
      return v.people
        ? "Portionen für " + v.people + " Personen angepasst."
        : "Für diesen Tag ist kein Essen eingeplant.";
    }
    case "settings":
      p.settings = { ...c.value, briefing: false };
      return "Eure Essensregeln sind gespeichert.";
    case "school":
    case "holiday":
    case "forgetSchool": {
      const result = changeSchool(p, ctx.members, today, c);
      const notes: string[] = [];
      for (const start of p.schoolWeeks) {
        if (shift(start, 6) < today) continue;
        const gaps = fill(p, start, today, events, undefined, ctx.members);
        notes.push(...gaps);
      }
      return result + (notes.length ? " Brotdose offen für " + notes.join(", ") : "");
    }
    case "ride": {
      const v = c.value;
      if (
        ![...events, ...classes(p, v.day, ctx.members).schedule].some(
          (e) => e.id === v.event && e.day === v.day,
        ) ||
        [v.bring, v.collect].some((mid) => mid && !ctx.members.some((m) => m.id === mid))
      )
        throw new WeekError("Termin oder Person nicht gefunden.");
      p.rides = [...p.rides.filter((r) => r.event !== v.event || r.day !== v.day), v];
      return "Fahrt und Packliste gespeichert.";
    }
    case "put":
      if (
        c.extra &&
        (p.days.find((d) => d.day === shift(c.day, 1))?.people === 0 || !days.includes(shift(c.day, 1)))
      )
        throw new WeekError("Der Folgetag ist nicht verfügbar.");
      place(p, c.day, c.slot, c.id, c.people, true, c.extra);
      return "Essen fest eingeplant.";
    case "swap":
      fill(p, start, today, events, c);
      return "Essen getauscht.";
    case "clear":
      removeMeal(p, c.day, c.slot);
      return "Essen aus dem Plan genommen.";
    case "cook":
      cook(p, c.day, c.slot, today);
      return "Als gekocht markiert und vom Vorrat abgezogen.";
    case "lock": {
      const m = mealAt(p, c.day, c.slot);
      if (!m) throw new WeekError("Für diesen Platz fehlt ein Essen.");
      const master = m.leftFrom ? mealAt(p, m.leftFrom, m.slot) : m;
      if (!master) throw new WeekError("Der Vortag fehlt.");
      master.fixed = !master.fixed;
      const next = p.meals.find((n) => n.leftFrom === master.day && n.slot === master.slot);
      if (next) next.fixed = master.fixed;
      return master.fixed ? "Bleibt beim Neuplanen stehen." : "Wieder frei für Änderungen.";
    }
    case "recipe":
      p.recipes.push({ ...c.value, id });
      return "Rezept im Familienkochbuch gespeichert.";
    case "checked": {
      const recipe = p.recipes.find((r) => r.id === c.id);
      if (!recipe) throw new WeekError("Öffne erst dein eigenes Rezept.");
      recipe.checked = true;
      recipe.suitable = c.diet;
      return "Deine Prüfung ist vermerkt. Bei Allergien auch die Produktetiketten prüfen.";
    }
    case "review":
      if (!findRecipe(p, c.value.recipe)) throw new WeekError("Rezept nicht gefunden.");
      p.reviews = [...p.reviews.filter((f) => f.recipe !== c.value.recipe), c.value];
      return "Beim nächsten Plan berücksichtige ich das.";
  }
}

// Keep the shared feed free of prompts, private follow-ups and profile notes.
export function apply(p: Planner, c: Command, ctx: Context): string {
  const message = applyEdit(p, c, ctx);
  if (c.type === "briefing") return message;
  const names: Record<Exclude<Command["type"], "briefing">, string> = {
    add: "Ergänzt",
    buy: "Gekauft",
    replace: "Extra korrigiert",
    remove: "Extra gestrichen",
    claim: c.type === "claim" && c.release ? "Einkauf freigegeben" : "Einkauf übernommen",
    stock: "Vorrat ergänzt",
    adjust: "Bestand korrigiert",
    receipt: "Bon erfasst",
    refund: "Gutschrift erfasst",
    undoBuy: "Einkauf zurückgenommen",
    offer: "Angebot hinzugefügt",
    deleteOffer: "Angebot entfernt",
    planWeek: "Woche mit Vorgaben geplant",
    fill: "Woche geplant",
    day: "Portionen geändert",
    settings: "Essensregeln geändert",
    schoolLunch: "Pausenbrot geplant",
    school: "Stundenplan angepasst",
    forgetSchool: "Unterricht entfernt",
    holiday: "Schulferien geändert",
    ride: "Fahrt geändert",
    put: "Essen eingeplant",
    swap: "Essen getauscht",
    lock: "Fixierung geändert",
    cook: "Gekocht",
    clear: "Essen entfernt",
    recipe: "Rezept ergänzt",
    review: "Rezept bewertet",
    checked: "Zutaten geprüft",
  };
  const detail =
    c.type === "buy" || c.type === "add"
      ? c.items.map(quantity).join(", ")
      : c.type === "claim"
        ? shopping(p, ctx.today, weekDays(ctx.start)[6])
            .list.filter((row) => c.keys.includes(row.key))
            .map((i) => i.name)
            .join(", ")
        : "day" in c
          ? c.day
          : c.type === "day" || c.type === "ride"
            ? c.value.day
            : "";
  p.changes.push({
    actor: ctx.actor,
    day: ctx.today,
    description: [names[c.type], detail].filter(Boolean).join(" · ").slice(0, 220),
  });
  p.changes = p.changes.slice(-50);
  if (p.claims.length) {
    const carts = new Map<string, Set<string>>();
    p.claims = p.claims.filter((r) => {
      if (r.through < ctx.today) return false;
      if (!carts.has(r.through))
        carts.set(r.through, new Set(shopping(p, ctx.today, r.through).list.map((i) => i.key)));
      return carts.get(r.through)!.has(r.key);
    });
  }
  return message;
}
