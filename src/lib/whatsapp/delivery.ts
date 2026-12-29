import "server-only";
import { z } from "zod";
import { digest, type Config } from "./config";
import type { Reply } from "./messages";

// Graph errors can echo the recipient, message or credentials. Only allow numeric codes.
const graphCode = z.number().int().nonnegative().max(9999999).optional().catch(undefined);
const graphFailure = z.object({ error: z.object({ code: graphCode, error_subcode: graphCode }) });
const graphSuccess = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) });

// queued_at is assigned by the database on initial enqueue. Never derive
// latency from the phone's clock, or count a missing clock as a fast sample.
function queueAge(queued?: string | null) {
  const ms = Date.now() - Date.parse(queued ?? "");
  return Number.isFinite(ms) && ms >= 0 ? ms : undefined;
}

// Mark an inbound message or the last one joined to it, which covers the
// earlier ones. A receipt must never retry the user action.
export async function acknowledge(config: Config, messageId: string, queued?: string | null, typing = true) {
  try {
    const response = await fetch(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(1800),
      headers: { Authorization: "Bearer " + config.access, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", status: "read",
        message_id: messageId, ...(typing && { typing_indicator: { type: "text" } }) }),
    });
    // A joined receipt is no latency sample.
    if (!typing) console.info("whatsapp.ack_joined", { status: response.status });
    else console.info("whatsapp.ack", { status: response.status, queueToAckMs: response.ok ? queueAge(queued) : undefined });
  } catch {
    console.warn("whatsapp.ack_failed", { stage: typing ? "receipt" : "joined" });
  }
}

export async function deliverWhatsAppMessage(
  config: Config,
  to: string,
  response: Reply,
  attempt?: number,
  deliveryTicket?: string,
): Promise<{ ok: true; sentDigest: string } | { ok: false; outsideWindow: boolean; uncertain?: boolean }> {
  let status: number | null = null;
  try {
    const messagePayload = response.spokenId && !response.buttons && !response.template
      ? { type: "audio", audio: { id: response.spokenId } }
      : response.template
      ? {
          type: "template",
          template: {
            name: response.template.name,
            language: { code: response.template.language },
            ...(response.template.params.length
              ? {
                  components: [{
                    type: "body",
                    parameters: response.template.params.map(text => ({ type: "text", text })),
                  }],
                }
              : {}),
          },
        }
      : response.buttons
        ? {
            type: "interactive",
            interactive: {
              type: "button",
              body: { text: response.text },
              action: { buttons: response.buttons.map(reply => ({ type: "reply", reply })) },
            },
          }
        : { type: "text", text: { body: response.text, preview_url: false } };

    const result = await fetch(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: "Bearer " + config.access, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...messagePayload, biz_opaque_callback_data: deliveryTicket }),
    });
    status = result.status;
    const body: unknown = await result.json().catch((err: unknown) => {
      if (err instanceof SyntaxError) return null;
      throw err;
    });
    if (!result.ok) {
      const error = graphFailure.safeParse(body).data?.error;
      console.warn("whatsapp.delivery_failed", {
        reason: "rejected", status, attempt, code: error?.code, subcode: error?.error_subcode,
      });
      return { ok: false, outsideWindow: error?.code === 131047, uncertain: status >= 500 };
    }
    const data = graphSuccess.safeParse(body);
    if (!data.success) {
      console.warn("whatsapp.delivery_failed", { reason: "invalid_response", status, attempt });
      return { ok: false, outsideWindow: false, uncertain: true };
    }
    return { ok: true, sentDigest: digest(config, "sent", data.data.messages[0].id) };
  } catch (err) {
    const reason = err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network";
    console.warn("whatsapp.delivery_failed", { reason, status, attempt });
    return { ok: false, outsideWindow: false, uncertain: true };
  }
}
export async function deliver(config: Config, to: string, response: Reply, attempt?: number) {
  const result = await deliverWhatsAppMessage(config, to, response, attempt);
  return result.ok ? result.sentDigest : null;
}
