import "server-only";
import { aboutName } from "@/lib/agent/family-context";
import { familyCopy } from "@/lib/agent/family-copy";
import { resolveFollowUp } from "@/lib/agent/family-intent";
import { localFamilyRead } from "@/lib/agent/family-local";
import { readContext } from "./context";
import { reply, type DialogTurn } from "./dialog-turn";
import { profilesAllowed } from "./family";
import { memoryStore } from "./memory";
import type { Reply } from "./messages";

// Exact family questions that need no model. Undefined leaves the message
// to the next reader.
export async function localFamily(turn: DialogTurn): Promise<Reply | null | undefined> {
  const { client, config, job, auth, msg, conversational, lease } = turn;
  if (!conversational || msg.context || msg.forwarded || msg.run || msg.afterFile ||
      turn.unlinkedFileQuestion || !profilesAllowed(job.binding, msg.to)) return;
  const read = localFamilyRead(msg.text);
  if (read) {
    const store = memoryStore(client, config, job, auth);
    if (read.kind === "clarifyPair") return reply("Welche beiden meinst du? Nenn mir bitte beide Namen.");
    if (read.kind === "summary") return store.summary({ query: read.query }, msg.text, msg.to, new Date(job.received_at));
    if (read.kind === "reference" && read.query.field !== "previous")
      return store.reference(read.query, msg.text, msg.to);
    const history = await client.rpc("wa_agent_context", lease);
    const focus = !history.error && history.data ? readContext(config, job.binding, auth, history.data)?.familyFocus : undefined;
    if (read.kind === "continue") {
      if (!focus) return reply("Wen genau meinst du?");
      const command = read.field === "birthday"
        ? resolveFollowUp("birthday", focus.person)
        : { kind: "family" as const, field: read.field, activity: read.activity, person: focus.person };
      return store.handle(command, msg.to, { focus, current: msg.text });
    }
    if (focus?.field && await store.hasSubject(read.query.person, msg.to)) {
      const reply = await store.reference(read.query, msg.text, msg.to, focus);
      if (reply.refs?.familyFocus) {
        reply.refs.familyFocus.language = read.language ?? focus.language;
        reply.text = await familyCopy(reply.text, reply.refs.familyFocus);
      }
      return reply;
    }
  }
}

export async function aboutPerson(turn: DialogTurn): Promise<Reply | null | undefined> {
  const { client, config, job, auth, msg, conversational } = turn;
  const name = conversational && !msg.context && aboutName(msg.text);
  if (name) {
    const known = await memoryStore(client, config, job, auth).about(name, msg.to);
    return known || undefined;
  }
}
