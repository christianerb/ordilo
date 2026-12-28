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
  await Promise.all([drainWhatsApp(admin), config && drainPartnerNotices(admin, config)]);
  return new Response(null, { status: 204 });
}
