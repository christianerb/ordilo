import "server-only";
import { berlinDay } from "@/lib/berlin-date";
import { cardCopy } from "@/lib/agent/card-copy";
import type { RideInput } from "@/lib/agent/household-tools";
import { norm, type Planner, WeekError } from "./model";
import type { Context } from "./actions";
import type { Intent } from "./groceries";
import type { Focus } from "./talk";
import { fingerprint } from "./links";
import { classes } from "./school";

type Question = NonNullable<Focus["rideQuestion"]>;
type Proposal = NonNullable<Focus["pendingRide"]>;
type Result = Intent & Pick<Focus, "rideQuestion" | "pendingRide">;

export function completeRide(input: RideInput, raw: string, question?: Question) {
  // All fresh identifiers must be evidenced in this message. Only a direct
  // answer may use the other fields of the last authenticated question.
  if ([input.person, input.event, input.when].some((value) => value && !raw.includes(value))) return;
  if (!!input.when !== !!input.day) return;
  if (!input.followUp) return input;
  if (
    !question ||
    Date.parse(question.until) <= Date.now() ||
    question.input.leg !== input.leg ||
    !input[question.missing] ||
    (["when", "event", "person"] as const).some((key) => key !== question.missing && input[key])
  )
    return;
  const stance = input.stance === question.input.stance ? input.stance : "status";
  return {
    ...question.input,
    followUp: false,
    [question.missing]: input[question.missing],
    day: question.missing === "when" ? input.day : question.input.day,
    stance,
  } satisfies RideInput;
}

export async function resolveRide(
  p: Planner,
  c: Context,
  input: RideInput,
  language?: string,
  confirm?: Proposal,
): Promise<Result> {
  const { labels: l, locale } = await cardCopy("ride", language, confirm ? undefined : c.actor);
  const { leg, day, stance, person, event } = input;
  const response = (note: string): Result => ({ view: "calendar", only: true, note });
  const until = new Date(Date.now() + 600000).toISOString();
  const denied = (): never => {
    throw new WeekError(l.held);
  };
  const ask = (missing: Question["missing"], note: string): Result =>
    confirm
      ? denied()
      : {
          ...response(note),
          rideQuestion: { missing, input, until },
        };
  if (confirm && Date.parse(confirm.until) <= Date.now()) return denied();
  if (!person) return ask("person", l.who);
  if (!day || !input.when) return ask("when", l.when);
  if (day !== c.start || day < c.today) return denied();
  const matches = c.members.filter(
    (m) => norm(m.name) === norm(person) || norm(m.name).split(" ")[0] === norm(person),
  );
  if (matches.length !== 1) return ask("person", l.who);
  const passenger = matches[0];
  const events = [...c.events, ...classes(p, day, c.members).schedule].filter(
    (e) =>
      e.day === day && e.attendees.includes(passenger.id) && (!event || norm(e.title).includes(norm(event))),
  );
  if (events.length !== 1) return ask("event", l.which);
  const e = events[0];
  const ride = p.rides.find((r) => r.day === day && r.event === e.id);
  const owner = ride?.[leg] ?? null;
  const accounts = c.members.filter((m) => m.account === c.actor);
  const self = accounts.length === 1 ? accounts[0].id : null;
  const assigned =
    owner === null ? l.open : owner === self ? l.self : c.members.find((m) => m.id === owner)?.name;
  if (!assigned) return denied();
  const time = leg === "bring" ? e.start : e.end;
  const now = new Date();
  const today = berlinDay(now);
  const localTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  if (day < today || (day === today && time && localTime >= time)) return denied();
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    calendar: "gregory",
  }).format(new Date(day));
  const summary = [l[leg], passenger.name, e.title, date, time].filter(Boolean).join(" · ");
  const status = summary + "\n" + assigned;
  const release = stance === "self_withdraw";
  if (!self || self === passenger.id || !(release ? owner === self : stance === "self_commit" && !owner))
    return confirm ? denied() : response(status);
  // Bind the occurrence including time, location and occupants. The full
  // event and the other attendees never enter a model prompt or a button.
  const snapshot = fingerprint(
    JSON.stringify([
      e.id,
      e.day,
      e.title,
      e.start,
      e.end,
      e.location,
      e.owner,
      passenger.name,
      [...e.attendees].sort(),
      e.schoolPack,
      leg,
    ]),
  );
  if (confirm) {
    if (confirm.driver !== self || confirm.passenger !== passenger.id || confirm.snapshot !== snapshot)
      return denied();
    const value = ride
      ? { ...ride }
      : { day, event: e.id, bring: null, collect: null, travel: 0, pack: e.schoolPack ?? [] };
    value[leg] = release ? null : self;
    return {
      ...response(summary + "\n" + (release ? l.open : l.self) + " · " + l.saved),
      cmd: { type: "ride", value },
    };
  }
  return {
    ...response(status + " → " + (release ? l.open : l.self) + "\n" + l.confirm),
    pendingRide: { passenger: passenger.id, driver: self, snapshot, until, input, language: locale },
    choices: [
      [release ? l.release : l.volunteer, "confirmRide"],
      [l.cancel, "discardRide"],
    ],
  };
}
