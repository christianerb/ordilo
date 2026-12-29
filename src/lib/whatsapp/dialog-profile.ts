import "server-only";
import { resolveFamilyIntent } from "@/lib/agent/family-intent";
import { profilePerson } from "@/lib/agent/profile-question";
import { reply, type DialogTurn } from "./dialog-turn";
import { memoryStore } from "./memory";
import type { Reply } from "./messages";

export type UncertainProfile = "birthday" | "school";

// A local shortcut recognized the topic but not the person.
export async function clarifyProfile(turn: DialogTurn, topic: UncertainProfile): Promise<Reply | null> {
  const { client, config, job, auth, msg } = turn;
  const decision = await profilePerson(auth.actor, msg.text, topic);
  if (topic === "school") {
    if (decision.kind === "familyPath" && decision.query.field === "school" &&
        (decision.query.anchor || decision.query.steps.length > 1))
      return memoryStore(client,config,job,auth).path(decision.query,msg.text,msg.to);
    return reply("Wessen Schule meinst du? Ein Vorname reicht.");
  }
  if (decision.kind === "family" && decision.intent.field === "birthday") {
    const command = resolveFamilyIntent(decision.intent,msg.text);
    if (command) return memoryStore(client,config,job,auth).handle(command,msg.to);
  }
  return reply("Wessen Geburtstag meinst du?");
}
