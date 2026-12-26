import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { open, seal } from "@/lib/whatsapp/config";
import { sourceId, type Source } from "./catalog";

const scopes: Record<Source, string> = {
  gmail: "https://www.googleapis.com/auth/gmail.metadata",
  "google-calendar": "https://www.googleapis.com/auth/calendar.events.readonly",
  outlook: "https://graph.microsoft.com/Mail.ReadBasic",
  "outlook-calendar": "https://graph.microsoft.com/Calendars.ReadBasic",
};
const state = z.strictObject({
  challenge: z.uuid(), actor: z.uuid(), binding: z.uuid(), source: sourceId,
  verifier: z.string().length(43), until: z.number().int(),
});

export function provider(source: Source) {
  const google = source === "gmail" || source === "google-calendar";
  const key = process.env.ORDILO_CONNECT_KEY;
  const origin = process.env.ORDILO_CONNECT_ORIGIN;
  const clientId = google ? process.env.ORDILO_GOOGLE_CLIENT_ID : process.env.ORDILO_MICROSOFT_CLIENT_ID;
  const secret = google ? process.env.ORDILO_GOOGLE_CLIENT_SECRET : process.env.ORDILO_MICROSOFT_CLIENT_SECRET;
  if (!key || !/^[a-f0-9]{64}$/i.test(key) || !clientId || !secret || !origin ||
      !URL.canParse(origin) || new URL(origin).origin !== origin || !origin.startsWith("https://")) return;
  const microsoft = "https://login.microsoftonline.com/common/oauth2/v2.0/";
  return {
    key, clientId, secret, google, source, origin, scope: scopes[source],
    auth: google ? "https://accounts.google.com/o/oauth2/v2/auth" : microsoft + "authorize",
    token: google ? "https://oauth2.googleapis.com/token" : microsoft + "token",
    redirect: origin + "/api/connections/sources/" + source,
  };
}
type Provider = NonNullable<ReturnType<typeof provider>>;

export function authorize(config: Provider, actor: string, binding: string) {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = randomUUID();
  const url = new URL(config.auth);
  url.search = new URLSearchParams({
    response_type: "code", client_id: config.clientId, redirect_uri: config.redirect,
    state: challenge, scope: config.google ? config.scope : "offline_access " + config.scope,
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    ...(config.google ? { access_type: "offline", prompt: "consent" } : { prompt: "select_account" }),
  }).toString();
  const cookie = seal(config, "oauth:" + config.source, {
    challenge, actor, binding, verifier, source: config.source, until: Date.now() + 600000,
  });
  return { challenge, cookie, url: url.href };
}

export function verifyState(config: Provider, cookie: string, codeState: string, actor: string) {
  const value = state.parse(open(config, "oauth:" + config.source, cookie));
  if (value.challenge !== codeState || value.actor !== actor || value.until <= Date.now() || value.source !== config.source)
    throw Error("Expired link");
  return value;
}

const tokenResult = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1).max(16000).optional(),
  scope: z.string().optional(), token_type: z.string().regex(/^bearer$/iu),
});

export async function exchange(config: Provider, grant: { code: string; verifier: string } | { refresh: string }) {
  const params = new URLSearchParams({
    client_id: config.clientId, client_secret: config.secret,
    ...("code" in grant
      ? { grant_type: "authorization_code", code: grant.code, redirect_uri: config.redirect, code_verifier: grant.verifier }
      : { grant_type: "refresh_token", refresh_token: grant.refresh, ...(config.google ? {} : { scope: config.scope + " offline_access" }) }),
  });
  const result = await fetch(config.token, {
    method: "POST", body: params, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(6000),
  });
  if (!result.ok) throw Error("Provider unavailable");
  const tokens = tokenResult.parse(await result.json());
  const scope = config.google ? config.scope : config.scope.replace("https://graph.microsoft.com/", "");
  if (tokens.scope && !tokens.scope.split(" ").some(s => s === scope || s === config.scope)) throw Error("Missing scope");
  return tokens;
}

export const grantLabel = (actor: string, binding: string, source: Source) =>
  JSON.stringify(["personal-source", actor, binding, source]);
