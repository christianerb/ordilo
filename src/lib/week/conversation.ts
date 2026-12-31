import { shoppingAnswer, shoppingQuestion } from "./shopping-questions";
import { schoolChat } from "./school-chat";
import { planRequest, rideRequest } from "./requests";
import { type Planner, planner, WeekError } from "./model";
import { type Focus, type Choice, clean, dayWord, targetSlot, targetDay } from "./talk";
import { type Context, apply, command } from "./actions";
import { groceries, type Intent } from "./groceries";
import { meals, ride } from "./meals";
import { type Card, display } from "./cards";
import { mealAt } from "./plan";

export function begin(raw: string, today: string, prior?: Focus, button?: string): Card {
  const text = clean(raw);
  return {
    day: targetDay(text, today, prior),
    slot: targetSlot(text, prior),
    view: prior?.view ?? "home",
    offset: 0,
    ...(button && prior ? { day: prior.day, slot: prior.slot } : {}),
  };
}
// Store only changed top-level fields in the short-lived encrypted response
// context. Undo also requires the precise revision created by that response.
function inverse(before: Planner, after: Planner) {
  const fields = Object.entries(before).filter(
    ([k, v]) => JSON.stringify(v) !== JSON.stringify(after[k as keyof Planner]),
  );
  const undo = JSON.stringify(Object.fromEntries(fields));
  return fields.length && new TextEncoder().encode(undo).length < 32000 ? undo : undefined;
}
export function converse(
  original: Planner,
  c: Context & { modelForListEdits?: boolean },
  raw: string,
  calendar: boolean,
  prior?: Focus,
  button?: string,
  voice = false,
  provided?: Intent,
  position?: Card,
) {
  const p = structuredClone(original);
  const text = clean(raw);
  if (!button && !provided) {
    const asking = raw.trim().endsWith("?");
    const question = shoppingQuestion(text, prior?.view, asking);
    if (question) {
      provided = shoppingAnswer(p, c, question);
      if (!provided) return;
    }
    if (
      asking &&
      /^(?:ich (?:kaufe|gebe|übernehme|hab(?:e)?) |wir haben |.+ (?:hab(?:e)? ich|haben wir) (?:schon|gekauft|besorgt)$)/iu.test(
        text,
      )
    )
      return;
    if (
      prior?.view === "shopping" &&
      // A review shows the proposed operation, never numbered cart rows.
      (prior.proposed || prior.choices.includes("shopping")) &&
      /^\d+(?:\s*(?:,|und)\s*\d+)*$/u.test(text)
    )
      throw new WeekError("Öffne erst die nummerierte Einkaufsliste. Ich habe nichts abgehakt.");
  }
  if (!button && prior && !provided) {
    const t = text.toLowerCase();
    if (
      prior.view === "shopping" &&
      /^(?:und|noch|dazu) /u.test(t) &&
      (raw.trim().endsWith("?") ||
        new RegExp(
          "^(?:und|noch|dazu) (?:wer|was|wo|wann|wie|warum|wofür|soll|kann|haben|brauchen|ist|sind|am|" +
            dayWord +
            ")(?: |$)",
          "iu",
        ).test(t))
    )
      return;
    if (/^(?:weiter|weitere|zurück)$/u.test(t) && prior.view !== "step") {
      button = prior.choices.find(
        (v) =>
          v.startsWith("offset ") &&
          (t === "zurück" ? +v.slice(7) < prior.offset : +v.slice(7) > prior.offset),
      );
      if (!button) return;
    }
    const selected =
      ["das erste", "das zweite", "das dritte"].indexOf(t) + 1 || (/^[123]$/u.test(t) ? Number(t) : 0);
    if (selected && prior.choices.some((v) => /^(?:put|open) /u.test(v))) {
      const choice = prior.choices[selected - 1];
      if (!choice || !/^(?:put|open) /u.test(choice))
        throw new WeekError("Bitte wähle eine der angezeigten Möglichkeiten.");
      button = choice;
    }
  }
  const card = position ?? begin(raw, c.today, prior, button);
  const undoing = !provided && (button === "undo" || (prior && /^(?:mach das )?rückgängig$/iu.test(text)));
  let intent: Intent | undefined;
  let changed = false;
  if (undoing) {
    if (!prior?.undo) throw new WeekError("Für diese Nachricht ist kein Rückgängig mehr verfügbar.");
    Object.assign(p, planner.parse({ ...p, ...JSON.parse(prior.undo) }));
    intent = {
      view: prior.view === "step" || prior.view === "feedback" ? "day" : prior.view,
      note: "Letzte Änderung zurückgenommen.",
    };
    changed = true;
  } else
    intent =
      provided ??
      (!button ? (planRequest(p, c, text) ?? (c.modelForListEdits ? undefined : rideRequest(p, c, text, card.day))) : undefined) ??
      (!button ? schoolChat(p, c, text, card.day, calendar) : undefined) ??
      groceries(p, c, button ? "" : text, button, prior, c.modelForListEdits) ??
      (!button ? ride(p, c, text, card.day) : undefined) ??
      meals(p, c, card, button ? "" : text, button, prior);
  if (!intent) return;
  if (
    voice &&
    (undoing ||
      (intent.cmd &&
        ["settings", "forgetSchool", "remove", "undoBuy", "refund", "adjust", "clear", "checked"].includes(
          intent.cmd.type,
        )))
  )
    throw new WeekError("Schreib mir diese Änderung bitte direkt als Text.");
  card.view = intent.view;
  card.recipe = intent.recipe;
  card.offset = intent.offset ?? 0;
  let note = intent.note;
  if (intent.cmd) {
    const valid = command.safeParse(intent.cmd);
    if (!valid.success) throw new WeekError("Bitte prüfe Mengen, Datum und Namen. Ich habe nichts geändert.");
    const result = apply(p, valid.data, c);
    note ??= result;
    changed = true;
  }
  if ((card.view === "recipe" || card.view === "step") && !card.recipe)
    card.recipe = mealAt(p, card.day, card.slot)?.recipe;
  const body = intent.only ? { text: "", choices: intent.choices ?? [] } : display(p, c, card, calendar);
  const choices: Choice[] = body.choices.slice(0, 3);
  const undo = changed && !undoing ? inverse(original, p) : undefined;
  if (undo) choices.splice(2, 1, ["Rückgängig", "undo"]);
  if (card.view === "meals" && !calendar)
    note = [note, "Kalenderzugriff fehlt. Termine bleiben unberücksichtigt."].filter(Boolean).join("\n");
  const content = [note, body.text].filter(Boolean).join("\n\n").trim();
  const cut = content.length > 1000 ? content.slice(0, 956) + "…\nFrag nach einem einzelnen Tag." : content;
  return {
    compact: intent.only && intent.view === "shopping",
    action: intent.cmd?.type,
    // Preserve the resolved payload. A retry must never parse a message or
    // resolve list positions against a different version of the cart.
    addition: intent.cmd?.type === "add" ? intent.cmd : undefined,
    text: cut,
    choices,
    card,
    undo,
    changed,
    plan: p,
  };
}
