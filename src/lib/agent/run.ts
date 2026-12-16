import "server-only";
import { z } from "zod";
import { externalTaskWriteSchema } from "@ordilo/action-contract";
import { taskTools, type TaskReads } from "./tasks";
import { smallTalk, directReply, renderList } from "./replies";
import { taskCapabilities } from "./capabilities";
import { plannedIntent, turnResult, type AgentTurnResult, type Intent } from "./contracts";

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
  const early = !input.part && directReply(input.text);
  if (early) return reply(early);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = Date.now() + 20_000;
  const check = () => { if (Date.now() >= deadline) throw new PlanningError("Timeout"); };
  try {
    return await Promise.race([processTurn(input, {
      plan: services.plan,
      get: args => { check(); return services.get(args); },
      list: args => { check(); return services.list(args); },
    }), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new PlanningError("Timeout")), 20_000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function processTurn(input: TurnInput, services: AgentServices): Promise<AgentTurnResult> {
  const { text, received, previous, part } = input;
  let requests: Intent[];
  try {
    requests = z.array(plannedIntent).parse(part ? [part] : await services.plan({ text, received, previous }));
  } catch {
    throw new PlanningError("Invalid task plan");
  }
  if (!requests.length || requests.length > 5) {
    return { kind: "unsupported", text: "Bitte schick höchstens fünf Wünsche auf einmal." };
  }
  if (requests.length > 1) return turnResult.parse({ kind: "split", requests });
  return turnResult.parse(await resolve(requests[0], taskCapabilities(input.scopes), services, received));
}

const clarify = (text: string) => ({ kind: "clarify" as const, text });
const reply = (text: string) => ({ kind: "answer" as const, text });

async function resolve(intent: Intent, capabilities: ReturnType<typeof taskCapabilities>, services: AgentServices, received: string) {
  if (intent.purpose === "priority") return clarify(smallTalk.priority);
  if (intent.purpose && intent.purpose !== "task") return reply(smallTalk[intent.purpose]);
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
    const list = renderList(refs, received, intent.tone);
    if (action === "list") return { ...reply(list), refs };
    if (result.visible.length !== 1 || result.more) {
      return { ...clarify(["Welche Aufgabe meinst du? Nenne bitte den genauen Titel oder das bisherige Datum.", list].join("\n")), refs };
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
