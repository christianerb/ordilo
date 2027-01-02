import { calendarEvent, plannedIntent, taskAccess } from "@/lib/agent/contracts";
import { languageTag } from "@/lib/agent/locale";
import { clockTime } from "@/lib/schemas/clock";
import { z } from "zod";
import { digest, seal, type Config } from "./config";

import { documentCaption, needsStorageDecision } from "@/lib/agent/document-followup";
import { sourceId } from "@/lib/personal-sources/catalog";
import { attachment, displayFilename, voiceNote } from "./media";

const spoken = voiceNote.extend({ voice: z.literal(true) });
const message = z.object({
  audio: z.unknown().optional(), image: z.unknown().optional(), document: z.unknown().optional(),
  from: z.string().regex(/^[1-9]\d{6,14}$/), id: z.string().min(1).max(512),
  timestamp: z.string().regex(/^\d{10}$/), type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  interactive: z.object({ type: z.string(), button_reply: z.object({ id: z.string().max(256) }).optional() }).optional(),
  context: z.object({ id: z.string().max(512).optional(), forwarded:z.boolean().optional(), frequently_forwarded:z.boolean().optional() }).optional(),
  group_id: z.unknown().optional(),
});
const envelope = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.object({ changes: z.array(z.object({ field: z.string(), value: z.unknown() })) })),
});
const change = z.object({
  messaging_product: z.literal("whatsapp"), metadata: z.object({ phone_number_id: z.string() }),
  messages: z.array(z.unknown()), group_id: z.unknown().optional(),
});

export const inbound = z.object({
  fragmentCount: z.number().int().min(2).max(5).optional(),
  contextTail: z.number().int().min(1).max(4).optional(),
  to: z.string(), text: z.string(), command: z.enum(["pair", "stop", "text", "button", "other"]),
  messageId: message.shape.id.optional(),
  forwarded: z.boolean().optional(),
  caption: z.union([z.strictObject({ skip: z.literal(true) }), z.strictObject({ question: z.string().max(500) })]).optional(),
  confirmUpload: z.literal(true).optional(),
  filename: z.string().max(200).optional(),
  media: attachment.optional(), voice: voiceNote.optional(),
  unsupported: z.enum(["audio", "file"]).optional(),
  run: z.object({
    revision: z.uuid().nullable(),
    results: z.array(z.string().max(960)).min(1).max(2),
  }).optional(),
  afterFile: z.uuid().optional(),
  // Only for the sealed continuation of an already metered upload question.
  uploadRead: z.strictObject({
    calendar: z.strictObject({ intent: z.enum(["calendarStatus", "calendarPreview"]), source: z.string().length(64) }).optional(),
    summary: z.boolean().optional(),
    offer: z.string().length(64).optional(),
    language: languageTag,
    memoryRevision: z.uuid().optional(),
    contextRevision: z.uuid().optional(),
  }).optional(),
  failureOnly: z.literal(true).optional(),
  // The sealed first message about a file once it has been read. Holds the
  // key of the upload. failureOnly is its predecessor without good news.
  arrival: z.string().length(64).optional(),
  // Internal to a sealed child. The external webhook never accepts this field.
  partAccess: taskAccess.optional(),
  part: z.union([plannedIntent, z.strictObject({
    action: z.literal("calendar.create"),
    taskSource: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    event: calendarEvent.extend({ action: z.literal("create"), newDay: z.null() }),
  })]).optional(),
  button: z.string().optional(), context: z.string().optional(),
});
export type Inbound = z.infer<typeof inbound>;
export const replySchema = z.object({
  text: z.string(), private: z.boolean(),
  buttons: z.array(z.object({ id: z.string(), title: z.string() })).optional(),
  template: z.strictObject({
    name: z.string().min(1).max(128),
    language: z.string().min(2).max(16),
    params: z.array(z.string().max(400)).max(4),
  }).optional(),
  archiveMember: z.uuid().optional(),
  archiveDoc: z.uuid().optional(),
  placeLookup: z.boolean().optional(),
  fileSearch: z.boolean().optional(),
  fileRef: z.uuid().optional(),
  fileWork: z.enum(["process", "release"]).optional(),
  statusFile: z.uuid().optional(),
  deferred: z.boolean().optional(),
  permissionStatus: z.boolean().optional(),
  partnerNotice: z.strictObject({ ticket: z.string().length(64), name: z.string().max(70) }).optional(),
  spokenId: z.string().regex(/^\d{1,32}$/).optional(),
  weekPass:z.string().regex(/^[a-f0-9]{64}$/).optional(),
  weekVersion: z.strictObject({revision:z.uuid().nullable(),legacy:z.uuid().nullable(),profiles:z.boolean(),addition:z.literal(true).optional()}).optional(),
  monitorRevision: z.uuid().optional(),
  activityRead: z.boolean().optional(),
  personalLookup: z.boolean().optional(),
  householdCandidate: z.boolean().optional(),
  sourceRead: z.strictObject({ source: sourceId.or(z.literal("apple-calendar")), revision: z.uuid() }).optional(),
  proposedSlot:z.strictObject({day:z.iso.date(),at:clockTime,language:languageTag.optional()}).optional(),
  watch: z.boolean().optional(),
  learnedPlan: z.boolean().optional(),
  briefing: z.iso.date().optional(),
  reminder: z.boolean().optional(),
  conversational: z.boolean().optional(), calendarRead: z.boolean().optional(), calendarWrite: z.boolean().optional(),
  familyRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  memoryRevision: z.uuid().optional(),
  initialMemoryDigest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  contextRevision: z.uuid().optional(),
  familyMemoryRevision: z.uuid().optional(),
  expires: z.string().optional(),
});
export type Reply = z.infer<typeof replySchema> & { unresolvedSubject?: true; refs?: import("@/lib/agent/context").Context & {week?:import("@/lib/week/talk").Focus} };

export function parseMessages(config: Config, body: unknown) {
  const data = envelope.safeParse(body);
  if (!data.success) return [];
  return data.data.entry.flatMap(entry => entry.changes.flatMap(item => {
    const value = change.safeParse(item.value);
    if (item.field !== "messages" || !value.success || value.data.group_id ||
        value.data.metadata.phone_number_id !== config.phoneId) return [];
    return value.data.messages.flatMap(raw => {
      const parsed = message.safeParse(raw);
      if (!parsed.success || parsed.data.group_id) return [];
      const msg = parsed.data;
      const text = msg.type === "text" ? msg.text?.body.trim() ?? "" : "";
      const code = /^Ordilo ([\w-]{32})$/.exec(text)?.[1];
      const button = msg.type === "interactive" && msg.interactive?.type === "button_reply"
        ? msg.interactive.button_reply?.id : undefined;
      // Only a standalone control message from the sender can disconnect.
      // Questions, references and forwarded speech remain ordinary messages.
      const disconnect = !msg.context?.forwarded && !msg.context?.frequently_forwarded && /^stopp?[.!]*$/i.test(text);
      const command = code ? "pair" : disconnect ? "stop"
        : button ? "button" : text && text.length <= 1500 ? "text" : "other";
      const event_id = digest(config, "inbound", msg.id);
      const file = msg.type === "image" || msg.type === "document";
      const source = msg.type === "document" ? msg.document : msg.image;
      const media = file ? attachment.safeParse(source).data : undefined;
      const meta = media ? z.object({ caption: z.unknown().optional(), filename: z.unknown().optional() }).safeParse(source).data : undefined;
      // A caption saying "stop" must neither disconnect the account nor
      // retain the filename as an offer. Malformed captions fail closed.
      const stop = typeof meta?.caption === "string" && /^stopp?[.!]?$/iu.test(meta.caption.trim());
      const parsedCaption = stop ? { skip: true as const } : documentCaption(meta?.caption);
      const filename = media && !parsedCaption?.skip ? displayFilename(meta?.filename, media.mime_type) : undefined;
      // Honor an explicit opt-out even on forwarded media. A forwarded
      // question may never trigger processing on the sender's behalf.
      const forwarded = msg.context?.forwarded || msg.context?.frequently_forwarded || undefined;
      // A question is never permission. Only the sender can request direct filing.
      const confirmUpload = !parsedCaption?.skip &&
        (needsStorageDecision(meta?.caption) || (forwarded && Boolean(meta?.caption))) ? true : undefined;
      const caption = forwarded && !parsedCaption?.skip ? undefined : parsedCaption;
      const voice = msg.type === "audio" ? spoken.safeParse(msg.audio).data : undefined;
      const input: Inbound = {
        media, caption, confirmUpload, filename, voice, messageId: voice || media || command === "text" ? msg.id : undefined,
        unsupported: file && !media ? "file" : msg.type === "audio" && !voice ? "audio" : undefined,
        to: msg.from, command, text: command === "text" ? text : "", button,
        context: msg.context?.id,
        forwarded,
      };
      return [{
        event_id, sender: digest(config, "sender", msg.from), command,
        received: new Date(Number(msg.timestamp) * 1000).toISOString(),
        masked: "•••• " + msg.from.slice(-4), code_digest: code ? digest(config, "link", code) : null,
        sealed: seal(config, "inbox:" + event_id, input),
      }];
    });
  }));
}

// Only called by the signature-verified webhook. Neither provider message
// identifiers nor phone numbers enter the database in clear text.
const receipt = z.object({
  id: z.string().min(1).max(512), recipient_id: z.string().min(7).max(15),
  status: z.enum(["delivered", "read", "failed"]), biz_opaque_callback_data: z.string().length(64),
});
const receiptChange = change.omit({ messages: true }).extend({ statuses: z.array(z.unknown()) });
export function parseReceipts(config: Config, body: unknown) {
  const data = envelope.safeParse(body);
  if (!data.success) return [];
  return data.data.entry.flatMap(entry => entry.changes.flatMap(item => {
    const value = receiptChange.safeParse(item.value);
    if (item.field !== "messages" || !value.success || value.data.group_id ||
        value.data.metadata.phone_number_id !== config.phoneId) return [];
    return value.data.statuses.flatMap(raw => {
      const row = receipt.safeParse(raw);
      if (!row.success) return [];
      return [{ ticket_key: row.data.biz_opaque_callback_data, delivered: row.data.status !== "failed",
        recipient: digest(config, "sender", row.data.recipient_id), sent: digest(config, "sent", row.data.id) }];
    });
  }));
}
