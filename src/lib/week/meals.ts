import { settingsFor } from "./model";
import { WeekError, norm, type Planner, slot, shift } from "./model";
import { cookbook, exclusion, findRecipe } from "./catalog";
import { logistics, mealAt } from "./plan";
import { keyFor } from "./food";
import { dayWord, peopleWord, numberOf, page, type Focus, type Choice } from "./talk";
import { split, type Intent } from "./groceries";
import type { Context } from "./actions";
import type { Card } from "./cards";

export function ride(p: Planner, c: Context, text: string, day: string): Intent | undefined {
  const parts = text.split(/,\s*/u);
  if (!/^(?:fahrdienst|fahrplan|packliste) /iu.test(text) || parts.length < 2) return;
  const title = norm(
    parts[0].replace(new RegExp("^(?:fahrdienst|fahrplan|packliste) (?:am )?" + dayWord + " ", "iu"), ""),
  );
  const events = logistics(p, c.events, c.members, day).schedule.filter(
    (e) => e.day === day && norm(e.title).includes(title),
  );
  if (events.length !== 1)
    throw new WeekError("Bitte nenne den Tag und den eindeutigen Terminnamen aus „Familienwoche“.");
  const event = events[0].id;
  const current = p.rides.find((r) => r.day === day && r.event === event);
  const value = current
    ? { ...current }
    : { day, event, bring: null, collect: null, travel: 0, pack: events[0].schoolPack ?? ([] as string[]) };
  for (const part of parts.slice(1)) {
    const driver = /^(.+?) (bringt|holt)(?: ab)?$/iu.exec(part);
    const travel = /^(\d+) min(?:uten)?\.?$/iu.exec(part);
    if (driver) {
      const people = c.members.filter((m) => norm(m.name) === norm(driver[1]));
      if (people.length !== 1)
        throw new WeekError("Ich brauche einen eindeutigen Namen aus euren Familienprofilen.");
      value[norm(driver[2]) === "bringt" ? "bring" : "collect"] = people[0].id;
    } else if (travel) value.travel = +travel[1];
    else if (/^mit /iu.test(part)) value.pack = split(part.slice(4));
    else
      throw new WeekError(
        "Zum Beispiel „Fahrdienst Dienstag Training, Anna bringt, Max holt, 15 Min, mit Schuhen und Wasser“.",
      );
  }
  return { view: "calendar", cmd: { type: "ride", value } };
}
export function meals(
  p: Planner,
  c: Context,
  card: Card,
  text: string,
  button?: string,
  prior?: Focus,
): Intent | undefined {
  const { day, slot: s } = card;
  const t = norm(text),
    position = { day, slot: s };
  const m = mealAt(p, day, s);
  const special = p.days.find((d) => d.day === day);
  const value = special ?? {
    day,
    people: settingsFor(p, day).people,
    minutes: logistics(p, c.events, c.members, day).limit,
  };
  const current = prior?.recipe ?? m?.recipe;
  const recipe = current ? findRecipe(p, current) : undefined;
  const put = (id: string, extra = 0): Intent => ({
    view: "day",
    cmd: { type: "put", ...position, id, people: value.people, extra },
  });
  if (/^(?:familiencheck|wochencheck)(?: (?:heute|morgen|übermorgen))?$/u.test(t)) return { view: "check" };
  if (/^was (?:fehlt|brauchen wir) (?:noch )?(?:für )?(?:heute|morgen|übermorgen)(?: noch)?$/u.test(t))
    return { view: "needs" };
  if (button?.startsWith("put ")) return put(button.slice(4));
  if (prior?.view === "recipe" && recipe && /^zutaten geprüft,? (vegan|vegetarisch|gemischt)$/u.test(t)) {
    const diet = t.split(" ").at(-1);
    if (diet === "vegan" || diet === "vegetarisch" || diet === "gemischt")
      return { view: "recipe", recipe: recipe.id, cmd: { type: "checked", id: recipe.id, diet } };
  }
  if (button === "put" && recipe) return put(recipe.id);
  if (
    button === "swap" ||
    /^(?:tausch(?:e)?|wechsel|ändere) (?:das essen (?:am )?)?(?:heute|morgen|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)(?: (?:abend|mittag|frühstück|brotdose))?$|^tauschen$/u.test(
      t,
    )
  )
    return { view: "day", cmd: { type: "swap", ...position } };
  if (button === "cook" || t === "gekocht")
    return { view: "feedback", cmd: { type: "cook", ...position }, recipe: m?.recipe };
  if (button === "like" || button === "avoid" || ["war lecker", "hat geschmeckt", "nie wieder"].includes(t)) {
    if (!recipe) throw new WeekError("Welches Rezept meinst du?");
    return {
      view: "day",
      cmd: {
        type: "review",
        value: {
          recipe: recipe.id,
          rating: button === "avoid" || t === "nie wieder" ? "meiden" : "gern",
          note: "",
        },
      },
    };
  }
  if (t === "fixieren") return { view: "day", cmd: { type: "lock", ...position } };
  if (
    button === "fill" ||
    /^(?:plan(?:e)?|mach(?:e)?|erstelle?) (?:mir |uns )?(?:bitte )?(?:das |unser |einen |den )?(?:essen|essensplan|wochenmenü|wochenessen)(?: (?:für )?(?:die )?(?:diese|nächste) woche)?(?: neu)?$/u.test(
      t,
    )
  )
    return { view: "meals", cmd: { type: "fill" } };
  if (
    button === "suggest" ||
    /^(?:was (?:kann ich|können wir) (?:heute |morgen |damit |mit den resten )?kochen|reste|alternativen|was passt dazu)$/u.test(
      t,
    )
  ) {
    const candidates = cookbook(p)
      .filter(
        (r) =>
          r.slots.includes(s) &&
          !exclusion(r, p, day) &&
          r.minutes <= value.minutes &&
          p.reviews.find((f) => f.recipe === r.id)?.rating !== "meiden",
      )
      .map((r) => ({
        r,
        n: r.ingredients.filter((i) =>
          p.pantry.some((l) => keyFor(i) === keyFor(l) && (!l.expires || l.expires >= day)),
        ).length,
      }))
      .sort((a, b) => b.n - a.n || a.r.minutes - b.r.minutes)
      .slice(0, 3);
    if (!candidates.length) throw new WeekError("Dafür passt gerade kein Rezept zu euren Regeln.");
    return {
      view: "day",
      note:
        "*Was zu eurem Vorrat passt*\n" +
        candidates
          .map(
            ({ r, n }, k) =>
              k +
              1 +
              ". " +
              r.title +
              " · " +
              r.minutes +
              " Min. · " +
              n +
              " von " +
              r.ingredients.length +
              " Zutaten da",
          )
          .join("\n") +
        "\nWelches darf ich einplanen?",
      only: true,
      choices: candidates.map(({ r }, k): Choice => [k + 1 + ". " + r.title.slice(0, 16), "put " + r.id]),
    };
  }
  if (
    button === "next" ||
    button === "previous" ||
    (prior?.view === "step" && /^(?:weiter|zurück|nächster schritt)$/u.test(t))
  ) {
    const offset = (prior?.offset ?? 0) + (button === "previous" || t === "zurück" ? -1 : 1);
    if (!recipe || offset < 0 || offset >= recipe.steps.length)
      throw new WeekError("Hier gibt es keinen weiteren Schritt.");
    return { view: "step", recipe: recipe.id, offset };
  }
  if (button?.startsWith("offset ") && prior)
    return { view: prior.view, offset: +button.slice(7), recipe: prior.recipe };
  if (button === "tomorrow") {
    card.day = shift(day, 1);
    return { view: "calendar" };
  }
  if (button && page.safeParse(button).success)
    return {
      view: page.parse(button),
      recipe: ["recipe", "step", "feedback"].includes(button) ? current : undefined,
    };
  const people = new RegExp(
    "^(?:(?:am )?" +
      dayWord +
      " (?:sind wir |essen wir |doch |nur )?|wir sind " +
      dayWord +
      " |(?:doch )?(?:nur )?(?:für )?)" +
      peopleWord +
      "(?: (?:personen|leute|portionen|zum essen))?$",
    "iu",
  ).exec(t);
  if (people && (prior || new RegExp(dayWord, "iu").test(t)))
    return { view: "day", cmd: { type: "day", value: { ...value, people: numberOf(people[1]) } } };
  if (
    new RegExp("^" + dayWord + " (?:essen wir auswärts|sind wir (?:weg|nicht da)|kein essen)$", "iu").test(t)
  )
    return { view: "day", cmd: { type: "day", value: { ...value, people: 0 } } };
  const lunch = new RegExp("^" + dayWord + " (?:gibt es |ist )?(?:schulessen|mensa)[: ]+(.+)$", "iu").exec(
    text,
  );
  if (lunch) return { view: "day", cmd: { type: "day", value: { ...value, lunch: lunch[1] } } };
  const dish = new RegExp(
    "^(?:(?:am )?" +
      dayWord +
      " (?:gibt es |essen wir |kochen wir |lieber )|(?:doch )?lieber )(.+?)( für zwei tage)?$",
    "iu",
  ).exec(text);
  const lookup = /^rezept (.+)$/iu.exec(text);
  if (
    dish ||
    (lookup &&
      !/^rezept (?:für |von )?(heute|morgen|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)(?: abend)?$/u.test(
        t,
      ))
  ) {
    const q = norm((dish ?? lookup)![1]);
    const options = cookbook(p);
    const matches = /^\d+$/.test(q)
      ? options.filter((_, k) => k === Number(q) - 1)
      : options.filter((r) => norm(r.title).includes(q));
    if (matches.length !== 1) {
      const hits = matches.slice(0, 3);
      if (!hits.length)
        throw new WeekError("Dieses Gericht finde ich noch nicht. „Kochbuch“ zeigt eure Rezepte.");
      return {
        view: "cookbook",
        note: "Welches Rezept meinst du?\n" + hits.map((r) => r.title).join("\n"),
        only: true,
        choices: hits.map((r) => [r.title.slice(0, 20), (dish ? "put " : "open ") + r.id]),
      };
    }
    if (dish) return put(matches[0].id, dish[2] ? value.people : 0);
    return { view: "recipe", recipe: matches[0].id };
  }
  if (button?.startsWith("open ")) return { view: "recipe", recipe: button.slice(5) };
  if (/^(?:kochmodus|anleitung|schritte|wie geht das)$/u.test(t)) return { view: "step", recipe: current };
  if (/^(?:rezept|zutaten|was brauche ich|wie koche ich das)/u.test(t))
    return { view: "recipe", recipe: t.startsWith("rezept ") ? m?.recipe : current };
  if (t === "kochbuch") return { view: "cookbook" };
  if (t === "essensregeln") return { view: "rules" };
  const rules = /^essensregeln[: ]+(.+)$/iu.exec(text);
  if (rules) {
    const settings = structuredClone(p.settings);
    for (const entry of rules[1].split(/,\s*/u)) {
      const option = norm(entry);
      const match = /^(\d+) (personen|minuten)$/iu.exec(option);
      if (option === "vegan" || option === "vegetarisch" || option === "gemischt") settings.diet = option;
      else if (match) settings[match[2] === "personen" ? "people" : "minutes"] = +match[1];
      else if (option.startsWith("ohne "))
        settings.exclude = Array.from(new Set([...settings.exclude, ...split(entry.slice(5))]));
      else if (option.startsWith("ungern ")) settings.dislikes = split(entry.slice(7));
      else throw new WeekError("Zum Beispiel „Essensregeln vegetarisch, 4 Personen, ohne Sesam und Ei“.");
    }
    return { view: "rules", cmd: { type: "settings", value: settings } };
  }
  if (/^mahlzeiten[: ]/iu.test(t))
    return {
      view: "rules",
      cmd: {
        type: "settings",
        value: { ...p.settings, slots: slot.options.filter((v) => t.includes(norm(v))) },
      },
    };
  if (/^essensbriefing (an|aus)$/u.test(t))
    return {
      view: "rules",
      cmd: { type: "briefing", enabled: t.endsWith("an") },
      note: t.endsWith("an")
        ? "Dein aktives Tagesbriefing enthält jetzt auch das Essen."
        : "Essen im Tagesbriefing deaktiviert.",
    };
  if (/^(?:familienwoche|zeig(?:e)? (?:mir )?(?:die |unsere )?familienwoche)/u.test(t))
    return { view: "home" };
  if (
    /^(?:fahrdienst|packliste|fahrplan|familienlogistik|wer (?:holt|bringt)|wann (?:haben wir|ist)|was (?:müssen wir|brauchen wir) mitnehmen)/u.test(
      t,
    )
  )
    return { view: "calendar" };
  if (
    /^(?:essensplan|essensplanung|wochenmenü|wochenessen|zeig(?:e)? (?:mir )?(?:den |unseren )?essensplan|was essen wir (?:diese|nächste) woche)/u.test(
      t,
    )
  )
    return { view: "meals" };
  if (
    new RegExp("^(?:und )?" + dayWord + "(?: (?:abend|mittag|brotdose|frühstück))?$", "iu").test(t) ||
    /^(?:was (?:essen wir|gibt es|gibt’s|gibts)|brotdose|frühstück)/u.test(t)
  )
    return { view: prior?.view === "calendar" ? "calendar" : "day" };
}
