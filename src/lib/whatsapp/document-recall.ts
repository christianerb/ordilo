import "server-only";
import { embeddingToVectorString, generateQueryEmbedding } from "@/lib/ai/embeddings";
import { redactPII, redactSecretsForStorage } from "@/lib/ai/pii-redact";
import { withUsageScope } from "@/lib/analytics/api-usage";
import type { createClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

type Client = ReturnType<typeof createClient>;
type Match = Database["public"]["Functions"]["wa_document_matches"]["Returns"][number];
type Hit = Match & { source_title?: string | null; uploaded_at?: string | null };
type Scope = { personal: true; allowed?: string[]; seen: string[] } | { personal: false; allowed: string[] | null };

// Only embed a masked question after checking live membership, consent and
// scopes. Never put document text, identifiers or raw queries in logs.
export async function similarDocuments(
  client: Client, job: { id: number; lease: string }, actor: string, question: string,
  scope: Scope, deadline?: AbortSignal,
): Promise<Hit[]> {
  const lease = { job: job.id, claim: job.lease };
  const timeout = AbortSignal.timeout(3500);
  const signal = deadline ? AbortSignal.any([deadline, timeout]) : timeout;
  try {
    const access = await client.rpc("wa_memory_read", lease).abortSignal(signal);
    if (!access.data || access.error) return [];
    const masked = redactPII(redactSecretsForStorage(question)).trim();
    if (!masked || signal.aborted) return [];
    const embedding = await withUsageScope({ operation: "search", userId: actor }, () =>
      generateQueryEmbedding(masked, signal));
    signal.throwIfAborted();
    const args = { ...lease, allowed: scope.allowed ?? null, needle: "", query_vector: embeddingToVectorString(embedding) };
    const { data, error } = scope.personal
      ? await client.rpc("wa_upload_matches", { ...args, seen: scope.seen }).abortSignal(signal)
      : await client.rpc("wa_document_matches", { ...args, personal: false }).abortSignal(signal);
    if (error || !data) return [];
    return data.filter(hit => hit.document_id && hit.excerpt && (hit.score ?? 0) >= 0.35);
  } catch {
    // Exact results are still useful while embeddings are unavailable.
    return [];
  }
}
