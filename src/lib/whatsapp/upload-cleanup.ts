import "server-only";
import type { createClient } from "@/lib/supabase/admin";

// The database fences off abandoned attempts before handing out their paths.
// Missing acknowledgements are retried on the next cleanup lease.
export async function cleanUploads(client: ReturnType<typeof createClient>) {
  const { data: paths, error } = await client.rpc("wa_expired_uploads", {});
  if (error || !paths?.length) return;
  const removed = await client.storage.from("documents").remove(paths);
  if (!removed.error) await client.rpc("wa_removed_uploads", { paths });
}
