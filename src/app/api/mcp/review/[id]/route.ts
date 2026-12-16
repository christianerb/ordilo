import { z } from "zod";
import { proposalIdSchema, type ProposalResult } from "@ordilo/action-contract";
import { executeProposal } from "@/lib/actions/execute";
import { config, disabled } from "@/lib/mcp/config";
import { escapeHtml, screen, signIn } from "@/lib/mcp/consent";
import { createClient } from "@/lib/supabase/server";

type Route = { params: Promise<{ id: string }> };
const source = z.object({
  client: z.string(), family: z.string(), clientId: z.string(), redirect: z.string(), resource: z.string(),
});
const unavailable = () => screen("Vorschlag nicht verfügbar", "<p>Prüfe dein Konto oder bitte um einen neuen Vorschlag.</p>", 404);

function date(value: string | null | undefined) {
  return value ? value.split("-").reverse().join(".") : "Keine Frist";
}

function render(result: ProposalResult, label: string) {
  if (result.state === "completed") return screen("Gespeichert", '<a href="/aufgaben">Aufgaben öffnen</a>');
  if (result.state === "rejected") return screen("Abgelehnt", "<p>Die Aufgabe wurde nicht geändert.</p>");
  if (result.state !== "pending") return unavailable();

  const { action, values, before } = result;
  const title = action === "tasks.create" ? "Aufgabe anlegen?"
    : action === "tasks.complete" ? "Aufgabe erledigen?" : "Aufgabe ändern?";
  const lines = [];
  if (before) lines.push("Aufgabe: " + escapeHtml(before.title), "Bisherige Frist: " + date(before.due_date));
  if (values.title) lines.push((before ? "Neuer Titel: " : "Titel: ") + escapeHtml(values.title));
  if (values.due_date !== undefined) lines.push((before ? "Neue Frist: " : "Frist: ") + date(values.due_date));
  if (before && before.recurrence !== "none") lines.push("Diese Aufgabe wiederholt sich.");
  const until = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit",
  }).format(new Date(result.expiresAt));
  return screen(title, `<small>${escapeHtml(label)}</small>
    ${lines.map(line => "<p>" + line + "</p>").join("")}
    <small>Gültig bis ${until} Uhr (Berlin)</small>
    <form method="post"><button name="decision" value="confirm">Bestätigen</button><button name="decision" value="reject">Ablehnen</button></form>`);
}

async function review(request: Request, route: Route) {
  const settings = config();
  if (!settings) return disabled();
  const id = proposalIdSchema.safeParse((await route.params).id);
  if (!id.success || request.headers.has("authorization") || new URL(request.url).origin !== settings.origin) return unavailable();
  let operation: "get" | "confirm" | "reject" = "get";
  if (request.method === "POST") {
    if (request.headers.get("origin") !== settings.origin ||
        !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return unavailable();
    const form = new URLSearchParams(await request.text());
    const decision = form.get("decision");
    if (form.size !== 1 || (decision !== "confirm" && decision !== "reject")) return unavailable();
    operation = decision;
  }
  const session = await createClient();
  if (!(await session.auth.getUser()).data.user) return signIn();
  const proposal = id.data;
  const result = await session.rpc("mcp_proposal_source", { proposal });
  const info = source.safeParse(result.data);
  if (!info.success || info.data.resource !== settings.resource ||
      !settings.registered.some(c => c.id === info.data.clientId && c.redirect === info.data.redirect)) return unavailable();
  const { data, error } = await executeProposal(session, { operation, proposal });
  if (error === "ACTION_FAILED") return screen("Das hat nicht geklappt", "<p>Bitte lade die Seite neu.</p>", 503);
  return data ? render(data, info.data.client + " · " + info.data.family) : unavailable();
}

export const GET = review;
export const POST = review;
