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

export async function loadTaskAssignees(
  client: ReturnType<typeof createClient>,
  familyId: string,
  taskIds: readonly string[],
  members?: readonly { id: string; name: string }[],
): Promise<ReadonlyMap<string, string>> {
  if (!taskIds.length || typeof client?.from !== "function") return new Map();
  try {
    const { data, error } = await client
      .from("tasks")
      .select("id,assigned_to")
      .eq("family_id", familyId)
      .in("id", [...taskIds])
      .not("assigned_to", "is", null);
    if (error || !data?.length) return new Map();
    const memberNames = new Map<string, string>();
    if (members?.length) {
      for (const m of members) memberNames.set(m.id, m.name);
    } else {
      const ids = Array.from(new Set(data.map(r => r.assigned_to).filter((v): v is string => !!v)));
      const res = await client.from("family_members").select("id,name").eq("family_id", familyId).in("id", ids);
      if (res.error || !res.data) return new Map();
      for (const m of res.data) memberNames.set(m.id, m.name);
    }
    const result = new Map<string, string>();
    for (const row of data) {
      const name = row.assigned_to ? memberNames.get(row.assigned_to)?.trim() : undefined;
      if (name) result.set(row.id, name);
    }
    return result;
  } catch {
    return new Map();
  }
}
