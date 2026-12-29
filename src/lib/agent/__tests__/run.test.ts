import { afterEach, expect, it, vi } from "vitest";
import { day, received } from "@/lib/ai/evals/agent-dialog";
import { calendarReadEnabled, calendarWriteFeatureEnabled, cardTranslationEnabled, conversationalPilot, learningFeatureEnabled, messageFragmentsEnabled, webSearchEnabled, whatsappPilot } from "../capabilities";
import { turnResult } from "../contracts";
import { PlanningError, runAgentTurn } from "../run";

afterEach(() => { vi.unstubAllEnvs(); });

it("enables all WhatsApp agent features by default and respects kill-switches and allowlists", () => {
  expect(whatsappPilot(day[0].id)).toBe(true);
  expect(conversationalPilot(day[0].id, "49123456789")).toBe(true);
  expect(learningFeatureEnabled(day[0].id)).toBe(true);
  expect(webSearchEnabled()).toBe(true);
  expect(calendarReadEnabled(day[0].id)).toBe(true);
  expect(calendarWriteFeatureEnabled(day[0].id)).toBe(true);

  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "0");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", day[0].id);
  expect(whatsappPilot(day[0].id)).toBe(false);
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  expect(whatsappPilot(day[0].id)).toBe(true);
  expect(whatsappPilot(day[1].id)).toBe(false);
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", "*");
  expect(whatsappPilot(day[0].id)).toBe(true);
  vi.stubEnv("ORDILO_AGENT_WEB", "0");
  expect(webSearchEnabled()).toBe(false);
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "0");
  expect(calendarReadEnabled(day[0].id)).toBe(false);
  expect(calendarWriteFeatureEnabled(day[0].id)).toBe(false);
});

it.each([
  ["ORDILO_TRANSLATE_CARDS", cardTranslationEnabled],
  ["ORDILO_WHATSAPP_FRAGMENTS", messageFragmentsEnabled],
] as const)("only turns off %s with 0", (name, enabled) => {
  vi.stubEnv(name, undefined);
  expect(enabled()).toBe(true);
  vi.stubEnv(name, "");
  expect(enabled()).toBe(true);
  vi.stubEnv(name, "0");
  expect(enabled()).toBe(false);
});

it.each(["confirm", "execute", "tasks.dismiss", "tasks.reopen"])("refuses model operation %s", async action => {
  const list = vi.fn();
  expect(turnResult.safeParse({ kind: action }).success).toBe(false);
  await expect(runAgentTurn({ received, text: "Test", scopes: ["tasks.propose"] },
    { plan: async () => [{ action }], get: vi.fn(), list })).rejects.toBeInstanceOf(PlanningError);
  expect(list).not.toHaveBeenCalled();
});

it.each(["mine", "unassigned"] as const)("limits task results and references to %s", async ownership => {
  const request = { action: "list", ownership, match: null, title: null, from: null, through: null, due: null, clearDue: false };
  const filterTasks = vi.fn(async () => new Set([day[1].id]));
  const result = await runAgentTurn({ received, text: "Aufgaben nach Zuständigkeit", scopes: ["tasks.read"] }, {
    plan: async () => [request], get: vi.fn(), list: async () => ({ tasks: day, nextOffset: null }), filterTasks,
  });
  expect(filterTasks).toHaveBeenCalledWith(day.map(task => task.id), ownership);
  expect(result).toMatchObject({ kind: "answer", refs: { visible: [day[1]], filter: { ownership } } });
  expect(JSON.stringify(result)).not.toContain(day[0].title);
});

it("does not mistake an unavailable assignment lookup for unassigned tasks", async () => {
  const result = await runAgentTurn({ received, text: "Was ist noch nicht verteilt?", scopes: ["tasks.read"] }, {
    plan: async () => [{ action: "list", ownership: "unassigned", match: null, title: null, from: null, through: null, due: null, clearDue: false }],
    get: vi.fn(), list: async () => ({ tasks: day, nextOffset: null }), filterTasks: async () => null,
  });
  expect(result).toMatchObject({ kind: "answer", text: expect.stringContaining("nicht lesen") });
  expect(result).not.toHaveProperty("refs");
});

it.each(["mine", "unassigned"] as const)("names the %s scope for single and empty day results", async ownership => {
  const request = { action: "list", ownership, match: null, title: null, from: day[0].due_date, through: day[0].due_date, due: null, clearDue: false };
  for (const ids of [[], [day[0].id]]) {
    const result = await runAgentTurn({ received, text: "Zuständigkeit morgen", scopes: ["tasks.read"] }, {
      plan: async () => [request], get: vi.fn(), list: async () => ({ tasks: day, nextOffset: null }), filterTasks: async () => new Set(ids),
    });
    expect(result).toMatchObject({ text: expect.stringContaining(ownership === "mine" ? "für dich" : "ohne Zuständigkeit") });
  }
});

it.each(["undated","dated"] as const)("keeps %s results and signed references aligned", async dueFilter => {
  const tasks = [{...day[0],due_date:null}, {...day[1],due_date:"2026-03-20"}];
  const result = await runAgentTurn({ received, text: "Aufgaben", scopes: ["tasks.read"] }, {
    plan: async () => [{ action:"list", dueFilter, match:null, title:null, from:null, through:null, due:null, clearDue:false }],
    get: vi.fn(), list: async () => ({tasks,nextOffset:null}),
  });
  expect(result).toMatchObject({kind:"answer",refs:{visible:[tasks[dueFilter === "dated" ? 1 : 0]],filter:{dueFilter}}});
});

it("counts beyond the display limit without exposing hidden tasks as positional targets", async () => {
  const tasks = Array.from({length:12},(_,i)=>({...day[0],id:crypto.randomUUID(),title:"Private "+i}));
  const result = await runAgentTurn({ received, text:"Anzahl?", scopes:["tasks.read"] }, {
    plan:async()=>[{action:"list",tone:"count",match:null,title:null,from:null,through:null,due:null,clearDue:false}],
    get:vi.fn(),list:async()=>({tasks,nextOffset:null}),
  });
  expect(result).toMatchObject({kind:"answer",text:expect.stringContaining("12"),refs:{visible:[],countedTasks:12}});
  expect(JSON.stringify(result)).not.toContain("Private");
});

it.each([
  ["Hallo!", "Hey, schön von dir zu hören."],
  ["شكرا!", "على الرحب والسعة."],
  ["Merci, j’avais besoin de le dire.", "Je t’écoute."],
])("starts from the model's read-only reply even for a familiar greeting · %s", async (text, answer) => {
  const plan = vi.fn(async () => ({kind:"courtesy", text:answer}));
  const services = { plan, list:vi.fn(), get:vi.fn() };
  const result = await runAgentTurn({ received, text, scopes:["tasks.read","tasks.propose"] }, services);
  expect(plan).toHaveBeenCalledOnce();
  expect(result).toEqual({kind:"answer", text:answer});
  expect(services.list).not.toHaveBeenCalled();
  expect(services.get).not.toHaveBeenCalled();
});

it("rejects links or actions smuggled inside a task courtesy", async () => {
  for (const extra of [{ action: "complete" }, { text: "https://example.org/" }, { text: " " }]) {
    const plan = async () => ({kind:"courtesy", text:"Hello", ...extra});
    await expect(runAgentTurn({ received, text:"👋", scopes:["tasks.propose"] },
      {plan, list:vi.fn(), get:vi.fn()})).rejects.toBeInstanceOf(PlanningError);
  }
});
