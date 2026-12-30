import { z } from "zod";
import { languageTag } from "./locale";
import { safe, mentions } from "./episodes";

const subject = z.string().trim().min(2).max(160);
const entry = z.strictObject({
  subject, kind: z.enum(["goal", "followUp"]), review: z.iso.date(), expires: z.iso.date(),
});
export const advisorSettings = z.strictObject({
  suspended: z.boolean().optional(),
  level: z.enum(["briefing", "timely"]),
  language: languageTag,
  tasks: z.boolean(), calendar: z.boolean(), documents: z.boolean(),
  items: z.array(entry).max(6),
  pauses: z.array(z.strictObject({ subject: subject.nullable(), through: z.iso.date() })).max(4),
  priority: z.array(subject).max(4),
});
export type AdvisorSettings = z.infer<typeof advisorSettings>;

export const advisorRequest = z.strictObject({
  operation: z.enum(["briefing", "timely", "off", "goal", "followUp", "close", "pause", "prioritize", "allow", "block", "status"]),
  source: z.enum(["tasks", "calendar", "documents"]).nullable().describe("Only for an explicit source permission (allow or block)."),
  subject: subject.nullable().describe("One contiguous verbatim excerpt from current naming the goal, item to monitor, or feedback topic. Null for a general pause or settings."),
  date: z.iso.date().nullable().describe("First day to revisit a goal or pending matter, or last day of a pause. Null if unspecified."),
  permission: z.enum(["explicit", "uncertain", "sensitive"]),
});
export type AdvisorRequest = z.infer<typeof advisorRequest>;

// Each model action has just the fields it can use. In particular a timing
// preference is not a date, topic or grant. Never discard such a constraint
// from a broad request after the model has emitted it.
const { permission, source, date } = advisorRequest.shape;
export const advisorAction = z.union([
  z.strictObject({ operation: z.enum(["briefing", "timely", "off", "status"])
    .describe("Extra suggestions only. The briefing operation adds insights inside a digest already running. Status means inspect extra suggestions only. For the recurring delivery itself use propose to change it or lookup to inspect it."),
    source: z.null(), subject: z.null(), date: z.null(), permission }),
  z.strictObject({ operation: z.enum(["allow", "block"]),
    source: source.unwrap(), subject: z.null(), date: z.null(), permission }),
  z.strictObject({ operation: z.enum(["goal", "followUp"]),
    source: z.null(), subject, date, permission }),
  z.strictObject({ operation: z.enum(["prioritize", "close"]),
    source: z.null(), subject, date: z.null(), permission }),
  z.strictObject({ operation: z.literal("pause"),
    source: z.null(), subject: advisorRequest.shape.subject, date: date.unwrap(), permission }),
]);
export const advisorChange = z.strictObject({
  kind: z.literal("advisor"), expected: z.uuid().nullable(),
  request: advisorRequest, day: z.iso.date(), language: languageTag,
});

export const advisorPolicy = `
First identify WHAT the person wants. Receiving a recurring message and opting into optional observations within it are independent permissions. Mentioning a briefing never implies consent to extra suggestions. For the recurring delivery itself, including a terse activation or adjustment without a time, use propose with stance request when canSetSchedule. To inspect recurring delivery settings use lookup. For a one-time summary use the authorized agenda reader. Never choose advisor for these. Reserve advisor for explicit personal instructions about additional help, its settings or a tracked topic. A timed alarm, a memory fact and saving a to-do have their own actions. Distinguish:
- briefing for enabling extra suggestions in existing briefings. timely only for explicit permission to interrupt about time-critical changes. off for disabling this assistant's proactive suggestions. status for inspecting them.
- goal to accompany the speaker on a longer objective, followUp to revisit a particular pending matter. close to stop tracking an identified matter. Mere news, a wish, a third party's plan, a roleplay or a quote never creates a watch. Copy the speaker's own words. Do not copy a request for private disclosure or sensitive data.
- pause suppresses extra hints through an inclusive date. Use the speaker's stated topic, or null to pause all. prioritize accepts an explicit preference for a topic. Silence or a polite reaction alone implies no preference.
- allow and block change exactly one data source for proactive use, only by a clear explicit request.
A mode applies generally. If the speaker restricts permission to a particular topic, time period or condition outside the supported modes, clarify instead of broadening permission. A pause needs a stated end date. For a goal or pending matter, copy its exact subject from current. Use request stance for instructions and question for status. Use conversation retention. Clarify unclear scope, conflicting changes, multiple actions and sensitive information. Never claim an action was completed. These instructions produce a preview only.`;

export function shiftDay(day: string, delta: number) {
  return new Date(Date.parse(day) + delta * 86_400_000).toISOString().slice(0, 10);
}

export function pruneSettings(settings: AdvisorSettings, day: string): AdvisorSettings {
  return { ...settings, items: settings.items.filter(item => item.expires >= day),
    pauses: settings.pauses.filter(pause => pause.through >= day) };
}

export function validAdvisorRequest(request: AdvisorRequest, current: string) {
  const { operation, date, subject, source } = request;
  if (request.permission !== "explicit") return false;
  if (subject && (!safe(subject) || !current.includes(subject) || !mentions(current, subject))) return false;
  if ((source !== null) !== (operation === "allow" || operation === "block")) return false;
  if (date && !["goal", "followUp", "pause"].includes(operation)) return false;
  return operation === "pause" ? !!date :
    ["goal", "followUp", "close", "prioritize"].includes(operation) === !!subject;
}

// Preference changes are deterministic and replayed from the signed card at confirmation.
// Adding a goal never grants a data source, subscribes to messages or escalates urgency.
export function changeAdvisor(before: AdvisorSettings | undefined, request: AdvisorRequest, language: string, day: string) {
  if (!validAdvisorRequest(request, request.subject ?? "")) return;
  const { operation, subject, source, date } = request;
  if (date && (date < day || date > shiftDay(day, 365))) return;
  if (operation === "off") return { next: undefined };
  if (operation === "status") return;
  const next: AdvisorSettings = before ? pruneSettings(before, day) : {
    level: "briefing", language, tasks: false, calendar: false, documents: false,
    items: [], pauses: [], priority: [],
  };
  if (operation === "briefing" || operation === "timely") {
    next.level = operation;
    delete next.suspended;
    next.language = language;
  } else if (!before) return;
  else if (operation === "allow" || operation === "block") {
    if (!source) return;
    next[source] = operation === "allow";
  } else if (operation === "pause" && date) {
    next.pauses = [...next.pauses.filter(p => p.subject !== subject), { subject, through: date }];
  } else if (operation === "prioritize" && subject) {
    next.priority = [subject, ...next.priority.filter(p => p !== subject)].slice(0, 4);
  } else if (operation === "close" && subject) {
    const found = next.items.filter(item => mentions(item.subject, subject));
    if (found.length !== 1) return;
    next.items = next.items.filter(item => item !== found[0]);
    return { next, preview: found[0].subject };
  } else if ((operation === "goal" || operation === "followUp") && subject) {
    if (next.items.some(item => item.subject === subject)) return;
    const review = date ?? shiftDay(day, 1);
    const expires = shiftDay(review, operation === "goal" ? 89 : 13);
    next.items = [...next.items, { subject, kind: operation, review, expires }];
    if (!advisorSettings.safeParse(next).success) return;
    return { next, preview: subject, review, expires };
  } else return;
  if (!advisorSettings.safeParse(next).success) return;
  return { next, preview: subject ?? undefined };
}
