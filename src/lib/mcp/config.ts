import "server-only";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";

export const scopes = ["tasks.read", "tasks.propose"];
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const randomCredential = () => randomBytes(32).toString("base64url");
export const noStore = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

const secureUrl = z.url().refine(value => {
  const url = new URL(value);
  return !url.hash && !url.username && !url.password &&
    (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)));
});
const clients = z.array(z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/),
  name: z.string().trim().min(1).max(80),
  redirect: secureUrl,
})).min(1);

export function config() {
  const origin = secureUrl.safeParse(process.env.ORDILO_MCP_ORIGIN);
  if (!origin.success || new URL(origin.data).origin !== origin.data) return null;
  try {
    const registered = clients.parse(JSON.parse(process.env.ORDILO_MCP_CLIENTS ?? "[]"));
    return { origin: origin.data, resource: origin.data + "/api/mcp", registered };
  } catch {
    return null;
  }
}

export function disabled() {
  return new Response(null, { status: 404, headers: noStore });
}
