import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const schema = z.object({
  phoneId: z.string().regex(/^\d+$/), number: z.string().regex(/^[1-9]\d{6,14}$/),
  version: z.string().regex(/^v\d+\.\d+$/), secret: z.string().min(16),
  verify: z.string().min(16), access: z.string().min(16), key: z.string().regex(/^[a-f0-9]{64}$/i),
});

export function whatsappConfig() {
  const result = schema.safeParse({
    phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID, number: process.env.WHATSAPP_NUMBER,
    version: process.env.WHATSAPP_GRAPH_VERSION, secret: process.env.WHATSAPP_APP_SECRET,
    verify: process.env.WHATSAPP_VERIFY_TOKEN, access: process.env.WHATSAPP_ACCESS_TOKEN,
    key: process.env.WHATSAPP_DATA_KEY,
  });
  return result.success ? result.data : null;
}
export type Config = z.infer<typeof schema>;

export function proactiveTemplates() {
  return {
    briefing: process.env.WHATSAPP_TEMPLATE_BRIEFING?.trim() || undefined,
    weekly: process.env.WHATSAPP_TEMPLATE_WEEKLY?.trim() || undefined,
    nudge: process.env.WHATSAPP_TEMPLATE_NUDGE?.trim() || undefined,
    language: process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "de",
  };
}

export function equals(a: string, b: string) {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function digest(config: Config, type: string, value: string) {
  return createHmac("sha256", Buffer.from(config.key, "hex"))
    .update(JSON.stringify([config.phoneId, type, value])).digest("hex");
}

export function seal(config: Pick<Config, "key">, context: string, payload: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(config.key, "hex"), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function open(config: Pick<Config, "key">, context: string, value: string): unknown {
  const raw = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", Buffer.from(config.key, "hex"), raw.subarray(0, 12));
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString());
}
