import type { createClient } from "@/lib/supabase/server";

// Always use the caller's RLS client. External connections need their own
// verified identity adapter before they can be enabled.
export interface ActionContext {
  client: Awaited<ReturnType<typeof createClient>>;
  familyId: string;
}
