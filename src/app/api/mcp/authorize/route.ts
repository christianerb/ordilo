import { z } from "zod";
import { config, disabled, noStore, randomCredential, scopes, sha256 } from "@/lib/mcp/config";
import { escapeHtml, screen, signIn } from "@/lib/mcp/consent";
import { createClient } from "@/lib/supabase/server";
import { createClient as backend } from "@/lib/supabase/admin";
import { resolveUserFamily } from "@/lib/supabase/resolve-user-family";

const query = z.object({
  response_type: z.literal("code"), client_id: z.string(), redirect_uri: z.string(),
  resource: z.string(), code_challenge_method: z.literal("S256"),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  state: z.string().max(2048).optional(), scope: z.string().default("tasks.read"),
});
const invalid = () => screen("Ungültige Anfrage", "<p>Starte die Verbindung noch einmal.</p>", 400);

async function authorize(request: Request) {
  const settings = config();
  if (!settings) return disabled();
  const url = new URL(request.url);
  if (url.origin !== settings.origin || request.headers.has("authorization") ||
      [...url.searchParams.keys()].some(k => url.searchParams.getAll(k).length !== 1)) return invalid();
  const parsed = query.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success || parsed.data.resource !== settings.resource) return invalid();
  const q = parsed.data;
  const client = settings.registered.find(c => c.id === q.client_id && c.redirect === q.redirect_uri);
  if (!client) return invalid();
  const requested = [...new Set(q.scope.split(" "))];
  if (!requested.includes("tasks.read") || requested.some(s => !scopes.includes(s))) return invalid();
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return signIn();
  const { data: family } = await resolveUserFamily(session, user.id);
  if (!family) return screen("Familie fehlt", "<p>Öffne zuerst deine Familie in Ordilo.</p>", 403);

  if (request.method === "GET") {
    return screen("Zugriff auf eure Aufgaben?", `
      <p><b>${escapeHtml(client.name)}</b> möchte die Aufgaben von <b>${escapeHtml(family.name)}</b> lesen.</p>
      <p>Der Dienst sieht eine Stunde lang Titel, Fristen und Status. Auch Aufgabentitel können persönliche Angaben enthalten.</p>
      <p>Du kannst den Zugriff in den Familieneinstellungen unter „Verbindungen“ beenden.</p>
      <small>Weiter zu ${escapeHtml(new URL(client.redirect).host)}</small>
      <form method="post">
        <input type="hidden" name="actor" value="${escapeHtml(user.id)}">
        <input type="hidden" name="family" value="${escapeHtml(family.id)}">
        ${requested.includes("tasks.propose") ? `<label><input type="checkbox" name="propose" value="yes">
          Auch neue Aufgaben und Änderungen vorschlagen. Du prüfst jeden Vorschlag in Ordilo, bevor etwas gespeichert wird.</label>` : ""}
        <button name="choice" value="allow">Zugriff erlauben</button><button name="choice" value="deny">Ablehnen</button>
      </form>`);
  }
  if (request.headers.get("origin") !== settings.origin ||
      !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return invalid();
  const form = new URLSearchParams(await request.text());
  if (form.get("actor") !== user.id || form.get("family") !== family.id) return invalid();
  const callback = new URL(client.redirect);
  if (q.state !== undefined) callback.searchParams.set("state", q.state);
  callback.searchParams.set("iss", settings.origin);
  if (form.get("choice") === "deny") {
    callback.searchParams.set("error", "access_denied");
  } else if (form.get("choice") === "allow") {
    const code = randomCredential();
    const { error } = await backend().from("mcp_grants").insert({
      actor_id: user.id, family_id: family.id, code_hash: sha256(code), challenge: q.code_challenge,
      client_id: client.id, redirect_uri: client.redirect, resource: settings.resource,
      label: client.name, scopes: form.get("propose") === "yes" ? requested : ["tasks.read"],
    });
    if (error) return screen("Verbindung fehlgeschlagen", "<p>Bitte versuche es erneut.</p>", 503);
    callback.searchParams.set("code", code);
  } else return invalid();
  return new Response(null, { status: 303, headers: { ...noStore, Location: callback.href } });
}

export const GET = authorize;
export const POST = authorize;
