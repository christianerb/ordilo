import { requireScheduledWorkerAuth } from "@/lib/scheduler-auth";
import { createClient } from "@/lib/supabase/admin";
import { drainWhatsApp } from "@/lib/whatsapp/worker";

export async function POST(request: Request) {
  const denied = await requireScheduledWorkerAuth(request);
  if (denied) return denied;
  await drainWhatsApp(createClient(), true);
  return new Response(null, { status: 204 });
}
