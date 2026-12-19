import "server-only";
import { conversationalPilot, familyReadFeatureEnabled } from "@/lib/agent/capabilities";
import type { FamilyGraph } from "@/lib/agent/family-graph";
import type { createClient } from "@/lib/supabase/admin";
import { digest, type Config } from "./config";

export function profilesAllowed(binding: string, recipient: string) {
  return conversationalPilot(binding, recipient) && familyReadFeatureEnabled(binding);
}

// Call only after wa_memory_read has verified the job's live consent.
export async function loadFamily(client: ReturnType<typeof createClient>, config: Config,
  binding: string, recipient: string, auth: { family: string; actor: string; scopes: readonly string[] }, signal?:AbortSignal) {
  if (!profilesAllowed(binding, recipient) || !auth.scopes.includes("tasks.read")) return;
  const requests = [
    client.from("family_members").select("id,name,birthdate,linked_user_id").eq("family_id",auth.family).order("id").limit(101),
    client.from("family_member_relations").select("member_id,related_member_id,role").eq("family_id",auth.family).order("id").limit(501),
  ] as const;
  if (signal) for (const request of requests) request.abortSignal(signal);
  const [members,edges]=await Promise.all(requests);
  if (members.error || edges.error || members.data.length > 100 || edges.data.length > 500)
    throw Error("Family graph unavailable");
  const graph: FamilyGraph = { members: members.data, edges: edges.data, actor: auth.actor };
  return { graph, revision: digest(config, "family-read", JSON.stringify([binding,auth.family,graph])) };
}
