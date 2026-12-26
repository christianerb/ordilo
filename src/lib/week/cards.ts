import { reminders } from "./tips";
import { spending } from "./costs";
import { settingsFor } from "./model";
import { type Planner, type Slot, weekDays, shortDate, euro, shift, WeekError, slot } from "./model";
import { type Choice, type Page, when, weekday } from "./talk";
import { claim, who } from "./household";
import { mealAt, logistics } from "./plan";
import { findRecipe, cookbook, exclusion } from "./catalog";
import { quantity } from "./food";
import { shopping, scaled } from "./shopping";
import type { Context } from "./actions";

export type Card = { day: string; slot: Slot; view: Page; offset: number; recipe?: string };
export type Display = { text: string; choices: Choice[] };
const list: Choice = ["Einkaufsliste", "shopping"],
  week: Choice = ["Wochenessen", "meals"],
  home: Choice = ["Familienwoche", "home"];
const menu: Choice = ["Kochbuch", "cookbook"];
export function mealLine(p: Planner, day: string, s: Slot) {
  const m = mealAt(p, day, s);
  if (!m) return "";
  const r = findRecipe(p, m.recipe);
  if (!r) return "Rezept fehlt";
  const block = exclusion(r, p, day);
  if (block && !m.cooked) return "Bitte tauschen · " + block;
  return (
    r.title +
    (m.cooked ? " ✓" : m.leftFrom ? " · Reste vom " + shortDate(m.leftFrom) : " · " + r.minutes + " Min.") +
    " · " +
    m.people +
    " Pers." +
    (m.extra ? " + " + m.extra + " für morgen" : "") +
    (m.fixed ? " 📌" : "")
  );
}
export function eventLines(p: Planner, c: Context, day: string) {
  const d = logistics(p, c.events, c.members, day);
  const name = (id?: string | null) => c.members.find((m) => m.id === id)?.name;
  return [
    ...d.away,
    ...d.schedule.flatMap((e) => {
      const line = (e.start ?? "Ganztags") + " " + e.title + (e.location ? " · " + e.location : "");
      const r = e.ride;
      const pack = r?.pack ?? e.schoolPack ?? [];
      const details = [
        e.attendees.map(name).filter(Boolean).join(", "),
        name(e.owner) && "zuständig " + name(e.owner),
        e.depart && "los um " + e.depart,
        name(r?.bring) && "bringt " + name(r?.bring),
        name(r?.collect) && "holt " + name(r?.collect),
        pack.length && "mitnehmen " + pack.join(", "),
      ]
        .filter(Boolean)
        .join(" · ");
      return [line + (details ? "\n↳ " + details : "")];
    }),
    ...d.conflicts.map((t) => "⚠ Überschneidung · " + t),
  ];
}

export function display(p: Planner, c: Context, card: Card, calendar: boolean): Display {
  const { day, slot: s, offset, view } = card;
  const days = weekDays(day);
  const show = (text: string, ...choices: Choice[]): Display => ({ text, choices });
  const cart = () => shopping(p, c.today, days[6]);
  const morning = () =>
    slot.options
      .map((t) => [t, mealLine(p, day, t)])
      .filter((row) => row[1])
      .map((row) => row.join(" · "));
  const next: Choice = ["Weiter", "next"],
    back: Choice = ["Zurück", "previous"];
  const pages = (rows: string[], size: number, heading: string, empty: string, ...choices: Choice[]) => {
    const lines = rows.slice(offset, offset + size);
    const limit = Math.max(300, 820 - heading.length);
    while (lines.length > 1 && lines.join("\n").length > limit) lines.pop();
    const actions: Choice[] = [];
    if (lines.length && offset + lines.length < rows.length)
      actions.push(["Weitere", "offset " + (offset + lines.length)]);
    if (offset) actions.push(["Zurück", "offset " + Math.max(0, offset - size)]);
    return show(heading + "\n" + (lines.join("\n") || empty), ...actions, ...choices);
  };
  switch (view) {
    case "check":
      return pages(
        reminders(p, c, day, calendar),
        5,
        "*Familiencheck · " + when(day) + "*" + (calendar ? "" : "\nKalender nicht freigegeben."),
        "Keine Hinweise aus euren gespeicherten Angaben.",
        list,
        calendar ? ["Fahrdienst", "calendar"] : week,
        ["Was koche ich?", "suggest"],
      );
    case "needs": {
      const rows = shopping(p, c.today, day).list;
      return pages(
        rows.map(
          (r) =>
            quantity(r) +
            (claim(p, c.today, r.key)
              ? " · " + who(c.members, c.actor, claim(p, c.today, r.key)!.actor)
              : ""),
        ),
        7,
        "*Noch offen bis " + when(day) + "*\nInklusive eurer Extras.",
        "Alles da, soweit eingetragen.",
        list,
        ["Was koche ich?", "suggest"],
        week,
      );
    }
    case "home": {
      const lines = calendar ? eventLines(p, c, day) : [];
      return show(
        "*Familienwoche · " +
          when(day) +
          "*\n" +
          [...lines, ...morning()].join("\n") +
          (lines.length || morning().length ? "\n" : "") +
          "\n" +
          cart().list.length +
          " Positionen offen.\n„Plane unser Essen für nächste Woche“ oder „Dienstag sind wir sechs“. Für Fahrten schreib „Fahrdienst Dienstag Training, Anna bringt, Max holt, 15 Min, mit Sportsachen“.",
        week,
        list,
        calendar ? ["Fahrten & Zeiten", "calendar"] : menu,
      );
    }
    case "day": {
      const entries = morning();
      const special = p.days.find((d) => d.day === day);
      return show(
        "*" +
          weekday(day) +
          " · " +
          shortDate(day) +
          "*\n" +
          (special?.lunch ? "Schulessen · " + special.lunch + "\n" : "") +
          (entries.join("\n") ||
            (special?.people === 0 ? "Ihr esst auswärts." : "Noch kein Essen geplant.")) +
          (special?.note ? "\n" + special.note : "") +
          "\n\n„Lieber Pasta“ oder „Für sechs“. ",
        ...(mealAt(p, day, s)
          ? ([
              ["Rezept", "recipe"],
              ["Tauschen", "swap"],
            ] as Choice[])
          : ([["Essen planen", "fill"], menu] as Choice[])),
        list,
      );
    }
    case "meals": {
      const rows = days.map((d) => {
        const mains = slot.options.map((t) => mealLine(p, d, t)).filter(Boolean);
        const special = p.days.find((a) => a.day === d);
        return (
          "*" + when(d) + "*  " + (mains.join("\n     ") || (special?.people === 0 ? "auswärts" : "offen"))
        );
      });
      const planned = p.meals.some((m) => days.includes(m.day));
      return pages(
        rows,
        rows.join("\n").length > 760 ? 2 : 7,
        "*Euer Essen bis " +
          shortDate(days[6]) +
          "*\n„Dienstag“ öffnet den Tag. „Tausch Mittwoch“ passt auch den Einkauf an.\n",
        "",
        planned ? ["Neu planen", "fill"] : ["Woche planen", "fill"],
        list,
        ["Essensregeln", "rules"],
      );
    }
    case "shopping": {
      const { list: items, unknown, estimate, restock } = cart();
      const header =
        "*Einkauf bis " +
        shortDate(days[6]) +
        " · " +
        items.length +
        " offen*\n" +
        (estimate
          ? "Ca. " + euro(estimate) + (unknown ? " plus " + unknown + " ohne Preis" : "") + "\n"
          : "") +
        (restock.length
          ? "Bald wieder nötig? " +
            restock
              .slice(0, 3)
              .map((i) => i.name)
              .join(", ") +
            "\n"
          : "") +
        "„Milch hab ich schon“ oder „Warum Tomaten?“\n";
      const rows = items.map(
        (i, k) =>
          (k === offset || items[k - 1]?.group !== i.group ? "\n*" + i.group + "*\n" : "") +
          (k + 1) +
          ". " +
          quantity(i) +
          (claim(p, c.today, i.key) ? " · " + who(c.members, c.actor, claim(p, c.today, i.key)!.actor) : "") +
          (i.estimate !== null ? " · ~" + euro(i.estimate) : "") +
          (i.best ? " · " + i.best.store + " " + euro(i.best.cost) : ""),
      );
      const first = items[offset];
      return pages(
        rows,
        5,
        header,
        "Alles besorgt. Mit „Brot und Milch auf die Liste“ ergänzt du etwas.",
        ...(first
          ? ([
              ["✓ " + first.name.slice(0, 16), "buy " + offset],
              ["Gekauft nach Nr.", "numbers"],
            ] as Choice[])
          : []),
        week,
        ["Vorrat", "stock"],
      );
    }
    case "stock": {
      const rows = p.pantry
        .slice()
        .sort((a, b) => (a.expires ?? "z").localeCompare(b.expires ?? "z"))
        .map(
          (i, n) =>
            n +
            1 +
            ". " +
            quantity(i) +
            (i.expires
              ? " · " +
                shortDate(i.expires) +
                (i.expires < c.today ? " Datum vorbei" : i.expires <= shift(c.today, 2) ? " bald fällig" : "")
              : ""),
        );
      return pages(
        rows,
        7,
        "*Euer Vorrat*\n„Vorrat 2 auf 0“ korrigiert den Bestand. „Vorrat + 500 g Reis“ ergänzt ihn.\n",
        "Noch kein Bestand.",
        ["Was passt dazu?", "suggest"],
        list,
        ["Ausgaben", "money"],
      );
    }
    case "money": {
      const month = spending(p, (d) => d.startsWith(day.slice(0, 7)));
      const week = spending(p, (d) => days.includes(d));
      const { estimate, unknown } = cart();
      return show(
        "*Ausgaben · " +
          day.slice(0, 7) +
          "*\nErfasst " +
          euro(month.net) +
          (month.credits ? " nach " + euro(month.credits) + " Gutschriften" : "") +
          (month.unknown ? " · " + month.unknown + " ohne Preis" : "") +
          "\nGewählte Woche insgesamt " +
          euro(week.net) +
          (week.unknown ? " · " + week.unknown + " ohne Preis" : "") +
          (settingsFor(p, day).budget ? " von " + euro(settingsFor(p, day).budget) : "") +
          "\nOffener Einkauf ca. " +
          euro(estimate) +
          (unknown ? " plus " + unknown + " ohne Preis" : "") +
          "\nNur bekannte Preise zählen. „Wochenbudget 100 Euro“ setzt euer Ziel.",
        ["Einkäufe", "receipts"],
        ["Angebote", "offers"],
        list,
      );
    }
    case "receipts":
      return pages(
        [...p.receipts]
          .reverse()
          .map(
            (r, n) =>
              n +
              1 +
              ". " +
              shortDate(r.day) +
              " " +
              r.store +
              " · " +
              (r.lines.every((i) => i.cents === undefined)
                ? "ohne Preis"
                : euro(r.lines.reduce((a, l) => a + (l.cents ?? 0), 0))) +
              (r.refunds?.length ? " · zurück " + euro(r.refunds.reduce((a, c) => a + c.cents, 0)) : ""),
          ),
        7,
        "*Einkäufe*\n„Einkauf 1 Erstattung 2,50 €“ erfasst eine Gutschrift. „Einkauf 1 rückgängig“ entfernt einen Fehlkauf.",
        "Noch keine Einkäufe.",
        ["Ausgaben", "money"],
        list,
      );
    case "offers":
      return pages(
        p.offers
          .filter((o) => o.until >= c.today)
          .map((o) => quantity(o) + " · " + o.store + " " + euro(o.cents) + " bis " + shortDate(o.until)),
        5,
        "*Angebote*\n„Angebot Markt, 1 l Milch, 1,29 €, bis 30.12.“",
        "Keine laufenden Angebote.",
        list,
        ["Ausgaben", "money"],
      );
    case "rules": {
      const r = settingsFor(p, day);
      return show(
        (p.weeks.some((w) => w.start === days[0])
          ? "*Für die Woche ab " + shortDate(days[0]) + "*\n"
          : "*Eure Essensregeln*\n") +
          r.people +
          " Personen · " +
          r.diet +
          " · " +
          r.minutes +
          " Min.\n" +
          r.slots.join(", ") +
          "\nAusschlüsse · " +
          (r.exclude.join(", ") || "keine eingetragen") +
          "\nNicht so gern · " +
          (r.dislikes.join(", ") || "offen") +
          "\n\n„Essensregeln vegan, 4 Personen, 30 Minuten“\n„Essensregeln ohne Sesam und Ei“\n„Mahlzeiten Brotdose und Abend“\nBei Allergien Zutaten und Spuren immer selbst prüfen.",
        week,
        menu,
        home,
      );
    }
    case "calendar": {
      if (!calendar) throw new WeekError("Für eure Fahrten fehlt der Zugriff auf den Familienkalender.");
      const free = logistics(p, c.events, c.members, day).free;
      return pages(
        eventLines(p, c, day).flatMap((row) => row.match(/[\s\S]{1,480}/gu) ?? []),
        3,
        "*" +
          when(day) +
          " · Kalender*\nFrei ab einer Stunde · " +
          (free.join(", ") || "kein Zeitfenster") +
          "\n",
        "Keine Termine.",
        ["Nächster Tag", "tomorrow"],
        ["Essen", "day"],
        home,
      );
    }
    case "cookbook":
      return pages(
        cookbook(p).map(
          (r, n) =>
            n + 1 + ". " + r.title + " · " + r.minutes + " Min." + (exclusion(r, p, day) ? " · prüfen" : ""),
        ),
        6,
        "*Kochbuch*\n„Rezept 2“ öffnet ein Gericht. „Rezept für Dienstag“ zeigt euer geplantes Essen.\n",
        "Noch keine Rezepte.",
        week,
        list,
        home,
      );
    case "recipe":
    case "step":
    case "feedback": {
      const m = mealAt(p, day, s);
      const r = findRecipe(p, card.recipe ?? m?.recipe ?? "");
      if (!r) throw new WeekError("Für diesen Platz fehlt ein Rezept. Schreib „Kochbuch“ für Ideen.");
      const count =
        m?.recipe === r.id
          ? m.people + m.extra
          : p.days.find((d) => d.day === day)?.people || settingsFor(p, day).people;
      const title = "*" + r.title + " · " + count + " Portionen*";
      const block = exclusion(r, p, day);
      if (block === "Zutaten prüfen")
        return pages(
          r.ingredients.map(quantity),
          5,
          title +
            "\nBitte prüfe alle Zutaten und Allergene. Danach zum Beispiel „Zutaten geprüft, vegetarisch“. Möglich sind auch vegan und gemischt.\n",
          "",
          menu,
          week,
        );
      if (block)
        return show(
          title + "\nBitte prüfen · " + block + "\n" + r.ingredients.map(quantity).join(", "),
          menu,
          week,
        );
      if (view === "feedback")
        return show(title + "\nWie war’s?", ["Gern wieder", "like"], ["Eher nicht", "avoid"], week);
      if (view === "step") {
        const last = offset >= r.steps.length - 1;
        return show(
          title +
            "\nSchritt " +
            (offset + 1) +
            " von " +
            r.steps.length +
            "\n" +
            r.steps[offset] +
            (last && m?.extra
              ? "\nReste zügig abkühlen, abgedeckt kalt stellen und vor dem Essen gründlich erhitzen."
              : ""),
          last
            ? m?.recipe === r.id && !m.cooked && day <= c.today
              ? ["Gekocht", "cook"]
              : ["Bewerten", "feedback"]
            : next,
          offset ? back : ["Zutaten", "recipe"],
          list,
        );
      }
      return pages(
        scaled(r, count).map(quantity),
        6,
        title +
          "\n" +
          r.minutes +
          " Min. · " +
          (r.allergens.join(", ") || "Etiketten prüfen") +
          "\n„Variante: Brokkoli statt Erbsen“ legt eine Kopie an.\n",
        "",
        ["Schritt für Schritt", "step"],
        m?.recipe !== r.id ? ["Einplanen", "put"] : ["Bewerten", "feedback"],
        list,
      );
    }
  }
}
