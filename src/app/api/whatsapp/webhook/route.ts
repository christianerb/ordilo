import { createHmac } from "node:crypto";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/admin";
import { equals, whatsappConfig } from "@/lib/whatsapp/config";
import { parseMessages, parseReceipts } from "@/lib/whatsapp/messages";
import { drainWhatsApp, processWhatsAppUploads } from "@/lib/whatsapp/worker";

export function GET(request: Request) {
  const config = whatsappConfig();
  if (!config) return new Response(null, { status: 404 });
  const params = new URL(request.url).searchParams;
  if (params.get("hub.mode") !== "subscribe" || !equals(params.get("hub.verify_token") ?? "", config.verify)) {
    return new Response(null, { status: 403 });
  }
  return new Response(params.get("hub.challenge"), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const config = whatsappConfig();
  if (!config) return new Response(null, { status: 404 });
  const raw = Buffer.from(await request.arrayBuffer());
  const signature = "sha256=" + createHmac("sha256", config.secret).update(raw).digest("hex");
  if (!equals(request.headers.get("x-hub-signature-256") ?? "", signature)) return new Response(null, { status: 403 });
  let body: unknown;
  try { body = JSON.parse(raw.toString()); } catch { return new Response(null, { status: 400 }); }
  const rows = parseMessages(config, body);
  const statuses = parseReceipts(config, body);
  if (rows.length || statuses.length) {
    const client = createClient();
    for (const status of statuses) {
      const { error } = await client.rpc("wa_partner_receipt", status);
      if (error) return new Response(null, { status: 503 });
    }
    for (const row of rows) {
      const { error } = await client.rpc("wa_enqueue", row);
      if (error) return new Response(null, { status: 503 });
    }
    if (rows.length) after(async () => {
      if (await drainWhatsApp(client)) await processWhatsAppUploads(client);
    });
  }
  return new Response(null, { status: 200 });
}
