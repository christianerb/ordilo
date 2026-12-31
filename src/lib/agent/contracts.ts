import { handoffLink } from "./handoff-link";
import { advisorChange } from "./initiative-preferences";
import { languageTag } from "./locale";
import {episodeChange} from "./episodes";
import { z } from "zod";
import { clockTime } from "@/lib/schemas/clock";
import { externalTaskWriteSchema, taskSummarySchema } from "@ordilo/action-contract";

const weekday = z.number().int().min(0).max(6);
export const scheduleSnapshot = z.strictObject({
  morning_enabled:z.boolean(),morning_time:clockTime,weekly_enabled:z.boolean(),
  weekly_day:weekday,weekly_time:clockTime,nudges_enabled:z.boolean(),timezone:z.string().min(1).max(64),
});
// What a tap confirms. A stored note is referenced by digest, never copied.
export const familyNoteChange = z.strictObject({
  kind: z.literal("familyNote"),
  clearScope: z.enum(["choose", "private", "shared"]).optional(),
  action: z.enum(["add", "replace", "remove", "clear", "stopLearning"]),
  expected: z.uuid().nullable(), expectedFamily: z.uuid().nullable(), language: languageTag,
  previous: z.string().regex(/^[a-f0-9]{64}$/u).nullable(), text: z.string().min(2).max(160).nullable(),
});
export type FamilyNoteChange = z.infer<typeof familyNoteChange>;
// A speaker can choose delivery preferences only. No free text, identities or grants.
export const responseStyle = z.strictObject({
  tone: z.enum(["direct", "warm", "default"]).nullable().describe(
    "Only for an explicit lasting change in interpersonal tone. Brevity and emoji use are independent. If the request is about length or emoji alone, tone must be null."
  ),
  length: z.enum(["short", "default"]).nullable(),
  emoji: z.enum(["allow", "avoid", "default"]).nullable(),
});
export type ResponseStyle = z.infer<typeof responseStyle>;
export const pendingPreference = z.strictObject({
  language:languageTag.optional(),
  expires:z.iso.datetime(),
  action:z.discriminatedUnion("kind",[
    episodeChange,
    familyNoteChange,
    advisorChange,
    z.strictObject({ kind: z.literal("style"), changes: responseStyle, expected: z.uuid().nullable() }),
    z.strictObject({kind:z.literal("morning"),enabled:z.boolean(),time:clockTime,expected:scheduleSnapshot.nullable()}),
    z.strictObject({kind:z.literal("weekly"),enabled:z.boolean(),time:clockTime,day:weekday,expected:scheduleSnapshot.nullable()}),
    z.strictObject({kind:z.literal("nudges"),enabled:z.boolean(),expected:scheduleSnapshot.nullable()}),
  ])
});

// Server-derived ceiling for a second planner, never part of its output.
export const taskAccess = z.strictObject({ language: languageTag, propose: z.boolean() });
export type TaskAccess = z.infer<typeof taskAccess>;

export const calendarLocation = z.string().trim().min(1).max(200).regex(/^[^\p{Cc}\p{Cf}]+$/u);
export const calendarTask = z.strictObject({
  title: z.string().trim().min(1).max(200).regex(/^[^\p{Cc}\p{Cf}]+$/u),
  due: z.iso.date().nullable(),
  request: z.string().trim().min(4).max(500).describe("Verbatim excerpt of the user's explicit task request, including the task itself."),
});
export const calendarEvent = z.strictObject({
  action: z.enum(["create", "move", "delete"]),
  title: z.string().trim().min(1).max(160).regex(/^[^\p{Cc}\p{Cf}]+$/u),
  day: z.iso.date(),
  start: clockTime.nullable(),
  end: clockTime.nullable(),
  newDay: z.iso.date().nullable(),
  repeat: z.enum(["none", "weekly", "biweekly", "monthly", "yearly"]).nullable(),
  location: calendarLocation.nullish()
    .describe("For create only. The stated venue or the address found for it. Never required."),
  assignee: z.string().trim().min(1).max(80).nullable().optional(),
});

export const taskIntent = z.strictObject({
  action: z.enum(["list", "create", "update", "complete", "clarify"]),
  match: z.string().nullable(), title: z.string().nullable(),
  due: z.string().nullable(), clearDue: z.boolean(),
  from: z.string().nullable(), through: z.string().nullable(),
});
const dueFilter = z.enum(["undated","dated","all"]).nullable().optional();
const ownership = z.enum(["mine", "unassigned", "all"]).nullable().optional();
export const plannedIntent = taskIntent.extend({
  ownership, dueFilter,
  position: z.number().int().min(0).max(8).nullable().optional(),
  inherit: z.boolean().optional(),
  subset: z.boolean().optional(),
  tone: z.enum(["compact", "agenda", "count"]).optional(),
  purpose: z.enum(["task", "revision", "thanks", "hello", "priority", "why", "clock", "unsupported"]).optional(),
  assignee: z.string().nullable().optional(),
});
export type Intent = z.infer<typeof plannedIntent>;

// A courtesy in the task-only interface cannot carry a plan or control.
export const taskCourtesy = z.strictObject({
  kind: z.literal("courtesy"),
  text: z.string().trim().min(1).max(240).refine(t => !/https?:|www\./iu.test(t)),
});

export const replyLimit = 3000;
const userTurn = z.strictObject({ text: z.string().max(1500), at: z.iso.datetime({ offset: true }) });
// Only a hint about the speaker's own words, never a fact or a permission.
const threadState = z.enum(["reported", "tentative", "commitment", "correction", "withdrawal"]);
export type ThreadState = z.infer<typeof threadState>;
const dialogueTurn = userTurn.extend({ state: threadState.optional(), answer: z.string().max(replyLimit).optional() });

export const exchange = z.strictObject({
  state: threadState.optional(),
  // Never retain private results. A search term must originate in masked user text.
  lookup: z.enum(["latestDocument", "searchDocuments", "calendar", "familyContext"]).optional(),
  language: languageTag.optional(),
  calendarTerm: z.string().min(4).max(100).optional(),
  calendarDay: z.iso.date().optional(),
  webLookup: z.literal(true).optional(),
  earlierOnly: z.literal(true).optional(),
  // Read encrypted snapshots from before answers were paired with their turns.
  replyToEarlier: z.number().int().min(0).max(5).optional(),
  received: z.iso.datetime({ offset: true }).optional(),
  earlier: z.array(dialogueTurn).max(6).refine(turns =>
    turns.reduce((size, turn) => size + (turn.answer?.length ?? 0), 0) <= replyLimit).optional(),
  question: z.string().max(1500), answer: z.string().max(replyLimit),
  revision: z.uuid().nullable(),
  holiday: z.strictObject({ name: z.string().max(30), year: z.number().int() }).optional(),
});
export type Exchange = z.infer<typeof exchange>;

export const references = z.strictObject({
  selectedTaskIds: z.array(z.uuid()).max(8).optional(),
  productTopic: z.literal(true).optional(),
  interrupted: exchange.pick({question:true,revision:true,language:true}).extend({
    earlier: z.array(userTurn).max(6).optional(),
    earlierOnly:z.literal(true), answer:z.literal(""), received:z.iso.datetime({offset:true}),
  }).optional(),
  countedTasks: z.number().int().min(0).max(300).optional(),
  briefingTopic: z.literal(true).optional(),
  birthdayTopic: z.literal(true).optional(),
  preference:pendingPreference.optional(),
  spokenRequest: z.strictObject({
    reportedLanguage: languageTag.optional(),
    handoff: handoffLink.optional(),
    graph: z.string().length(64), memory: z.uuid().nullable(),
    member: z.uuid(), actor: z.uuid(), name: z.string().max(70), text: z.string().max(160), expires: z.iso.datetime(),
  }).optional(),
  absence: z.strictObject({
    member: z.uuid(), child: z.string().min(1).max(70), day: z.iso.date(),
    contact: z.uuid(), facility: z.string().max(86), email: z.email(), expires: z.iso.datetime(),
    stage: z.enum(["attendance", "send"]), body: z.string().max(400).optional(),
    parent: z.string().max(86), sender: z.uuid(), replyTo: z.email(),
  }).optional(),
  capture: z.array(z.string().min(1).max(1500)).min(1).max(24).optional(),
  fileQuery: z.strictObject({
    term: z.string().min(3).max(160), seen: z.array(z.uuid()).max(20),
  }).optional(),
  social:z.strictObject({turn:z.enum(["hello","thanks","overwhelmed"]),depth:z.number().int().min(1).max(5),firstStepDay:z.iso.date().optional()}).optional(),
  welcome:z.strictObject({graph:z.string().regex(/^[a-f0-9]{64}$/),memory:z.uuid().nullable(),
    members:z.array(z.uuid()).min(1).max(2)}).optional(),
  familyFocus: z.strictObject({
    language: languageTag.optional(),
    display:z.string().min(1).max(100).optional(),
    evidence:z.strictObject({
      member:z.uuid(),kind:z.enum(["school","role","routine","preference","event","friend","hobby"]),
    }).optional(),
    recent: z.array(z.strictObject({
      key: z.string().regex(/^[a-f0-9]{64}$/),
      depth: z.number().int().min(0).max(4),
      at: z.number().int().nonnegative(),
    })).max(12).optional(),
    gap: z.boolean().optional(),
    day: z.string().min(1).max(32).optional(),
    activity: z.string().min(1).max(64).optional(),
    institution: z.enum(["schule","kita"]).optional(),
    field: z.enum(["birthday","age","school","routine","relationship"]).optional(),
    person: z.string().min(1).max(100),
    graph: z.string().regex(/^[a-f0-9]{64}$/),
    memory: z.uuid().nullable(),
  }).optional(),
  undo: z.strictObject({ title: z.string().min(1).max(200).optional(), due_date: z.iso.date().nullable().optional() }).optional(),
  holidayPlace: z.strictObject({
    language: languageTag,
    plan: userTurn.extend({revision:exchange.shape.revision}).optional(),
  }).optional(),
  calendarDraft: z.literal(true).optional(),
  calendarTask: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  calendarSource: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  draftLanguage: languageTag.optional(),
  draftTitle: z.string().min(1).max(200).optional(),
  suggestedPastime:z.literal(true).optional(),
  planFocus: z.strictObject({
    event:z.string().regex(/^[a-f0-9]{64}$/),graph:z.string().regex(/^[a-f0-9]{64}$/),memory:z.uuid().nullable(),
  }).optional(),
  exchange: exchange.optional(),
  question: z.enum(["priority", "select"]).optional(),
  pending: plannedIntent.optional(),
  visible: z.array(taskSummarySchema).max(8), more: z.boolean(),
  filter: taskIntent.pick({ from: true, through: true, match: true }).extend({ ownership, dueFilter, priorMatches: z.array(z.string()).max(8).optional() }),
});

export const revisionPatch = z.strictObject({
  title: z.string().trim().min(1).max(200).optional(),
  due_date: z.iso.date().nullable().optional(),
}).refine(value => value.title !== undefined || value.due_date !== undefined);

// Only the channel can turn a proposal into a signed, confirmable action.
export const turnResult = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("answer"), refs: references.optional(), text: z.string().min(1) }),
  z.strictObject({ kind: z.literal("unsupported"), text: z.string().min(1) }),
  z.strictObject({ kind: z.literal("clarify"), refs: references.optional(), text: z.string().min(1) }),
  z.strictObject({ kind: z.literal("propose"), command: externalTaskWriteSchema }),
  z.strictObject({ kind: z.literal("revise"), patch: revisionPatch }),
  z.strictObject({ kind: z.literal("split"), requests: z.array(plannedIntent).min(2).max(5) }),
]);
export type AgentTurnResult = z.infer<typeof turnResult>;
