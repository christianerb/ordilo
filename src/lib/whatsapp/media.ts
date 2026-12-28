import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { MAX_FILE_SIZE, validateFileWithSignature } from "@/lib/schemas/document";
import { validVoiceNote } from "./opus";
import type { Config } from "./config";

// Only use a display name as metadata, never as a path or a model instruction.
export function displayFilename(input: unknown, mime: string) {
  if (typeof input !== "string") return;
  const name = input.normalize("NFC").trim();
  if (name.length > 200 || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()+-]*$/u.test(name) || name.includes("..")) return;
  if (mime === "application/pdf" ? /\.pdf$/iu.test(name)
    : mime === "image/png" ? /\.png$/iu.test(name) : /\.jpe?g$/iu.test(name)) return name;
}

export const attachment = z.object({
  id: z.string().regex(/^\d{1,40}$/),
  mime_type: z.enum(["application/pdf", "image/jpeg", "image/png"]),
  sha256: z.string().regex(/^(?:[\da-f]{64}|[A-Za-z0-9+/]{43}=)$/i),
});
export type Attachment = z.infer<typeof attachment>;
const ogg = z.string().regex(/^audio\/ogg(?:;\s*codecs=(?:opus|"opus"))?$/i).transform(() => "audio/ogg" as const);
export const voiceNote = attachment.extend({ mime_type: ogg });
export type VoiceNote = z.infer<typeof voiceNote>;
const metadata = attachment.extend({ mime_type: z.union([attachment.shape.mime_type, ogg]), file_size: z.number().int().positive(), url: z.string().url() });
const hash = (value: string) => Buffer.from(value, value.length === 64 ? "hex" : "base64");
export const extension = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

// Resolve a fresh phone-bound download URL on each attempt. Never follow
// redirects with a bearer token or trust a URL supplied in a message.
export async function downloadMedia(config: Config, media: Attachment | VoiceNote) {
  const timeout = media.mime_type === "audio/ogg" ? AbortSignal.timeout(6000) : undefined;
  const request = (url: string) => fetch(url, {
    headers: { Authorization: "Bearer " + config.access }, redirect: "error", cache: "no-store",
    signal: timeout ?? AbortSignal.timeout(10000),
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
  if (length !== bytes.length || !createHash("sha256").update(bytes).digest().equals(hash(media.sha256))) return null;
  if (media.mime_type === "audio/ogg") return validVoiceNote(bytes) ? bytes : null;
  if (!validateFileWithSignature(media.mime_type, length, bytes).valid) return null;
  return bytes;
}
