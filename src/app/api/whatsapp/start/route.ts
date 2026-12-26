import { whatsappConfig } from "@/lib/whatsapp/config";
import { greeting } from "@/lib/whatsapp/week";

export const dynamic = "force-dynamic";

export function GET() {
  const config = whatsappConfig();
  const location = config
    ? "https://wa.me/" + config.number + "?text=" + encodeURIComponent(greeting)
    : "/#whatsapp";
  return new Response(null, {
    status: 307,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
