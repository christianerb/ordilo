import "server-only";
import { externalTaskWriteSchema, taskSummarySchema } from "@ordilo/action-contract";
import type { Intent } from "@/lib/agent/contracts";
import { seal } from "./config";
import type { Proposals } from "./dialog-proposals";
import { clean, date, reply, type DialogTurn } from "./dialog-turn";
import type { Reply } from "./messages";

// The task-only assistant for chats outside the conversational pilot.
export async function taskIntent(turn: DialogTurn, cards: Proposals, intent: Intent): Promise<Reply | null> {
  const { client, config, job, auth, msg, reads, lease, propose } = turn;
  async function clarify(text: string) {
    await client.rpc("wa_clarify", { ...lease, sealed: seal(config, "question:" + job.event_key, msg.part ? JSON.stringify(msg.part) : msg.text) });
    return reply(text);
  }
  const { action, match, title, due, from, through, clearDue } = intent;
  if (clearDue && (due !== null || action !== "update")) return clarify("Welche Frist möchtest du entfernen?");
  if (action === "clarify") return clarify("Welche Aufgabe meinst du und was soll ich damit machen?");
  if (action !== "list" && !propose) return reply("Bitte erlaube in Ordilo zuerst Vorschläge für Aufgaben.");
  let id: string | undefined;
  if (action !== "create") {
    if (!auth.scopes.includes("tasks.read")) return reply("Bitte erlaube in Ordilo das Lesen von Aufgaben.");
    if (action !== "list" && !match?.trim()) return clarify("Wie heißt die Aufgabe?");
    const result = await reads.list({ status: "open", limit: 100, from: from ?? undefined, through: through ?? undefined });
    if (result.error) return reply("Ich konnte die Aufgaben nicht lesen. Bitte prüfe die Verbindung und das Datum.");
    const tasks = taskSummarySchema.array().parse(result.tasks)
      .filter(t => !match || t.title.toLowerCase().includes(match.trim().toLowerCase()));
    const lines = tasks.slice(0, 8).map(t => "• " + clean(t.title) + date(t.due_date));
    if (tasks.length > 8 || result.nextOffset) lines.push("Bitte grenze das Datum weiter ein.");
    if (action === "list") return reply(lines.join("\n") || "Keine passenden offenen Aufgaben gefunden.");
    if (tasks.length !== 1 || result.nextOffset) {
      return clarify(["Welche Aufgabe meinst du? Nenne bitte den genauen Titel oder das bisherige Datum.", ...lines].join("\n"));
    }
    id = tasks[0].id;
  }
  const values = { ...(title !== null && { title }), ...((due !== null || clearDue) && { due_date: due }) };
  const command = externalTaskWriteSchema.safeParse({
    action: "tasks." + action, ...(id && { id }), ...(action !== "complete" && { values }),
  });
  if (!command.success) return clarify("Welchen Titel oder welches Datum soll ich verwenden?");
  return cards.prepare(command.data);
}
