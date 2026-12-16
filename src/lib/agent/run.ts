import "server-only";
import { z } from "zod";
import { externalTaskWriteSchema } from "@ordilo/action-contract";
import { taskTools, displayTitle, displayDate, type TaskReads } from "./tasks";
import { taskCapabilities } from "./capabilities";
import { taskIntent, turnResult, type AgentTurnResult, type Intent } from "./contracts";

export type TurnInput = {
  text: string;
  received: string;
  previous?: string;
  part?: Intent;
  scopes: readonly string[];
};
export type AgentServices = TaskReads & {
  plan: (input: Pick<TurnInput, "text" | "received" | "previous">) => Promise<unknown>;
};

export class PlanningError extends Error {}

export async function runAgentTurn(input: TurnInput, services: AgentServices): Promise<AgentTurnResult> {
  const { text, received, previous, part } = input;
  let requests: Intent[];
  try {
    requests = z.array(taskIntent).parse(part ? [part] : await services.plan({ text, received, previous }));
  } catch {
    throw new PlanningError("Invalid task plan");
  }
  if (!requests.length || requests.length > 5) {
    return { kind: "unsupported", text: "Bitte schick höchstens fünf Wünsche auf einmal." };
  }
  if (requests.length > 1) return turnResult.parse({ kind: "split", requests });
  return turnResult.parse(await resolve(requests[0], taskCapabilities(input.scopes), services));
}

const clarify = (text: string) => ({ kind: "clarify" as const, text });
const reply = (text: string) => ({ kind: "answer" as const, text });

async function resolve(intent: Intent, capabilities: ReturnType<typeof taskCapabilities>, services: AgentServices) {
  const { action, match, title, due, from, through, clearDue } = intent;
  if (clearDue && (due !== null || action !== "update")) return clarify("Welche Frist möchtest du entfernen?");
  if (action === "clarify") return clarify("Welche Aufgabe meinst du und was soll ich damit machen?");
  if (action !== "create" && !capabilities.read) return reply("Bitte erlaube in Ordilo das Lesen von Aufgaben.");
  if (action !== "list" && !capabilities[action]) return reply("Bitte erlaube in Ordilo zuerst Vorschläge für Aufgaben.");
  let id: string | undefined;
  if (action !== "create") {
    if (action !== "list" && !match?.trim()) return clarify("Wie heißt die Aufgabe?");
    const tools = taskTools(services, capabilities.read);
    const filter = { match, from, through };
    const result = await tools.search(filter, action !== "list");
    if (!result) return reply("Ich konnte die Aufgaben nicht lesen. Bitte prüfe die Verbindung und das Datum.");
    const refs = { ...result, filter };
    const lines = result.visible.map((task, index) => (index + 1) + ". " + displayTitle(task.title) +
      (task.due_date ? " · " + displayDate(task.due_date) : ""));
    if (result.more) lines.push("Es gibt weitere Aufgaben. Bitte grenze das Datum ein.");
    if (action === "list") return { ...reply(lines.join("\n") || "Keine passenden offenen Aufgaben gefunden."), refs };
    if (result.visible.length !== 1 || result.more) {
      return { ...clarify(["Welche Aufgabe meinst du? Nenne bitte den genauen Titel oder das bisherige Datum.", ...lines].join("\n")), refs };
    }
    const selected = await tools.current(result.visible[0]);
    if (!selected) return clarify("Bitte prüfe die Aufgabe noch einmal. Sie könnte sich geändert haben.");
    id = selected.id;
  }
  const values = { ...(title !== null && { title }), ...((due !== null || clearDue) && { due_date: due }) };
  const command = externalTaskWriteSchema.safeParse({
    action: "tasks." + action, ...(id && { id }), ...(action !== "complete" && { values }),
  });
  return command.success ? { kind: "propose", command: command.data } : clarify("Welchen Titel oder welches Datum soll ich verwenden?");
}
