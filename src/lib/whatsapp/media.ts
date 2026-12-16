import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { MAX_FILE_SIZE, validateFileWithSignature } from "@/lib/schemas/document";
import type { Config } from "./config";

export const attachment = z.object({
  id: z.string().regex(/^\d{1,40}$/),
  mime_type: z.enum(["application/pdf", "image/jpeg", "image/png"]),
  sha256: z.string().regex(/^(?:[\da-f]{64}|[A-Za-z0-9+/]{43}=)$/i),
});
export type Attachment = z.infer<typeof attachment>;
const metadata = attachment.extend({ file_size: z.number().int().positive(), url: z.string().url() });
const hash = (value: string) => Buffer.from(value, value.length === 64 ? "hex" : "base64");
export const extension = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

// Resolve a fresh phone-bound download URL on each attempt. Never follow
// redirects with a bearer token or trust a URL supplied in a message.
export async function downloadMedia(config: Config, media: Attachment) {
  const request = (url: string) => fetch(url, {
    headers: { Authorization: "Bearer " + config.access }, redirect: "error", cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const result = await request("https://graph.facebook.com/" + config.version + "/" + media.id +
    "?phone_number_id=" + config.phoneId);
  if (!result.ok) throw new Error("Media unavailable");
  const info = metadata.parse(await result.json());
  const url = new URL(info.url);
  if (url.origin !== "https://lookaside.fbsbx.com" || url.username || url.password ||
      info.id !== media.id || info.mime_type !== media.mime_type || info.file_size > MAX_FILE_SIZE ||
      !hash(info.sha256).equals(hash(media.sha256))) return null;
  const response = await request(url.href);
  if (!response.ok || !response.body) throw new Error("Download failed");
  const reader = response.body.getReader();
  const bytes = Buffer.alloc(info.file_size);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > bytes.length) return null;
      bytes.set(value, length);
      length += value.length;
    }
  } finally { await reader.cancel(); }
  if (length !== bytes.length || !createHash("sha256").update(bytes).digest().equals(hash(media.sha256)) ||
      !validateFileWithSignature(media.mime_type, length, bytes).valid) return null;
  return bytes;
}
