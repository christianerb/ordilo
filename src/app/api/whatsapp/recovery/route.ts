import { requireScheduledWorkerAuth } from "@/lib/scheduler-auth";
import { createClient } from "@/lib/supabase/admin";
import { whatsappConfig } from "@/lib/whatsapp/config";
import { drainPartnerNotices } from "@/lib/whatsapp/partner";
import { drainWhatsApp } from "@/lib/whatsapp/worker";

export const preferredRegion = "fra1";

export async function POST(request: Request) {
  const denied = await requireScheduledWorkerAuth(request);
  if (denied) return denied;
  const admin = createClient();
  const config = whatsappConfig();
  // Let both queues finish. An early exit would abandon the other one mid-send.
  const results = await Promise.allSettled([drainWhatsApp(admin), config && drainPartnerNotices(admin, config)]);
  for (const result of results) if (result.status === "rejected") throw result.reason;
  return new Response(null, { status: 204 });
}
