import { NextResponse } from "next/server";
import { requireScheduledWorkerAuth } from "@/lib/scheduler-auth";
import { createClient } from "@/lib/supabase/admin";
import { runProactiveWhatsApp } from "@/lib/whatsapp/proactive";

export async function POST(request: Request) {
  const denied = await requireScheduledWorkerAuth(request);
  if (denied) return denied;
  const summary = await runProactiveWhatsApp(createClient());
  return NextResponse.json(summary);
}
