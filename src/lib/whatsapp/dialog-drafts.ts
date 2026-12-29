import "server-only";
import type { z } from "zod";
import type { revisionPatch } from "@/lib/agent/contracts";
import { draftDay } from "@/lib/agent/quick";
import { draftFollowUp, resolveDraftClock, retimeTitle } from "@/lib/agent/task-clock";
import { draftQuantity } from "@/lib/agent/task-copy";
import { readContext } from "./context";
import type { Proposals } from "./dialog-proposals";
import type { Thread } from "./dialog-thread";
import { reply, stale, type DialogTurn } from "./dialog-turn";
import type { Reply } from "./messages";

// Exact edits to one open task card. The database accepts a patch only for
// the card it belongs to.
export async function revise(turn: DialogTurn, cards: Proposals, thread: Thread,
  patch: z.infer<typeof revisionPatch>, corrected = false): Promise<Reply> {
  const { client, propose } = turn;
  const { source, sources } = thread;
  if (sources.length !== 1 || !propose) return stale;
  const { data, error } = await client.rpc("wa_revise", {
    ...source, source_key: sources[0], patch,
  });
  if (error) throw new Error("Revision failed");
  return data ? cards.renderProposal(data, corrected) : reply("Ich konnte den Vorschlag nicht ändern. Bitte prüfe ihn noch einmal.");
}

export async function draftReply(turn: DialogTurn, cards: Proposals, thread: Thread,
  clock: ReturnType<typeof draftFollowUp>): Promise<Reply | undefined> {
  const { client, config, job, auth, msg, conversational, propose, lease } = turn;
  const { source, row, sources, context } = thread;
  if (conversational && !msg.part && !job.research_parent && /^(?:bitte )?(?:rückgängig|mach das rückgängig|undo)[.!]?$/iu.test(msg.text)) {
    if (!source.reply_to) return reply("Antworte mit „Rückgängig“ direkt auf meinen ursprünglichen Änderungsvorschlag.");
    if (!propose || !context?.undo || !row) return stale;
    const undo = await client.rpc("wa_undo_update", {
      ...lease, reply_to: source.reply_to, source_key: row.source, prior: context.undo,
    });
    if (undo.error || !undo.data) return reply("Ich konnte die Änderung nicht sicher zurücknehmen. Die Aufgabe bleibt so.");
    const preview = await cards.renderProposal(undo.data);
    return { ...preview, text: "Zurück zum vorherigen Stand? " + preview.text };
  }
  if (!msg.fragmentCount && conversational && propose && !msg.part && !msg.forwarded && !msg.run && !msg.afterFile &&
      !job.research_parent && context?.draftTitle && sources.length === 1 && row?.source === sources[0]) {
    if (/^(?:(?:ist (?:das|es) )?schon gespeichert(?: oder muss ich (?:das |es )?noch bestätigen)?|muss ich (?:das |es )?noch bestätigen)\?$/iu.test(msg.text.trim()))
      return reply("Der Vorschlag ist noch offen. Tippe auf den Button unter dem Vorschlag, um ihn zu bestätigen.");
    const quantity = draftQuantity(msg.text, context.draftTitle);
    if (quantity) return reply(quantity);
    const due = draftDay(msg.text, job.received_at);
    if (due) return revise(turn, cards, thread, { due_date: due });
  }
  if (clock && (context?.draftTitle || clock.resume)) {
    if (sources.length > 1) return reply("Ich habe mehrere Vorschläge offen. Antworte direkt auf den, den du ändern möchtest.");
    if (!sources.length) return stale;
    let draft = context?.draftTitle;
    if (clock.resume && !msg.context && row?.source !== sources[0]) {
      // Only use the live proposal selected by wa_revision_sources. Re-check
      // access and the short retention window through the normal quoted path.
      const sent = await client.from("wa_jobs").select("sent_digest")
        .eq("event_key",sources[0]).eq("binding",job.binding).eq("phase","sent").maybeSingle();
      if (!sent.data?.sent_digest) return stale;
      const prior = await client.rpc("wa_agent_context", { ...lease, reply_to: sent.data.sent_digest });
      if (prior.error || prior.data?.source !== sources[0]) return stale;
      draft = readContext(config,job.binding,auth,prior.data)?.draftTitle;
    } else if (row?.source !== sources[0]) return stale;
    if (!draft) return stale;
    const time = resolveDraftClock(clock,draft);
    if (!time) return reply("Welche Uhrzeit meinst du genau? Schreib sie mir bitte im 24-Stunden-Format.");
    const title = retimeTitle(draft, time);
    if (!title) return reply("Wie soll die Aufgabe mit der neuen Uhrzeit genau heißen?");
    return revise(turn, cards, thread, clock.due ? { title, due_date: clock.due } : { title }, true);
  }
}
