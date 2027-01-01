// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { conversation, day, fixtureTask, received, tomorrow } from "@/lib/ai/evals/agent-dialog";
import {storeContext} from "../context";
import { dialog } from "../dialog";
import { dialogTurn } from "../dialog-turn";
import { decideTask } from "../dialog-decision";
import { understand } from "../intent";
import { digest } from "../config";

vi.mock("@/lib/agent/plan", () => ({ planTurn: (actor: string, input: { received: string; text: string }) => understand(actor, input.received, input.text) }));
vi.mock("../intent", () => ({ understand: vi.fn() }));
vi.mock("@/lib/ai/consent", () => ({ hasAiDataSharingConsent: async () => true }));

const config = { phoneId: "123", number: "49123456789", version: "v27.0",
  access: "", verify: "", secret: "", key: randomBytes(32).toString("hex") };
const job = { id: 1, lease: randomUUID(), binding: randomUUID(), subject: digest(config, "sender", config.number),
  received_at: received, event_key: digest(config, "inbound", "message") };
const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read", "tasks.propose"] };
const list = { action: "list" as const, match: null, title: null, due: null,
  clearDue: false, from: tomorrow, through: tomorrow };
const rpc = vi.fn();
const client = { rpc } as unknown as Parameters<typeof dialog>[0];
const text = (value: string) => dialog(client, config, job, auth, { command: "text", to: config.number, text: value });
const calls = () => rpc.mock.calls.map(([name]) => name);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BILLING_ENTITLEMENTS_ENABLED", "0");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "0");
  vi.stubEnv("ORDILO_AGENT_LOOP", "0");
  rpc.mockImplementation(async (name, args) => {
    if (name === "wa_memory_read") return { data: { revision: null, sealed: null } };
    if (name === "wa_memory_save") return { data: true };
    if (name === "wa_revision_sources") return { data: [] };
    if (name === "wa_agent_context") return { data: null };
    if (name === "channel_tasks") return { data: { tasks: day, nextOffset: null } };
    if (name === "wa_prepare") return { data: { ...args.command, title: null, due: null, expires: "2026-12-16T12:10:00Z" } };
    if (name === "wa_decide") return { data: { state: args.decision === "confirm" ? "completed" : "rejected" } };
    if (["wa_reserve", "wa_clarify", "wa_split"].includes(name)) return { data: {} };
    throw new Error("Unexpected RPC " + name);
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it("lists only through the verified channel and never writes when reading", async () => {
  vi.mocked(understand).mockResolvedValue([list]);
  const reply = await text(conversation[0].text);
  expect(reply?.text).toBe("• Schulformular ausfüllen · 17.12.2026\n• TÜV buchen · 17.12.2026");
  expect(calls()).toEqual(["wa_reserve", "channel_tasks"]);
  expect(rpc.mock.calls[1][1]).toMatchObject({ binding: job.binding, digest: job.subject, operation: "tasks.list" });
});

it.each(["confirm", "reject"])("requires an authentic button for %s", async decision => {
  vi.mocked(understand).mockResolvedValue([{ ...list, action: "create", title: "Test", due: tomorrow }]);
  const proposal = await text("Erstelle Test für morgen");
  expect(calls()).toEqual(["wa_reserve", "wa_prepare"]);
  await text("Ja");
  const button = proposal!.buttons![decision === "confirm" ? 0 : 1].id;
  const click = { command: "button" as const, to: config.number, text: "", context: "sent", button };
  await dialog(client, config, job, auth, { ...click, button: button + "0" });
  expect(calls()).not.toContain("wa_decide");
  const result = await dialog(client, config, job, auth, click);
  expect(result?.text).toContain(decision === "confirm" ? "Gespeichert" : "Abgebrochen");
  expect(rpc.mock.calls.at(-1)?.[1]).toMatchObject({ decision, reply_to: digest(config, "sent", "sent") });
  expect(understand).toHaveBeenCalledTimes(1);
});

it("reserves and splits a multi-request once without executing it", async () => {
  vi.mocked(understand).mockResolvedValue([list, { ...list, action: "complete", match: "TÜV" }]);
  expect(await text("Was ist morgen? TÜV ist erledigt.")).toBeNull();
  expect(calls()).toEqual(["wa_reserve", "wa_split"]);
  expect(rpc.mock.calls[1][1].parts).toHaveLength(2);
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("TÜV");
});

it("uses the pilot for an allowed binding with one reservation and no model fallback", async () => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", job.binding);
  vi.mocked(understand).mockResolvedValue([{ ...list, action: "create", title: "Test", due: tomorrow }]);
  const proposal = await text("Test morgen");
  expect(proposal?.buttons?.[0].title).toBe("Anlegen");
  expect(calls()).toEqual(["wa_reserve", "wa_agent_context", "wa_revision_sources", "wa_prepare"]);
  vi.mocked(understand).mockRejectedValueOnce(new Error("offline"));
  expect((await text("Test"))?.text).toContain("später");
  expect(understand).toHaveBeenCalledTimes(2);
  expect(calls()).toEqual(["wa_reserve", "wa_agent_context", "wa_revision_sources", "wa_prepare", "wa_reserve", "wa_agent_context", "wa_revision_sources"]);
});

it("authenticates conversation snapshots against the entire access boundary", async () => {
  const { readContext, storeContext } = await import("../context");
  const refs = { visible: day, more: false, filter: { from: tomorrow, through: tomorrow, match: null } };
  const data = { source: job.event_key, sealed: storeContext(config, job.binding, job.event_key, auth, refs) };
  expect(readContext(config, job.binding, auth, data)).toEqual(refs);
  for (const change of [{ actor: randomUUID() }, { family: randomUUID() }, { scopes: ["tasks.read"] }]) {
    expect(readContext(config, job.binding, { ...auth, ...change }, data)).toBeUndefined();
  }
  expect(readContext(config, randomUUID(), auth, data)).toBeUndefined();
  expect(readContext(config, job.binding, auth, { ...data, source: randomUUID() })).toBeUndefined();
});

it("binds a post-commit assignee receipt to the authorized memory and directory revisions", async () => {
  const turn = dialogTurn(client, config, job, auth,
    { command: "button", to: config.number, text: "", context: "sent" },
    { unlinkedFileQuestion: false, transcribed: false });
  turn.msg.button = turn.button("confirm", job.event_key);
  turn.enabled = true;
  turn.conversational = true;
  const revision = randomUUID();
  const graphRevision = digest(config, "family-read", randomUUID());
  turn.getFamily = async () => ({ revision: graphRevision, graph: { actor: auth.actor, members: [], edges: [] } });
  turn.resolveTaskAssignees = async () => new Map([[day[1].id, "Ada"]]);
  rpc.mockImplementation(async name => {
    if (name === "wa_decide") return { data: { state: "completed", taskId: day[1].id } };
    if (name === "channel_tasks") return { data: { task: day[1] } };
    if (name === "wa_memory_read") return { data: { revision, sealed: null } };
    return { data: null };
  });
  const result = await decideTask(turn);
  expect(result).toMatchObject({ conversational: true, memoryRevision: revision, familyRevision: graphRevision });
  expect(result.text).toContain("Zuständig ist Ada.");
  expect(calls().filter(name => name === "wa_decide")).toHaveLength(1);
});

it.each(["open", "done", "unavailable", "no-read"])("checks the saved result after the button only (%s)", async status => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", job.binding);
  vi.mocked(understand).mockResolvedValue([{ ...list, action: "create", title: day[1].title, due: tomorrow }]);
  const proposal = await text("TÜV buchen morgen");
  expect(proposal?.text).toContain("auf die Liste setzen?");
  rpc.mockResolvedValueOnce({ data: { state: "completed", taskId: day[1].id } });
  if (status === "unavailable") rpc.mockRejectedValueOnce(new Error("offline"));
  else rpc.mockResolvedValueOnce({ data: { task: { ...day[1], status } } });
  const access = status === "no-read" ? { ...auth, scopes: ["tasks.propose"] } : auth;
  const result = await dialog(client, config, job, access, {
    command: "button", to: config.number, text: "", context: "sent", button: proposal!.buttons![0].id,
  });
  expect(result?.text).toContain(status === "done" ? "abgehakt" : status === "open" ? "TÜV buchen" : "gespeichert");
  expect(calls().filter(name => name === "wa_decide")).toHaveLength(1);
  expect(calls().includes("channel_tasks")).toBe(status !== "no-read");
});

it("rejects shared writes without interactive consent and binds private notes to one connection", async () => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", job.binding);
  expect((await text("Merk dir: Schulmappe im Flur"))?.text).toContain("nichts gespeichert");
  expect(calls()).toEqual([]);
  expect(await text("Privat: Schulmappe im Flur")).toBeNull();
  expect(calls()).toEqual(["wa_memory_read", "wa_memory_save"]);
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("Schulmappe");
  const data = { revision: randomUUID(), sealed: rpc.mock.calls[1][1].sealed_value };
  rpc.mockResolvedValueOnce({ data });
  const result = await text("Meine privaten Notizen");
  expect(result?.memoryRevision).toBe(data.revision);
  expect(result?.text).toContain("Schulmappe im Flur");
  rpc.mockResolvedValueOnce({ data });
  await expect(dialog(client, config, job, { ...auth, actor: randomUUID() },
    { command: "text", to: config.number, text: "Meine privaten Notizen" })).rejects.toThrow();
  expect(understand).not.toHaveBeenCalled();
});

function enableConversationPilot() {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", job.binding);
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", config.number);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
}

it("groups repeated prompts on resuming research without changing evidence positions or revision checks", async () => {
  enableConversationPilot();
  vi.stubEnv("ORDILO_AGENT_WEB", "1");
  const { keywordPrompt } = await import("@/lib/agent/research-plan");
  const assistant = await import("@/lib/agent/assistant");
  const run = vi.spyOn(assistant, "converse").mockResolvedValueOnce({ private: true, text: keywordPrompt });
  const revision = randomUUID(), context = randomUUID();
  rpc.mockResolvedValueOnce({ data: { revision, context_revision: context, sealed: null } });
  try {
    const reply = await dialog(client, config, { ...job, research_parent: 2 }, auth, {
      command: "text", to: config.number,
      text: "Recherchiere im Hintergrund: Turm am Markt; Turm am Hafen; Turm am Park",
      run: { revision, results: [keywordPrompt, "110 Meter"] },
    });
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ text: "Turm am Park", researchOnly: true }));
    expect(reply).toMatchObject({
      private: true, memoryRevision: revision, contextRevision: context,
      text: "2. 110 Meter\n\nZu den Punkten 1 und 3 – " + keywordPrompt,
    });
  } finally { run.mockRestore(); }
});

it("uses the preceding exchange to interpret a repeated greeting", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop")
    .mockResolvedValueOnce({ kind: "answer", text: "Hey!", language: "de", retention: "conversation" })
    .mockResolvedValueOnce({ kind: "answer", text: "Ich höre dich." });
  const first = await text("Hey");
  const sealed = storeContext(config, job.binding, job.event_key, auth, first!.refs!);
  const base = rpc.getMockImplementation()!;
  rpc.mockImplementation((name,args) => name === "wa_agent_context" ? {data:{source:job.event_key,sealed}} : base(name,args));
  await text("Hey");
  expect(run.mock.calls[1][1].conversation?.previous).toMatchObject({ question: "Hey", answer: "Hey!" });
  expect(calls().filter(name => name === "wa_reserve")).toHaveLength(2);
  expect(understand).not.toHaveBeenCalled();
});

async function offerStep(pending: string[] = []) {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop")
    .mockResolvedValueOnce({ kind:"answer", offer:true, language:"de", retention:"conversation",
      text:"Soll ich dir eine Sache von der Liste für heute raussuchen?" })
    .mockResolvedValue({ kind:"firstStep" });
  const offer = await text("Ich hab gerade den Überblick verloren.");
  expect(offer?.text).toBe("Soll ich dir eine Sache von der Liste für heute raussuchen?");
  expect(calls()).not.toContain("channel_tasks");
  const sealed = storeContext(config, job.binding, job.event_key, auth, offer!.refs!);
  const revision = randomUUID();
  rpc.mockClear().mockImplementation(async (name) => {
    if (name === "wa_reserve") return { data: {} };
    if (name === "wa_memory_read") return { data: { revision, sealed: null } };
    if (name === "wa_agent_context") return { data: { source: job.event_key, sealed } };
    if (name === "wa_revision_sources") return { data: pending };
    if (name === "channel_tasks")
      return {
        data: {
          tasks: [
            fixtureTask(1, "Wäsche", "2026-12-16"),
            fixtureTask(2, "Klavier um 12:45", "2026-12-16"),
            fixtureTask(3, "Lina um 14 Uhr abholen", "2026-12-16"),
          ],
          nextOffset: null,
        },
      };
    throw Error("Unexpected RPC " + name);
  });
  return { revision, run };
}

it.each(["Ja", "Okay!", "Ja, bitte.", "Nur den ersten Schritt bitte."])(
  "answers %s after the semantic offer with just one live task",
  async (value) => {
    const { revision } = await offerStep();
    const result = await text(value);
    expect(result).toMatchObject({
      private: true,
      conversational: true,
      memoryRevision: revision,
      text: "Lina um 14 Uhr abholen.",
    });
    expect(result?.refs?.visible).toEqual([fixtureTask(3, "Lina um 14 Uhr abholen", "2026-12-16")]);
    expect(result?.refs?.more).toBe(true);
    expect(rpc.mock.calls.filter(([name]) => name === "channel_tasks")).toEqual([
      [
        "channel_tasks",
        expect.objectContaining({
          operation: "tasks.list",
          input: expect.objectContaining({ from: "2026-12-16", through: "2026-12-16", status: "open" }),
        }),
      ],
    ]);
    expect(understand).not.toHaveBeenCalled();
  },
);
it.each(["Nein", "Lieber nicht", "Ich wollte das nur loswerden."])(
  "respects %s without more work",
  async (value) => {
    const { run } = await offerStep();
    run.mockResolvedValueOnce({ kind:"answer", text:"Alles gut." });
    expect((await text(value))?.text).toBe("Alles gut.");
    expect(calls()).not.toContain("channel_tasks");
  },
);
it("never treats a new pending proposal as an acceptance", async () => {
  const { run } = await offerStep(["pending"]);
  await text("Ja");
  expect(run.mock.calls.at(-1)?.[1].conversation?.firstStepOffered).toBe(false);
  expect(calls()).not.toContain("channel_tasks");
});
it("does not apply an offer to a different Berlin day or quoted message", async () => {
  const { run } = await offerStep();
  const msg = { command: "text" as const, to: config.number, text: "Ja" };
  await dialog(client, config, { ...job, received_at: "2026-12-16T23:01:00Z" }, auth, msg);
  expect(run.mock.calls.at(-1)?.[1].conversation?.firstStepOffered).toBe(false);
  await dialog(client, config, job, auth, { ...msg, context: "quote" });
  expect(calls()).not.toContain("channel_tasks");
});
it.each(["OK", "Nein", "abbrechen", "أكيد", "🤔"])(
  "interprets %s in conversation even if there is no previous turn",
  async (value) => {
    enableConversationPilot();
    const loop = await import("@/lib/agent/loop");
    const run = vi.spyOn(loop, "runLoop").mockResolvedValue({
      kind: "answer", text: "¿A qué te refieres?", retention: "conversation", language: "es",
    });
    try {
      expect(await text(value)).toMatchObject({ text: "¿A qué te refieres?", personalLookup: true });
      expect(run).toHaveBeenCalledWith(auth.actor, expect.objectContaining({
        conversation: expect.objectContaining({ current: value, pending: false }),
      }));
      expect(calls()).not.toContain("wa_decide");
      expect(calls()).not.toContain("wa_prepare");
    } finally { run.mockRestore(); }
  },
);
it("puts pending context into the interpretation without treating a typed reply as a click", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "answer", text: "Alles klar, dann fangen wir mit heute an." });
  const sealed = storeContext(config, job.binding, job.event_key, auth, {
    visible: [], more: false, filter: { match: null, from: null, through: null },
    exchange: { question: "Ich hab den Überblick verloren", answer: "Sollen wir mit heute anfangen?", revision: null, received },
  });
  try {
    // No pending proposal + conversational exchange -> routes to converse()
    rpc.mockImplementation(async (name) => {
      if (name === "wa_reserve") return { data: {} };
      if (name === "wa_memory_read") return { data: { revision: null, sealed: null } };
      if (name === "wa_agent_context") return { data: { source: job.event_key, sealed } };
      if (name === "wa_revision_sources") return { data: [] };
      throw new Error("Unexpected RPC " + name);
    });
    expect((await text("Ja"))?.text).toBe("Alles klar, dann fangen wir mit heute an.");
    expect(run).toHaveBeenCalledOnce();

    // The same message has a different meaning when there is a pending proposal.
    run.mockResolvedValueOnce({ kind: "answer", text: "Bitte nutze den Button unter dem Vorschlag." });
    rpc.mockImplementation(async (name) => {
      if (name === "wa_reserve") return { data: {} };
      if (name === "wa_memory_read") return { data: { revision: null, sealed: null } };
      if (name === "wa_agent_context") return { data: { source: job.event_key, sealed } };
      if (name === "wa_revision_sources") return { data: ["pending-proposal"] };
      throw new Error("Unexpected RPC " + name);
    });
    expect((await text("Ja"))?.text).toContain("Button");
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls.at(-1)?.[1].conversation?.pending).toBe(true);
    expect(calls()).not.toContain("wa_decide");
    expect(calls()).not.toContain("wa_prepare");
  } finally { run.mockRestore(); }
});

it("keeps the language and permission ceiling on each sealed task without another interpretation", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const { inbound } = await import("../messages");
  const { open } = await import("../config");
  const controls = await import("@/lib/agent/card-copy");
  const fallback = await controls.cardCopy("task", "de");
  const copy = vi.spyOn(controls, "cardCopy").mockResolvedValue(fallback);
  const access = { language:"pt-BR", propose:true };
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind:"tasks", access });
  const commands = ["Ligar", "Escrever"].map(title => ({
    ...list, action:"create" as const, title, due:tomorrow, from:null, through:null,
  }));
  vi.mocked(understand).mockResolvedValueOnce(commands);
  try {
    await dialog(client, config, job, auth, { command:"text", text:"Ligar\ne escrever", to:config.number, fragmentCount:2 });
    const children = rpc.mock.calls.find(([k]) => k === "wa_split")?.[1].parts;
    expect(children).toHaveLength(2);
    for (const {key,payload} of children) {
      const child = inbound.parse(open(config, "inbox:" + key, payload));
      expect(child).toMatchObject({ partAccess:access, fragmentCount:2 });
      const next = { ...job, event_key:key };
      const card = await dialog(client, config, next, auth, child);
      expect(card?.buttons).toHaveLength(2);
      await dialog(client, config, next, { ...auth, scopes:["tasks.read"] }, child);
      await dialog(client, config, next, auth, { ...child, partAccess:{...access, propose:false} });
    }
    expect(calls().filter(name => name === "wa_prepare")).toHaveLength(2);
    expect(copy.mock.calls).toEqual([["task","pt-BR",auth.actor],["task","pt-BR",auth.actor]]);
    expect(run).toHaveBeenCalledOnce();
    expect(understand).toHaveBeenCalledOnce();
  } finally { copy.mockRestore(); run.mockRestore(); }
});

it.each([true, false])("resolves the retained assignee on a revised preview, available=%s", async available => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const controls = await import("@/lib/agent/card-copy");
  const family = await import("../family");
  const id = randomUUID();
  const graph = { actor:auth.actor, edges:[], members:[
    { id, name:"Sol", linked_user_id:null, birthdate:null },
  ] };
  const loaded = vi.spyOn(family,"loadFamily").mockResolvedValue(available ? { graph, revision:"a".repeat(64) } : undefined);
  const fallback = await controls.cardCopy("task", "de");
  const copy = vi.spyOn(controls, "cardCopy").mockResolvedValue({
    locale:"es", labels:{ ...fallback.labels, create:"Crear", owner:"Para {name}" },
  });
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind:"tasks", access:{ language:"es", propose:true } });
  const revision = {
    ...list, action:"update", purpose:"revision", due:tomorrow, from:null, through:null,
  } satisfies import("@/lib/agent/contracts").Intent;
  vi.mocked(understand).mockResolvedValueOnce([revision]);
  rpc.mockImplementation(async (name,args) => {
    if (name === "wa_reserve") return { data:{} };
    if (name === "wa_memory_read") return { data:{ revision:null, sealed:null } };
    if (name === "wa_agent_context") return { data:null };
    if (name === "wa_revision_sources") return { data:["draft"] };
    if (name === "wa_revise") return { data:{ action:"tasks.create", title:null, due:null,
      values:{ title:"Comprar pan", assigned_to:id, ...args.patch }, expires:"2026-12-16T12:10:00Z" } };
    throw Error(name);
  });
  try {
    const card = await text("Mejor para mañana, porfa");
    expect(calls()).toContain("wa_revise");
    if (available) {
      expect(card?.text).toContain("Para Sol");
      expect(card?.buttons?.[0].title).toBe("Crear");
      expect(copy.mock.calls).toEqual([["task","es",auth.actor]]);
    } else {
      expect(card?.buttons).toBeUndefined();
      expect(copy).not.toHaveBeenCalled();
    }
    expect(calls()).not.toContain("wa_decide");
  } finally { loaded.mockRestore(); copy.mockRestore(); run.mockRestore(); }
});

it("binds task controls to the verified locale and never translates a button tap", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const controls = await import("@/lib/agent/card-copy");
  const fallback = await controls.cardCopy("task", "de");
  const ui = { locale: "es", labels: { ...fallback.labels, addTask: "¿Creo esta tarea?",
    create: "Crear", cancel: "Descartar", saved: "Guardado." } };
  const labels = vi.spyOn(controls, "cardCopy").mockResolvedValue(ui);
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({
    kind: "tasks", access: { language: "es", propose: true },
  });
  vi.mocked(understand).mockResolvedValueOnce([{ ...list, action: "create", title: "Llamar a Sol", due: tomorrow }]);
  try {
    const card = await text("Ponme llamar a Sol para mañana");
    expect(card?.text).toContain(ui.labels.addTask);
    expect(card?.text).toContain("Llamar a Sol");
    expect(card?.buttons?.map(b => b.title)).toEqual(["Crear","Descartar"]);
    const id = card!.buttons![0].id;
    const click = (button:string) => dialog(client, config, job, auth,
      { command:"button", text:"", to:config.number, context:"quoted", button });
    await click(id.replace(":es:",":it:"));
    expect(calls()).not.toContain("wa_decide");
    expect(await click(id)).toMatchObject({text:ui.labels.saved});
    expect(labels.mock.calls).toEqual([["task","es",auth.actor],["task","es"]]);
  } finally { labels.mockRestore(); run.mockRestore(); }
});

it.each([false, true])("carries proposal permission %s across the task handoff", async propose => {
  vi.stubEnv("ORDILO_TRANSLATE_CARDS","0");
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({
    kind: "tasks", access: { language: "pt", propose },
  });
  vi.mocked(understand).mockResolvedValueOnce([{ ...list, action: "create", title: "Ler", due: tomorrow }]);
  try {
    await text("Quanto à leitura de amanhã…");
    expect(calls().includes("wa_prepare")).toBe(propose);
    expect(calls()).not.toContain("wa_decide");
    expect(calls()).not.toContain("wa_split");
  } finally { run.mockRestore(); }
});

it.each([undefined, true] as const)("stores no context or child request when the lookup is one-off: %s", async once => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({
    kind: "tasks", access: { language: "de", propose: false }, once,
  });
  vi.mocked(understand).mockResolvedValueOnce([list]).mockResolvedValueOnce([list, { ...list, from: null, through: null }]);
  try {
    const answer = await text("Was steht morgen an? Speicher diese Frage nicht.");
    expect(answer?.text).toContain(day[1].title);
    expect(Boolean(answer?.refs)).toBe(!once);
    expect(Boolean(answer?.personalLookup)).toBe(!!once);
    const both = await text("Was steht morgen an und was sonst? Speicher diese Frage nicht.");
    expect(calls().includes("wa_split")).toBe(!once);
    if (once) expect(both?.text).toContain("nacheinander");
  } finally { run.mockRestore(); }
});

it("only runs a conversation for the bound recipient after the normal reservation", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "answer", text: "Was beschäftigt dich?" });
  try {
    expect((await text("Hey, hast du kurz Zeit?"))?.text).toBe("Was beschäftigt dich?");
    expect(calls()).toEqual(["wa_reserve", "wa_agent_context", "wa_revision_sources", "wa_memory_read"]);
    vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", "49123456780");
    await text("Hey, hast du kurz Zeit?");
    expect(run).toHaveBeenCalledOnce();
    expect(calls()).not.toContain("wa_decide");
  } finally { run.mockRestore(); }
});

it.each(["Paket holen", "Paket um 16 Uhr holen", "Paket um 15:00 holen"])("checks split task time before preparing %s", async title => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", job.binding);
  const result = await dialog(client, config, job, auth, {
    command: "text", to: config.number, text: "Was steht morgen an? Aufgabe erstellen, morgen Paket um 15 Uhr holen.",
    part: { ...list, action: "create", title, due: tomorrow, from: null, through: null },
  });
  expect(calls().includes("wa_prepare")).toBe(title.includes("15:00"));
  if (!title.includes("15:00")) expect(result?.text).toContain("Uhrzeit");
});

it("asks about the reminder instead of denying support after a split", async () => {
  enableConversationPilot();
  const result = await dialog(client, config, job, auth, {
    command: "text", to: config.number, text: "Was steht an? Erinnere mich daran um 15 Uhr.",
    part: { ...list, action: "clarify", purpose: "clock" },
  });
  expect(result?.text).toContain("Woran und wann");
  expect(calls()).not.toContain("wa_remind");
});

it("retains the speaker's correction across an ambiguous draft edit without reusing the generated task", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "tasks", access: { language: "de", propose: true } });
  const first = "Ich bringe diesmal Limo zur Feier mit.";
  const next = "Stattdessen bringe ich Apfelschorle.";
  const title = "Vom Planer vorgeschlagener Aufgabentitel";
  const revision = { ...list, action: "update", purpose: "revision", title: "Apfelschorle", match: "Limo" } as const;
  const base = rpc.getMockImplementation()!;
  vi.mocked(understand).mockResolvedValueOnce([{ ...list, action: "create", title, from: null, through: null }])
    .mockResolvedValueOnce([revision]);
  try {
    const preview = await text(first);
    const sealed = storeContext(config, job.binding, "draft", auth, preview!.refs!);
    rpc.mockImplementation((name, args) => name === "wa_agent_context" ? { data: { source: "draft", sealed } } :
      name === "wa_revision_sources" ? { data: ["draft"] } : base(name, args));
    const result = await text(next);
    expect(result?.refs?.interrupted).toMatchObject({ question: next, earlier: [{ text: first }], answer: "" });
    expect(JSON.stringify(result?.refs)).not.toContain(title);
    expect(JSON.stringify(run.mock.lastCall?.[1].conversation)).not.toContain(title);
    expect(calls()).not.toContain("wa_decide");
    expect(calls()).not.toContain("wa_revise");
  } finally { run.mockRestore(); }
});

it("reads and previews from meaning without splitting a social aside", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop")
    .mockResolvedValueOnce({kind:"tasks", access:{language:"de",propose:false}})
    .mockResolvedValueOnce({kind:"tasks", access:{language:"de",propose:true}});
  const thanks = { ...list, action: "clarify" as const, purpose: "thanks", from: null, through: null };
  vi.mocked(understand).mockResolvedValueOnce([list])
    .mockResolvedValueOnce([{...list,action:"create",title:"Paket abholen",from:null,through:null},thanks]);
  try {
    await text("Zeig mir bitte die offenen Aufgaben. Danke!");
    expect(calls()).toContain("channel_tasks");
    expect(calls()).not.toContain("wa_prepare");
    await text("Leg mir eine Aufgabe an: Paket abholen. Danke!");
    expect(run).toHaveBeenCalledTimes(2);
    expect(understand).toHaveBeenCalledTimes(2);
    expect(calls()).toContain("wa_prepare");
    expect(calls()).not.toContain("wa_split");
    expect(calls()).not.toContain("wa_decide");
  } finally { run.mockRestore(); }
});

it.each([["last"], ["other"], ["last", "other"]] as string[][])(
  "retimes only a unique matching proposal without a WhatsApp quote (%s)", async (...sources: string[]) => {
    enableConversationPilot();
    const { storeContext } = await import("../context");
    const sealed = storeContext(config, job.binding, "last", auth, {
      draftTitle: "Paket um 15 Uhr holen", visible: [], more: false, filter: { match: null, from: null, through: null },
    });
    rpc.mockImplementation(async (name, args) => {
      if (name === "wa_reserve") return { data: {} };
      if (name === "wa_memory_read") return { data: { revision: null, sealed: null } };
      if (name === "wa_agent_context") return { data: { source: "last", sealed } };
      if (name === "wa_revision_sources") return { data: sources };
      if (name === "wa_revise") return { data: { action: "tasks.create", values: args.patch,
        title: null, due: null, expires: "2026-12-16T12:10:00Z" } };
      throw new Error("Unexpected RPC " + name);
    });
    const loop = await import("@/lib/agent/loop");
    const run = vi.spyOn(loop, "runLoop").mockResolvedValue(
      sources.length === 1 && sources[0] === "last"
        ? { kind: "draftTiming", timing: { day: null, time: "15:30", halfDayMissing: false, resumes: false }, language: "de" }
        : { kind: "answer", text: "Welchen Vorschlag meinst du?" });
    const answer = await text("Ach nee, 15:30 Uhr").finally(() => run.mockRestore());
    if (sources.length === 1 && sources[0] === "last") {
      expect(answer?.text).toContain("Paket um 15:30 Uhr holen");
      expect(answer?.buttons?.[0].title).toBe("Anlegen");
    } else expect(calls()).not.toContain("wa_revise");
    expect(calls()).not.toContain("wa_decide");
  });

it("resumes a single live draft after an interruption through the authorized quote path", async () => {
  enableConversationPilot();
  const { storeContext } = await import("../context");
  const sealed = storeContext(config, job.binding, "draft", auth, {
    draftTitle: "Hanna um 15 Uhr abholen", visible: [], more: false, filter: { match: null, from: null, through: null },
  });
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { sent_digest: "receipt" } }) };
  const backend = { rpc, from: () => query } as unknown as typeof client;
  rpc.mockImplementation(async (name,args) => {
    if (name === "wa_reserve") return { data: {} };
    if (name === "wa_memory_read") return { data: { revision: null, sealed: null } };
    if (name === "wa_agent_context") return { data: args.reply_to === "receipt" ? { source: "draft", sealed } : null };
    if (name === "wa_revision_sources") return { data: ["draft"] };
    if (name === "wa_revise") return { data: { action: "tasks.create", values: args.patch,
      title: null, due: null, expires: "2026-12-16T12:10:00Z" } };
    throw Error(name);
  });
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "draftTiming", language: "de",
    timing: { day: null, time: "03:30", halfDayMissing: true, resumes: true } });
  const answer = await dialog(backend,config,job,auth,{ command: "text", to: config.number, text: "Zurück zur Aufgabe, doch um halb vier" })
    .finally(() => run.mockRestore());
  expect(answer?.text).toContain("Hanna um 15:30 Uhr abholen");
  expect(calls()).not.toContain("wa_decide");
  expect(answer?.buttons?.[0].title).toBe("Anlegen");
});

it.each([
  "Aufgabe für heute, um 15 Uhr das Paket holen. Danke!",
  "Kannst du eine Aufgabe für mich einstellen, dass ich Hanna heute um 15 Uhr hole?",
  "Nur eine Sache bitte.",
  "Was steht morgen an?",
  "Wie sieht die nächste Woche aus?",
  "Plane meinen Tag für morgen",
  "Ja, bitte lösche das",
  "Ich habe den Überblick verloren und brauche dringend Hilfe",
  "Welche Aufgabe soll ich heute zuerst machen?",
  "Dekliniere den Satz „Aufgabe erstellen um 15 Uhr“.",
  "Erinnere mich in 15 Minuten an den Brief",
  "ممكن تشرح لي كيف أقول هذا بالإنجليزي؟",
])("keeps the meaning of %s under semantic control", async value => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind:"answer", text:"Was davon meinst du?" });
  try {
    expect((await text(value))?.text).toBe("Was davon meinst du?");
    expect(run.mock.calls[0][1].conversation?.current).toBe(value);
    expect(understand).not.toHaveBeenCalled();
    expect(calls()).not.toContain("wa_prepare");
    expect(calls()).not.toContain("wa_remind");
  } finally { run.mockRestore(); }
});

it("never guesses which task to undo", async () => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", job.binding);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", config.number);
  expect((await text("Rückgängig"))?.text).toContain("ursprünglichen");
  expect(calls()).not.toContain("wa_undo_update");
});

it("keeps a casual plan across thanks and an unrelated exchange without an explicit save", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop,"runLoop")
    .mockResolvedValueOnce({kind:"answer", text:"Klingt gut."})
    .mockResolvedValueOnce({kind:"answer", text:"Gerne.", acknowledge:true})
    .mockResolvedValue({kind:"answer", text:"Sieben."});
  let prior: ReturnType<typeof storeContext> | undefined;
  const rpcImpl = rpc.getMockImplementation()!;
  rpc.mockImplementation((name,args) => name==="wa_agent_context" && prior ?
    {data:{source:job.event_key,sealed:prior}} : rpcImpl(name,args));
  try {
    for (const turn of ["Zum Treffen nehmen wir den Zug, die Uhrzeit ist offen.", "Danke!", "Wie viele Tage hat eine Woche?"]) {
      const result = await text(turn);
      prior = storeContext(config,job.binding,job.event_key,auth,result!.refs!);
    }
    await text("Was hatten wir nochmal offen?");
    expect(JSON.parse(run.mock.calls.at(-1)![1].message).earlier).toEqual([{text:"Zum Treffen nehmen wir den Zug, die Uhrzeit ist offen.",at:new Date(received).toISOString()}]);
    expect(calls()).not.toContain("wa_memory_save");
  } finally { run.mockRestore(); }
});

it.each([5, 31])("keeps only eligible user turns across a birthday lookup and thanks (%i minutes old)", async minutes => {
  enableConversationPilot();
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", job.binding);
  const revision = randomUUID();
  const at = new Date(Date.parse(received) - minutes * 60_000).toISOString();
  const familyFocus = { person: "romy", field: "birthday" as const, memory: revision, graph: "a".repeat(64),
    recent: [{ key: "b".repeat(64), depth: 0, at: Date.parse(received) - 60_000 }] };
  const question = "Wir fahren mit dem Zug, die Uhrzeit ist noch offen.";
  const source = digest(config, "inbound", "birthday");
  let sealed = storeContext(config, job.binding, source, auth, {
    visible: [], more: false, filter: { match: null, from: null, through: null }, familyFocus,
    exchange: { question, answer: "", received: at, revision, earlierOnly: true },
  });
  const base = rpc.getMockImplementation()!;
  rpc.mockImplementation((name, args) => {
    if (name === "wa_agent_context") return { data: { source, sealed } };
    if (name === "wa_memory_read") return { data: { revision, context_revision: revision, sealed: null } };
    return base(name, args);
  });
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({
    kind:"answer", text:"Avec plaisir !", acknowledge:true, language:"fr", retention:"conversation",
  });
  for (const thanks of ["Danke dir!", "Merci beaucoup", "شكرا"]) {
    const reply = await text(thanks);
    expect(run.mock.calls.at(-1)?.[1].conversation?.current).toBe(thanks);
    expect(reply).toMatchObject({text:"Avec plaisir !", personalLookup:true});
    expect(reply?.refs?.familyFocus).toEqual(familyFocus);
    if (minutes < 30) expect(reply?.refs?.exchange).toMatchObject({ question, received: at, earlierOnly: true, answer: "", revision });
    else expect(reply?.refs?.exchange).toBeUndefined();
    sealed = storeContext(config, job.binding, source, auth, reply!.refs!);
  }
  run.mockResolvedValueOnce({ kind:"answer", text:"Buena precisión.", keepDialogue:true, retention:"conversation" });
  expect((await text("Gracias, pero salimos el lunes."))?.refs?.familyFocus).toBeUndefined();
  run.mockResolvedValueOnce({ kind:"answer", text:"Bien sûr.", acknowledge:true, retention:"once" });
  expect((await text("Merci, oublie ça."))?.refs).toBeUndefined();
});

it("keeps the conversation window alive when background learning rotates revision without changing context_revision", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop,"runLoop").mockResolvedValue({kind:"answer", text:"Klingt gut."});
  const ctxRev = randomUUID();
  let memRev = randomUUID();
  let prior: ReturnType<typeof storeContext> | undefined;
  const rpcImpl = rpc.getMockImplementation()!;
  rpc.mockImplementation((name,args) => {
    if (name==="wa_memory_read") return {data:{revision:memRev,context_revision:ctxRev,sealed:null}};
    if (name==="wa_agent_context" && prior) return {data:{source:job.event_key,sealed:prior}};
    return rpcImpl(name,args);
  });
  try {
    const first = await text("Wir fahren morgen ans Meer.");
    prior = storeContext(config,job.binding,job.event_key,auth,first!.refs!);
    // Simulate background learning advancing revision while context_revision stays unchanged.
    memRev = randomUUID();
    await text("Wie wird das Wetter?");
    expect(JSON.parse(run.mock.calls.at(-1)![1].message).previous).toEqual({
      question:"Wir fahren morgen ans Meer.", answer:"Klingt gut.",
    });
  } finally { run.mockRestore(); }
});

it("routes a quoted plan through recall and rechecks the exact event and graph", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const family = await import("../family");
  const plans = await import("@/lib/agent/plan-search");
  const { seal } = await import("../config");
  const { memoryKey } = await import("../memory");
  const memberId = randomUUID(), revision = randomUUID();
  const graph = { actor: auth.actor, edges: [], members: [
    { id: memberId, name: "Sam", linked_user_id: auth.actor, birthdate: null },
  ] };
  const graphRevision = "a".repeat(64), event = "b".repeat(64);
  const loaded = vi.spyOn(family, "loadFamily").mockResolvedValue({ graph, revision: graphRevision });
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "recallPrivate",
    query: { subject: "previous", history: false, name: null, anchor: null } });
  const search = vi.spyOn(plans, "searchPlans").mockResolvedValue(undefined);
  const observed = new Date(Date.now() - 60000).toISOString();
  const sealed = seal(config, memoryKey(job.binding, auth), { version: 1, notes: [], plans: [
    { memberId, relationship: "self", since: observed, versions: [
      { event, observed, expires: new Date(Date.now() + 60000).toISOString(),
        topic: "Ausflug", statement: "Der Zug fährt um 12 Uhr.", source: "text" },
    ] },
  ] });
  const quote = storeContext(config, job.binding, job.event_key, auth, {
    visible: [], more: false, filter: { match: null, from: null, through: null },
    planFocus: { event, memory: revision, graph: graphRevision },
  });
  const prior = rpc.getMockImplementation()!;
  rpc.mockImplementation(async (name, args) => {
    if (name === "wa_memory_read") return { data: { revision, sealed } };
    if (name === "wa_agent_context" && args.reply_to === digest(config, "sent", "quoted"))
      return { data: { source: job.event_key, sealed: quote } };
    return prior(name, args);
  });
  const ask = () => dialog(client, config, job, auth, { command: "text", text: "Wann genau?", to: config.number, context: "quoted" });
  try {
    await ask();
    expect(run.mock.calls[0]?.[1].instructions).toContain("MUSST du recallPrivate mit subject previous");
    expect(search.mock.calls[0]?.[2].map(plan => plan.event)).toEqual([event]);
    expect(search.mock.calls[0]?.[5]).toBe(event);
    loaded.mockResolvedValue({ graph, revision: "c".repeat(64) });
    await ask();
    expect(search.mock.calls.slice(1).flatMap(call => call[2])).toEqual([]);
    expect(understand).not.toHaveBeenCalled();
  } finally { loaded.mockRestore(); run.mockRestore(); search.mockRestore(); }
});

it("answers a draft status question and re-proposes date edits without deciding", async () => {
  enableConversationPilot();
  const revision = randomUUID();
  const sealed = storeContext(config, job.binding, "draft", auth, {
    draftTitle: "Karten abholen", visible: [], more: false, filter: { match: null, from: null, through: null },
  });
  rpc.mockImplementation(async (name,args) => {
    if (name === "wa_reserve") return { data: {} };
    if (name === "wa_memory_read") return { data: { revision, sealed: null } };
    if (name === "wa_agent_context") return { data: { source: "draft", sealed } };
    if (name === "wa_revision_sources") return { data: ["draft"] };
    if (name === "wa_revise") return { data: { action: "tasks.create", values: { title: "Karten abholen", ...args.patch },
      title: null, due: null, expires: "2026-12-16T12:10:00Z" } };
    throw Error(name);
  });
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "draftStatus", language: "de" });
  try {
    const status = await text("Muss ich das noch bestätigen?");
    expect(status?.text).toContain("noch offen");
    expect(status?.memoryRevision).toBe(revision);
    expect(run).toHaveBeenCalledOnce();
  } finally { run.mockRestore(); }
  expect(calls()).not.toContain("wa_revise");
  const timing = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "draftTiming", language: "de",
    timing: { day: tomorrow, time: null, halfDayMissing: false, resumes: false } });
  const response = await text("Mach daraus morgen.").finally(() => timing.mockRestore());
  expect(response?.buttons?.[0].title).toBe("Anlegen");
  expect(rpc).toHaveBeenCalledWith("wa_revise",expect.objectContaining({source_key:"draft",patch:{due_date:tomorrow}}));
  expect(calls()).not.toContain("wa_decide");
  expect(understand).not.toHaveBeenCalled();
});

it("blocks forwarded, quoted and transcribed family decisions before a write", async () => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  for (const extra of [{ messageId: "a", forwarded: true }, { messageId: "b", context: "quote" }, {}]) {
    const reply = await dialog(client, config, job, auth, {
      command: "text", to: config.number, text: "Anfrage abcd1234 übernehmen", ...extra,
    });
    expect(reply?.text).toContain("direkt als Text");
  }
  expect(calls()).not.toContain("wa_memory_save");
  expect(calls()).not.toContain("wa_reserve");
});

it.each(["Milch ist alle", "Beim Frühstück haben wir die letzte Milch verbraucht", "Hast du ne Idee fürs Abendessen?"])(
  "executes a typed model handoff on the shared week for %s", async message => {
    enableConversationPilot();
    vi.stubEnv("FAMILY_MEMORY_KEY", config.key);
    vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "0");
    vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "0");
    const loop = await import("@/lib/agent/loop");
    const meal = message.includes("Abendessen");
    const run = vi.spyOn(loop, "runLoop").mockResolvedValue(meal
      ? { kind: "mealPlan", input: { action: "suggest", day: null, slot: "Abend", minutes: null, onlyStock: false, diet: null, exclude: [] } }
      : { kind: "groceries", input: { action: "add", items: [{ name: "Milch", amount: 1, unit: "Stück" }] } });
    const base = rpc.getMockImplementation()!;
    const writes: string[] = [];
    rpc.mockImplementation((name, args) => {
      if (name !== "family_week") return base(name, args);
      if (args.p_sealed) writes.push(args.p_sealed);
      return { data: { revision: args.p_sealed ? randomUUID() : null, sealed: args.p_sealed ?? null } };
    });
    try {
      const msg = { command: "text" as const, to: config.number, text: message, messageId: "m" };
      const result = await dialog(client, config, job, auth, msg);
      expect(run.mock.calls[0]?.[1].allowHousehold).toBe(true);
      expect(result?.text).toContain(meal ? "Portionen" : "Milch");
      expect(writes).toHaveLength(0);
      if (!meal) expect(result?.buttons?.[0].title).toBe("Hinzufügen");
      expect(calls()).not.toContain("wa_prepare");
      if (!meal) {
        const denied = await dialog(client, config, job, { ...auth, scopes: ["tasks.read"] }, msg);
        expect(denied?.text).toContain("Freigabe");
        expect(writes).toHaveLength(0);
      }
    } finally { run.mockRestore(); }
  },
);

it("previews a natural pickup request with the original clause and never sends it directly", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const excerpt = "ob er Freitag Mia abholen kann";
  const request = { kind: "partnerRequest", input: { action: "ask", person: "Ben", excerpt } } as const;
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue(request);
  const base = rpc.getMockImplementation()!;
  const members = [
    { id: randomUUID(), name: "Anna", linked_user_id: auth.actor },
    { id: randomUUID(), name: "Ben", linked_user_id: randomUUID() },
  ];
  const db = { rpc, from(table: string) {
    return {
      select() { return this; }, order() { return this; }, eq() { return this; },
      limit: () => ({ data: table === "family_members" ? members : [] }),
      maybeSingle: () => ({ data: null }),
    };
  } } as unknown as typeof client;
  rpc.mockImplementation((name,args) => name === "wa_memory_read" ?
    { data: { revision: null, sealed: null, family_revision: null } } : name === "wa_partner_save" ? { data: true } : base(name,args));
  const msg = { command: "text" as const, to: config.number, text: "Frag mal Ben, " + excerpt, messageId: "m" };
  try {
    await dialog(db, config, job, auth, { ...msg, forwarded: true });
    const denied = await dialog(db, config, job, { ...auth, scopes: ["tasks.read"] }, msg);
    expect(denied?.text).toContain("Schreibfreigabe");
    run.mockResolvedValueOnce({ ...request, input: { ...request.input, person: "Eva" } });
    await dialog(db, config, job, auth, msg);
    run.mockResolvedValueOnce({ ...request, input: { ...request.input, excerpt: "Mia morgen um 18 Uhr holen" } });
    await dialog(db, config, job, auth, msg);
    expect(calls()).not.toContain("wa_partner_save");
    for (const text of [msg.text, "Familienanfrage an Ben: " + excerpt]) {
      const preview = await dialog(db, config, job, auth, { ...msg, text });
      expect(preview?.refs?.spokenRequest).toMatchObject({ text: excerpt, actor: members[1].linked_user_id });
      expect(preview?.buttons?.[0].id).toMatch(/^spoken-request:/);
      expect(preview?.refs?.interrupted).toBeUndefined();
    }
    const report = "Ben übernimmt am Freitag den Einkauf.";
    run.mockResolvedValueOnce({ ...request, reported: true, language: "de",
      input: { ...request.input, excerpt: report } });
    const offer = await dialog(db, config, job, auth, { ...msg, text: report });
    const stored = { source: job.event_key, sealed: storeContext(config, job.binding, job.event_key, auth, offer!.refs!) };
    const { readContext, readSpokenRequest } = await import("../context");
    const safe = readContext(config, job.binding, auth, stored);
    expect(safe?.interrupted).toMatchObject({ question: report, answer: "", earlierOnly: true });
    expect(safe?.spokenRequest).toBeUndefined();
    expect(JSON.stringify(safe)).not.toContain(members[1].linked_user_id);
    expect(readContext(config, randomUUID(), auth, stored)).toBeUndefined();
    expect(readSpokenRequest(config, job.binding, auth, stored)?.actor).toBe(members[1].linked_user_id);
    expect(calls()).not.toContain("wa_partner_save");
  } finally { run.mockRestore(); }
});

it("passes only the shopping topic or meal day from a current signed card, with no cart contents or undo data", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "answer", text: "Welchen Brief meinst du?" });
  const base = rpc.getMockImplementation()!;
  const source = digest(config, "inbound", "previous");
  try {
    for (const view of ["shopping", "day"] as const) for (const asOf of [received.slice(0, 10), "2001-01-01"]) {
      const sealed = storeContext(config, job.binding, source, auth, {
        visible: [], more: false, filter: { match: null, from: null, through: null },
        week: { view, slot: "Abend", day: asOf, asOf, revision: null, legacy: null,
          choices: ["take private-item"], offset: 0, undo: "private-cart" },
      });
      rpc.mockImplementation((name, args) => name === "wa_agent_context" ? { data: { sealed, source } } : base(name, args));
      await dialog(client, config, job, auth, { command: "text", to: config.number,
        text: "Und dazu hätte ich gern den Elternbrief", messageId: "m" });
      const prompt = run.mock.lastCall![1].message;
      expect(JSON.parse(prompt).previousList).toBe(view === "shopping" && asOf === received.slice(0, 10) ? "shopping" : undefined);
      expect(JSON.parse(prompt).previousMealDay).toBe(view === "day" && asOf === received.slice(0, 10) ? asOf : undefined);
      expect(prompt).not.toContain("private-");
    }
  } finally { run.mockRestore(); }
});

it("distinguishes a draft from an unverified file answer without dispatching anything", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValueOnce({kind:"answer",draft:true,text:"Liebe Gruppe," + "x".repeat(820) + "Viele Grüße"})
    .mockResolvedValue({kind:"answer",text:"Unverified"});
  const ask = (text:string) => dialog(client,config,job,auth,{command:"text",to:config.number,text},undefined,true);
  try {
    const draft = await ask("Wie könnte ich einen Brief zur Begrüßung schreiben?");
    expect(run.mock.calls[0][1].allowDraft).toBe(true);
    expect(draft?.text).toContain("nicht verschickt");
    expect(draft?.refs?.exchange?.answer).toContain("Liebe Gruppe");
    expect(draft?.refs?.exchange?.answer.endsWith("Viele Grüße")).toBe(true);
    expect(draft?.buttons).toBeUndefined();
    expect((await ask("Was steht in dem Brief?"))?.text).not.toContain("Unverified");
  } finally { run.mockRestore(); }
});

it.each(["pantry", "owner"] as const)("keeps the user's %s subject, without replaying the private result", async action => {
  enableConversationPilot();
  vi.stubEnv("FAMILY_MEMORY_KEY", config.key);
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "0");
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "0");
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValueOnce({
    kind: "groceries", input: { action, items: [{ name: "Hafer", amount: 1, unit: "Stück" }] },
  }).mockResolvedValue({ kind: "answer", text: "Für welche Portionen?" });
  const base = rpc.getMockImplementation()!;
  let sealed: string | undefined;
  rpc.mockImplementation((name, args) => {
    if (name === "family_week") return { data: { revision: null, sealed: null } };
    if (name === "wa_agent_context" && sealed) return { data: { source: job.event_key, sealed } };
    return base(name, args);
  });
  const msg = { command: "text" as const, to: config.number, messageId: "m", text: "Und Hafer?" };
  try {
    const result = await dialog(client, config, job, auth, msg);
    expect(result?.refs?.week?.view).toBe("shopping");
    sealed = storeContext(config, job.binding, job.event_key, auth, result!.refs!);
    for (const [seconds, expected] of [[15, true], [1800, false]] as const) {
      const received_at = new Date(Date.parse(received) + seconds * 1000).toISOString();
      await dialog(client, config, { ...job, received_at }, auth, { ...msg, text: "Wie viel davon pro Portion?" });
      const input = run.mock.calls.at(-1)![1];
      expect(JSON.stringify(input.conversation).includes("Hafer")).toBe(expected);
      expect(input.message.includes("Hafer")).toBe(expected);
      expect(JSON.stringify(input)).not.toContain(result!.text);
    }
    run.mockResolvedValue({
      kind: "groceries", input: { action: action === "owner" ? "pantry" : "owner",
        items: [{ name: "Hafer", amount: 1, unit: "Stück" }] },
    });
    const refer = (seconds: number) => dialog(client, config,
      { ...job, received_at: new Date(Date.parse(received) + seconds * 1000).toISOString() },
      auth, { ...msg, text: action === "owner" ? "Ist davon noch etwas da?" : "Wer kauft das?" });
    const next = await refer(1700);
    expect(next?.refs?.week?.view).toBe("shopping");
    sealed = storeContext(config, job.binding, job.event_key, auth, next!.refs!);
    expect((await refer(1800))?.text).toContain("Welche Produkte");
    expect(calls()).not.toContain("wa_prepare");
  } finally { run.mockRestore(); }
});

it("binds unlinked archive answers to the current revisions and keeps the prior topic", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const archive = await import("../selected-archive");
  const revision = randomUUID();
  const context_revision = randomUUID();
  const source = digest(config, "inbound", "previous");
  let sealed = storeContext(config, job.binding, source, auth, {
    visible: [], more: false, filter: { match: null, from: null, through: null },
    exchange: { question: "Was kostet die Fahrt?", answer: "Siehe Wanderbrief.", received, revision: context_revision },
  });
  const base = rpc.getMockImplementation()!;
  rpc.mockImplementation(async (name, args) => {
    if (name === "wa_memory_read") return { data: { revision, context_revision, sealed: null } };
    if (name === "wa_agent_context") return { data: { source, sealed } };
    return base(name, args);
  });
  const search = vi.spyOn(archive, "searchFamilyArchive").mockResolvedValue({ documents: [], totalMatches: 0 });
  const run = vi.spyOn(loop, "runLoop").mockImplementation(async (_, input) => {
    await input.reads.searchDocuments.read({ query: "Wanderbrief" }, new AbortController().signal);
    return { kind: "answer", text: "Keine Angabe." };
  });
  try {
    const result = await dialog(client, config, job, auth, { command: "text", to: config.number,
      text: "Was steht in dem Schreiben?" }, undefined, true);
    expect(result).toMatchObject({ fileSearch: true, memoryRevision: revision, contextRevision: context_revision });
    expect(result?.refs?.exchange).toMatchObject({ answer: "", lookup: "searchDocuments" });
    expect(run.mock.calls[0][1].message).toContain("Wanderbrief");
    sealed = storeContext(config, job.binding, source, auth, result!.refs!);
    await dialog(client, config, job, auth, { command: "text", to: config.number,
      text: "Und laut Anhang?" }, undefined, true);
    expect(JSON.parse(run.mock.calls[1][1].message)).toMatchObject({
      previousLookup: "searchDocuments", earlier: [{ text: "Was kostet die Fahrt?" }],
    });
    expect(run.mock.calls[1][1].message).not.toContain("Wanderbrief");
  } finally { run.mockRestore(); search.mockRestore(); }
});

it.each([
  ["Was steht im Brief der Schuldnerberatung? Merk dir das bitte nicht.", undefined],
  ["手紙には何と書いてある？ このことは忘れて。", true],
] as const)("keeps a one-off file question out of the stored conversation: %s", async (text, once) => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const archive = await import("../selected-archive");
  const revision = randomUUID();
  const context_revision = randomUUID();
  const base = rpc.getMockImplementation()!;
  rpc.mockImplementation(async (name, args) => {
    if (name === "wa_memory_read") return { data: { revision, context_revision, sealed: null } };
    return base(name, args);
  });
  const search = vi.spyOn(archive, "searchFamilyArchive").mockResolvedValue({ documents: [], totalMatches: 0 });
  const run = vi.spyOn(loop, "runLoop").mockImplementation(async (_, input) => {
    await input.reads.searchDocuments.read({ query: "Schuldnerberatung" }, new AbortController().signal);
    return { kind: "answer", once, text: "Es geht um einen Vergleich." };
  });
  try {
    const result = await dialog(client, config, job, auth, { command: "text", to: config.number,
      text }, undefined, true);
    expect(run.mock.calls[0][1].documentQuestion?.current).toBe(text);
    expect(result).toMatchObject({ fileSearch: true, personalLookup: true, text: "Es geht um einen Vergleich." });
    expect(result?.refs).toBeUndefined();
  } finally { run.mockRestore(); search.mockRestore(); }
});

it("round-trips the birthday topic without passing profile details into the next month query", async () => {
  enableConversationPilot();
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", job.binding);
  const family = await import("../family");
  const loop = await import("@/lib/agent/loop");
  const graph = {actor:auth.actor,edges:[],members:[
    { id:randomUUID(), name:"PrivateExample", linked_user_id:auth.actor, birthdate:"1982-05-01" },
  ]};
  const loaded = vi.spyOn(family,"loadFamily").mockResolvedValue({graph,revision:"a".repeat(64)});
  const run = vi.spyOn(loop,"runLoop").mockResolvedValue({kind:"familySummary",
    query:{query:{operation:"birthdaysInMonth",month:5}}});
  const ask = (text:string) => dialog(client,config,job,auth,{command:"text",text,to:config.number,messageId:"m"});
  try {
    const first = await ask("Who celebrates in May?");
    expect(first?.text).toContain("PrivateExample");
    const source = digest(config,"inbound","previous");
    const sealed = storeContext(config,job.binding,source,auth,first!.refs!);
    const base = rpc.getMockImplementation()!;
    rpc.mockImplementation((name,args) => name === "wa_agent_context" ? {data:{source,sealed}} : base(name,args));
    await ask("Und im Juni?");
    const prompt = run.mock.lastCall![1].message;
    expect(JSON.parse(prompt).birthdayTopic).toBe(true);
    expect(prompt).not.toContain("PrivateExample");
  } finally { loaded.mockRestore(); run.mockRestore(); }
});

it("binds a reminder status read to the current personal revision", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const reminders = await import("../reminders");
  const run = vi.spyOn(loop,"runLoop").mockResolvedValue({kind:"reminderStatus", language:"en"});
  const lookup = vi.spyOn(reminders,"pendingReminders").mockResolvedValue({private:true,conversational:true,text:"Status"});
  const revision = randomUUID(), context_revision = randomUUID();
  const base = rpc.getMockImplementation()!;
  rpc.mockImplementation((name,args) => name === "wa_memory_read" ? {data:{revision,context_revision,sealed:null}} : base(name,args));
  try {
    const result = await dialog(client,config,job,auth,{command:"text",text:"Any reminders pending?",messageId:"m",to:config.number});
    expect(result).toMatchObject({memoryRevision:revision,contextRevision:context_revision,text:"Status"});
    expect(lookup).toHaveBeenCalledWith(client,job.binding,received,"en",auth.actor);
  } finally { run.mockRestore(); lookup.mockRestore(); }
});

it("checks both sources on a combined unlinked letter and calendar question", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const archive = await import("../selected-archive");
  const availability = await import("@/lib/agent/availability");
  const lookup = vi.spyOn(availability,"matchingDays").mockResolvedValue(["2027-02-04"]);
  const search = vi.spyOn(archive,"searchFamilyArchive").mockResolvedValue({documents:[],totalMatches:0});
  const run = vi.spyOn(loop,"runLoop").mockImplementation(async (_,input) => {
    const signal = new AbortController().signal;
    await input.reads.searchDocuments.read({query:"Festival"},signal);
    await input.reads.matchingDays.read({term:"Festival",from:"2027-02-01",through:"2027-02-10"},signal);
    return {kind:"answer",text:"Calendar evidence"};
  });
  try {
    const result = await dialog(client,config,job,auth,{command:"text",to:config.number,
      text:"Wann ist das Festival laut Brief und Kalender?"},undefined,true);
    expect(result).toMatchObject({calendarRead:true,fileSearch:true,refs:{exchange:{answer:"",calendarDay:"2027-02-04",lookup:"calendar"}}});
  } finally { lookup.mockRestore(); search.mockRestore(); run.mockRestore(); }
});

it.each([false, true])("retains a reported change after an unmatched calendar lookup only with retention (once=%s)", async once => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const event = { title: "Generated appointment", day: "2027-04-12", start: null, end: null, repeat: null, newDay: null };
  const run = vi.spyOn(loop, "runLoop")
    .mockResolvedValueOnce({ kind: "calendarProposal", proposal: { action: "create", ...event } })
    .mockResolvedValueOnce({ kind: "calendarProposal", proposal: { action: "delete", ...event }, once: once || undefined });
  const base = rpc.getMockImplementation()!;
  let cipher: string;
  const history = { source: job.event_key, sealed: "" };
  rpc.mockImplementation((name, args) => {
    if (name === "wa_agent_context" && history.sealed) return { data: history };
    if (name !== "wa_calendar") return base(name, args);
    if (args.operation === "followup") return { data: JSON.stringify({ source: job.event_key, cipher }) };
    if (args.operation === "lookup") return { data: "[]" };
    cipher = args.cipher;
    return { data: "prepared" };
  });
  const first = "Our choir is performing on Monday.";
  const correction = "The performance is off, no new date yet.";
  const preview = await text(first);
  history.sealed = storeContext(config, job.binding, job.event_key, auth, preview!.refs!);
  const next = { ...job, id: 2, event_key: digest(config, "inbound", "new-message") };
  const result = await dialog(client, config, next, auth, { command: "text", to: config.number, text: correction });
  expect(result?.buttons).toBeUndefined();
  expect(rpc.mock.calls.filter(([name]) => name === "wa_calendar").map(([, args]) => args.operation))
    .toEqual(["prepare", "followup", "lookup"]);
  if (once) expect(result?.refs).toBeUndefined();
  else {
    expect(result?.refs?.interrupted).toMatchObject({ question: correction, answer: "", earlierOnly: true, earlier: [{ text: first }] });
    expect(result?.refs?.calendarSource).toBeUndefined();
    expect(result?.refs?.calendarDraft).toBeUndefined();
    expect(JSON.stringify(result?.refs)).not.toContain(event.title);
  }
  run.mockRestore();
});

it("continues an encrypted calendar preview across a natural language title change", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValueOnce({
    kind: "calendarProposal", proposal: { action: "create", title: "Bouldern zu Milas Geburtstag",
      day: "2027-04-12", start: "11:30", end: null, repeat: null, newDay: null },
  }).mockResolvedValueOnce({
    kind: "calendarRevision", patch: { title: "Geburtstagsbouldern", day: null, start: null, end: null },
  });
  const rpcImpl = rpc.getMockImplementation()!;
  let cipher: string;
  let sealed: string | undefined;
  rpc.mockImplementation((name, args) => {
    if (name === "wa_agent_context" && sealed) return { data: { source: job.event_key, sealed } };
    if (name !== "wa_calendar") return rpcImpl(name, args);
    if (args.operation === "followup") return { data: JSON.stringify({ source: job.event_key, cipher }) };
    cipher = args.cipher;
    return { data: "prepared" };
  });
  try {
    const initial = await text("Ich glaube 11:30 bouldern");
    expect(initial?.text).toContain("Bouldern zu Milas Geburtstag");
    sealed = storeContext(config, job.binding, job.event_key, auth, initial!.refs!);
    const next = { ...job, id: 2, event_key: digest(config, "inbound", "next") };
    const result = await dialog(client, config, next, auth, {
      command: "text", to: config.number, text: "Nenn es einfach Geburtstagsbouldern",
    });
    expect(JSON.parse(run.mock.calls[1][1].message).calendarDraft).toMatchObject({
      title: "Bouldern zu Milas Geburtstag", day: "2027-04-12", start: "11:30", end: "12:30",
    });
    expect(result?.text).toContain("„Geburtstagsbouldern“ am 12.04.2027 von 11:30 bis 12:30 Uhr");
    expect(result?.buttons?.[0].id).not.toEqual(initial?.buttons?.[0].id);
    expect(rpc.mock.calls.filter(([name]) => name === "wa_calendar").map(([, args]) => args.operation))
      .toEqual(["prepare", "followup", "revise"]);
  } finally { run.mockRestore(); }
});

it("writes a corrected rhythm and responsible person into the pending preview and never guesses a name", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const family = await import("../family");
  const { open } = await import("../config");
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const members = ["Tom Beispiel", "Lea Beispiel", "Lea Muster"].map((name, i) => ({ id: ids[i], name, role: "parent" as const }));
  const loaded = vi.spyOn(family, "loadFamily").mockResolvedValue({ graph: { members, relations: [] }, revision: "a".repeat(64) } as never);
  const run = vi.spyOn(loop, "runLoop").mockResolvedValueOnce({
    kind: "calendarProposal", proposal: { action: "create", title: "Schwimmen", day: "2027-04-12",
      start: "15:00", end: "16:00", repeat: null, newDay: null },
  });
  const rpcImpl = rpc.getMockImplementation()!;
  let cipher = "", source = job.event_key;
  let sealed: string | undefined;
  rpc.mockImplementation((name, args) => {
    if (name === "wa_agent_context" && sealed) return { data: { source, sealed } };
    if (name !== "wa_calendar") return rpcImpl(name, args);
    if (args.operation === "followup") return { data: JSON.stringify({ source, cipher }) };
    cipher = args.cipher;
    return { data: "prepared" };
  });
  const revise = (patch: object, id: number) => {
    run.mockResolvedValueOnce({ kind: "calendarRevision", patch: { title: null, day: null, start: null, end: null, ...patch } });
    return dialog(client, config, { ...job, id, event_key: digest(config, "inbound", "next" + id) }, auth,
      { command: "text", to: config.number, text: "Doch jede Woche, das macht jemand anderes" });
  };
  try {
    sealed = storeContext(config, job.binding, source, auth, (await text("Schwimmen am 12.4. um 15 Uhr"))!.refs!);
    for (const name of ["Lea", "Oma"]) {
      const question = await revise({ assignee: name }, 2);
      expect(question?.text).toContain("Wen genau meinst du?");
      expect(question?.buttons).toBeUndefined();
    }
    const result = await revise({ repeat: "weekly", assignee: "Tom" }, 3);
    expect(result?.text).toContain("am 12.04.2027 von 15:00 bis 16:00 Uhr, wöchentlich (zuständig: Tom Beispiel) eintragen?");
    source = digest(config, "inbound", "next3");
    expect(open(config, "calendar:" + source, cipher)).toMatchObject({ repeat: "weekly", responsibleMemberId: ids[0] });
    sealed = storeContext(config, job.binding, source, auth, result!.refs!);
    await revise({ title: "Schwimmkurs" }, 4);
    const message = run.mock.calls.at(-1)![1].message;
    expect(JSON.parse(message).calendarDraft).toMatchObject({ repeat: "weekly", hasAssignee: true });
    expect(message).not.toMatch(/Tom|Beispiel/);
    expect(message).not.toContain(ids[0]);
  } finally { run.mockRestore(); loaded.mockRestore(); }
});

it("carries a freely phrased offer across languages without a write or an invented task",async()=>{
  enableConversationPilot();
  const loop=await import("@/lib/agent/loop");
  const run=vi.spyOn(loop,"runLoop")
    .mockResolvedValueOnce({kind:"answer",offer:true,text:"On choisit une seule chose pour aujourd’hui ?",language:"fr",retention:"conversation"})
    .mockResolvedValueOnce({kind:"firstStep"});
  try{
    const first=await text("J'ai la tête sous l'eau, je commence par quoi ?");
    expect(first?.refs?.social?.firstStepDay).toBe("2026-12-16");
    expect(first?.refs?.exchange?.language).toBe("fr");
    expect(first?.personalLookup).toBe(true);
    expect(calls()).not.toContain("channel_tasks");
    const sealed=storeContext(config,job.binding,job.event_key,auth,first!.refs!);
    const base=rpc.getMockImplementation()!;
    rpc.mockImplementation((name,args)=>name==="wa_agent_context"?{data:{source:job.event_key,sealed}}:base(name,args));
    await text("Dale, una sola");
    expect(run.mock.calls.at(-1)?.[1].conversation).toMatchObject({firstStepOffered:true,language:"fr"});
    expect(calls()).toContain("channel_tasks");
    expect(calls()).not.toContain("wa_prepare");
  }finally{run.mockRestore()}
});

it("keeps a temporary turn out of conversation, proactive prompts and automatic learning",async()=>{
  enableConversationPilot();
  const loop=await import("@/lib/agent/loop");
  const run=vi.spyOn(loop,"runLoop").mockResolvedValue({kind:"answer",text:"Entendo.",language:"pt",retention:"once"});
  try{
    const response=await text("Só entre nós por enquanto. Estou com medo.");
    expect(response?.text).toBe("Entendo.");
    expect(response?.refs).toBeUndefined();
    expect(response?.personalLookup).toBe(true);
    expect(calls()).not.toContain("wa_prepare");
  }finally{run.mockRestore()}
});

it("previews a setting from a voice note, but keeps private entries out of it", async () => {
  enableConversationPilot();
  vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING", job.binding);
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "proactiveSetting",
    setting: { kind: "morning", enabled: true, time: "06:45", day: null } });
  const db = { rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => ({ data: null }) }) }) }) } as unknown as typeof client;
  const note = { command: "text" as const, to: config.number, text: "Schick mir morgens um Viertel vor sieben einen Überblick." };
  const hear = (extra = {}, transcribed = true) => dialog(db, config, job, auth, { ...note, ...extra }, undefined, false, transcribed);
  try {
    const review = await hear();
    expect(review?.text).toContain("06:45");
    expect(review?.buttons?.[0].title).toBe("Einschalten");
    expect(run.mock.calls[0][1].allowTimeline).toBe(false);
    expect((await hear({}, false))?.buttons).toBeUndefined();
    expect((await hear({ forwarded: true }))?.buttons).toBeUndefined();
  } finally { run.mockRestore(); }
});

it("does not offer an uninterpreted turn to automatic learning", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockRejectedValue(new Error("Incomplete interpretation"));
  try {
    const response = await text("Just for now, this stays between us.");
    expect(response?.personalLookup).toBe(true);
    expect(response?.refs).toBeUndefined();
    expect(calls()).not.toContain("wa_prepare");
  } finally { run.mockRestore(); }
});

it.each(["pause","continue"])("discards a superseded handoff before any write · %s", async mode=>{
  enableConversationPilot();
  const loop=await import("@/lib/agent/loop");
  const run=vi.spyOn(loop,"runLoop")
    .mockResolvedValueOnce({kind:"proactiveSetting",setting:{kind:"nudges",enabled:true,time:null,day:null}})
    .mockResolvedValue({kind:"answer",text:"Entendido."});
  const msg={command:"text" as const,to:config.number,messageId:"a",text:"Me gustaría recibir noticias."};
  vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING",job.binding);
  const refresh=vi.fn().mockResolvedValueOnce(undefined).mockImplementationOnce(async()=>{
    Object.assign(msg,{fragmentCount:2,text:msg.text+"\nEspera."});
    return mode==="pause"?{pause:"Vale, espero."}:{};
  });
  try {
    const response=await dialog(client,config,job,auth,msg,undefined,false,false,refresh);
    expect(response?.text).toBe(mode==="pause"?"Vale, espero.":"Entendido.");
    expect(response?.buttons).toBeUndefined();
    expect(run).toHaveBeenCalledTimes(mode==="pause"?1:2);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(calls().filter(name=>name==="wa_reserve")).toHaveLength(1);
    expect(calls()).not.toContain("wa_prepare");
    if(mode==="continue")expect(run.mock.calls.at(-1)?.[1].conversation).toMatchObject({current:msg.text,fragments:2});
  }finally{run.mockRestore()}
});

it.each(["before","after"])("keeps a withheld request and the earlier conversation as context only · %s planning", async when=>{
  enableConversationPilot();
  const loop=await import("@/lib/agent/loop");
  const { remember }=await import("@/lib/agent/conversation");
  const run=vi.spyOn(loop,"runLoop").mockResolvedValue({kind:"tasks"});
  const source=digest(config,"inbound","previous");
  const prior=remember("Mia ist morgen im Hort.","Alles klar.",null);
  Object.assign(prior.exchange,{received:new Date(Date.parse(received)-60000).toISOString()});
  let saved={source,sealed:storeContext(config,job.binding,source,auth,prior)};
  const base=rpc.getMockImplementation()!;
  rpc.mockImplementation((name,args)=>name==="wa_agent_context"?{data:saved}:base(name,args));
  const msg={command:"text" as const,to:config.number,messageId:"a",
    text:"Kannst du Mia morgen um 8 Uhr abholen eintragen? demo@example.org"};
  const refresh=vi.fn(async()=>{
    Object.assign(msg,{fragmentCount:2,text:msg.text+"\nwarte kurz"});
    return {pause:"Klar, ich warte.",once:false};
  });
  if(when==="after")refresh.mockImplementationOnce(async()=>undefined as never);
  try {
    const response=await dialog(client,config,job,auth,msg,undefined,false,false,refresh);
    expect(response).toMatchObject({text:"Klar, ich warte.",personalLookup:true});
    expect(response?.buttons).toBeUndefined();
    expect(run).toHaveBeenCalledTimes(when==="after"?1:0);
    expect(calls()).not.toContain("wa_prepare");
    expect(understand).not.toHaveBeenCalled();
    const next={...job,id:2,event_key:digest(config,"inbound","next")};
    saved={source:job.event_key,sealed:storeContext(config,job.binding,job.event_key,auth,response!.refs!)};
    run.mockClear().mockResolvedValue({kind:"answer",text:"Mia um 9 Uhr abholen, richtig?"});
    await dialog(client,config,next,auth,{command:"text",to:config.number,messageId:"b",text:"okay, dann 9 Uhr"});
    const seen=run.mock.calls[0][1].conversation;
    // An earlier remark, never the exchange a following yes could settle.
    expect(seen?.previous).toBeUndefined();
    expect(seen?.earlier?.map(turn=>turn.text)).toEqual(["Mia ist morgen im Hort.",
      "Kannst du Mia morgen um 8 Uhr abholen eintragen? [E-Mail]\nwarte kurz"]);
  } finally { run.mockRestore(); }
});

it("answers a pause without context after a request not to remember or a failed read", async()=>{
  enableConversationPilot();
  const msg={command:"text" as const,to:config.number,messageId:"a",text:"Bitte nicht merken.\nWarte."};
  const pause=(once:boolean)=>dialog(client,config,job,auth,msg,undefined,false,false,async()=>({pause:"Okay.",once}));
  expect(await pause(true)).toEqual({private:true,personalLookup:true,text:"Okay."});
  expect(calls()).toEqual(["wa_reserve"]);
  const base=rpc.getMockImplementation()!;
  rpc.mockImplementation((name,args)=>name==="wa_memory_read"?{error:{code:"57014"}}:base(name,args));
  expect(await pause(false)).toEqual({private:true,personalLookup:true,text:"Okay."});
});

it.each(["preview","venue lookup"])("still revises an open calendar card when a pause follows its %s", async latest=>{
  enableConversationPilot();
  const loop=await import("@/lib/agent/loop");
  const run=vi.spyOn(loop,"runLoop").mockResolvedValue({kind:"calendarRevision",
    patch:{title:null,day:null,start:"09:00",end:"10:00"}});
  const { proposeCalendarAction }=await import("../calendar-actions");
  const base=rpc.getMockImplementation()!;
  const draft={...job,event_key:digest(config,"inbound","draft")};
  const revised:Record<string,unknown>[]=[];
  let cipher="", saved:{source:string;sealed:string}|undefined;
  rpc.mockImplementation((name,args)=>{
    if(name==="wa_agent_context")return {data:saved??null};
    if(name!=="wa_calendar")return base(name,args);
    if(args.operation==="prepare")cipher=args.cipher;
    if(args.operation==="revise")revised.push(args);
    // The latest turn is the pause. Only a direct reference reaches the preview.
    if(args.operation==="followup")return {data:args.reply_to==="draft-sent" && args.source_key===draft.event_key
      ?JSON.stringify({source:draft.event_key,cipher}):null};
    return {data:"prepared"};
  });
  const query={select:()=>query,eq:()=>query,not:()=>query,order:()=>query,limit:()=>query,
    maybeSingle:async()=>({data:{event_key:draft.event_key,sent_digest:"draft-sent"}})};
  const db={rpc,from:()=>query} as unknown as typeof client;
  try {
    const preview=await proposeCalendarAction(client,config,draft,auth.family,
      {action:"create",title:"Mia abholen",day:"2027-04-12",start:"08:00",end:"09:00"});
    const [source,refs]=latest==="preview" ? [draft.event_key,preview.refs!]
      : [digest(config,"inbound","lookup"),{visible:[],more:false,filter:{match:null,from:null,through:null},calendarSource:draft.event_key}];
    saved={source,sealed:storeContext(config,job.binding,source,auth,refs)};
    const paused=await dialog(db,config,job,auth,{command:"text",to:config.number,messageId:"a",text:"doch lieber\nwarte kurz"},
      undefined,false,false,async()=>({pause:"Klar.",once:false}));
    expect(paused?.buttons).toBeUndefined();
    expect(revised).toEqual([]);
    saved={source:job.event_key,sealed:storeContext(config,job.binding,job.event_key,auth,paused!.refs!)};
    const next={...job,id:2,event_key:digest(config,"inbound","next")};
    const answer=await dialog(db,config,next,auth,{command:"text",to:config.number,messageId:"b",text:"okay, dann 9 Uhr"});
    expect(answer?.text).toContain("Soll ich „Mia abholen“ am 12.04.2027 von 09:00 bis 10:00 Uhr eintragen?");
    expect(answer?.buttons).toHaveLength(2);
    expect(revised).toEqual([expect.objectContaining({source_key:draft.event_key,reply_to:"draft-sent"})]);
  } finally { run.mockRestore(); }
});

it.each([
  ["14:30", "16:30", "10.01.2027 von 14:30 bis 16:30 Uhr"],
  [null, null, "10.01.2027 ganztägig"],
])("splits a combined request into independent previews with start %s", async (start, end, when) => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const { inbound } = await import("../messages");
  const { open } = await import("../config");
  const location = "Hüpfpark, Wolkenweg 5";
  const request = "mach eine Aufgabe für zwei Kuchen am 09.01";
  const task = { title: "Zwei Kuchen backen", due: "2027-01-09", request };
  const proposal = { action: "create" as const, title: "Kindergeburtstag", day: "2027-01-10", location,
    start, end, newDay: null, repeat: null, task };
  const run = vi.spyOn(loop, "runLoop").mockResolvedValueOnce({ kind: "calendarProposal", proposal, language: "de" });
  try {
    expect(await text("Trag die Feier am 10.01 " + (start ? "von 14:30 bis 16:30 " : "") + "im Hüpfpark ein und " + request)).toBeNull();
    const parts: { key: string; payload: string }[] = rpc.mock.calls.find(([name]) => name === "wa_split")![1].parts;
    expect(parts).toHaveLength(2);
    expect(JSON.stringify(parts)).not.toMatch(/Kuchen|Hüpfpark/);
    const process = (index: number, access = auth) => {
      const { key, payload } = parts[index];
      const message = inbound.parse(open(config, "inbox:" + key, payload));
      return dialog(client, config, { ...job, id: job.id + 1 + index, event_key: key }, access, message);
    };
    expect((await process(1, { ...auth, scopes: ["tasks.read"] }))?.buttons).toBeUndefined();
    expect(calls()).not.toContain("wa_calendar");
    const first = await process(0);
    expect(first?.text).toContain(task.title);
    expect(first?.buttons?.[0].id).toContain("confirm:" + parts[0].key);
    expect(rpc.mock.calls.find(([name]) => name === "wa_prepare")?.[1].command)
      .toEqual({ action: "tasks.create", values: { title: task.title, due_date: task.due } });
    rpc.mockResolvedValueOnce({ data: "prepared" });
    const second = await process(1);
    expect(second?.text).toContain(when);
    expect(second?.text).toContain(location);
    expect(second?.buttons?.[0].id).toContain("cal:apply:" + parts[1].key);
    expect(open(config, "calendar:" + parts[1].key, rpc.mock.calls.at(-1)![1].cipher))
      .toMatchObject({ location, start, end, day: proposal.day });
    expect(run).toHaveBeenCalledOnce();
    expect(calls()).not.toContain("wa_decide");
  } finally { run.mockRestore(); }
});

it("revises the same day-only preview after its venue lookup and a new explicit request", async () => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const web = await import("@/lib/ai/web-search");
  const location = "Wolkenweg 5, Hamburg";
  const sent = digest(config, "sent", "card");
  const search = vi.spyOn(web, "searchPublicWeb").mockResolvedValue({
    query: "hüpfpark hamburg", summary: location,
    sources: [{ document_id: "web", title: "Hüpfpark", excerpt: location, score: 1, url: "https://example.org/" }],
  });
  const run = vi.spyOn(loop, "runLoop")
    .mockResolvedValueOnce({ kind: "calendarProposal", proposal: { action: "create", title: "Feier", day: "2027-01-10",
      start: null, end: null, location: "Hüpf.Park Hamburg", repeat: null, newDay: null } })
    .mockImplementationOnce(async (_, input) => {
      await input.reads.searchWeb.read({ keywords: ["Hüpfpark", "Hamburg"] }, new AbortController().signal);
      return { kind: "answer", text: location + ". Die Feier ist von 14:30 bis 16:30 Uhr." };
    })
    .mockResolvedValueOnce({kind: "calendarRevision", timeOrigin: 1, patch: {title: null, day: null, location, start: "14:30", end: "16:30"}});
  const base = rpc.getMockImplementation()!;
  let history: { source: string; sealed: string } | undefined;
  let cipher: string;
  rpc.mockImplementation((name, args) => {
    if (name === "wa_agent_context") return {data: history};
    if (name !== "wa_calendar") return base(name, args);
    if (args.operation === "followup") return {data: JSON.stringify({source: job.event_key, cipher})};
    if (args.operation === "prepare") cipher = args.cipher;
    return { data: "prepared" };
  });
  const db = {rpc, from: (table: string) => ({
    select: () => ({ eq: () => table === "family_members" ? {data:[{name:"Mara", linked_user_id:auth.actor}]} :
      {eq: () => ({eq: () => ({maybeSingle: () => ({data: {sent_digest: sent}})})})} }),
  })} as unknown as typeof client;
  const ask = async (id: number, text: string) => {
    const source = id === 1 ? job.event_key : digest(config, "inbound", String(id));
    const reply = await dialog(db, config, { ...job, id, event_key: source }, auth, { command:"text", text, to:config.number });
    history = reply?.refs && { source, sealed: storeContext(config, job.binding, source, auth, reply.refs) };
    return reply;
  };
  try {
    expect((await ask(1, "Trag die Feier am 10.01 im Hüpfpark Hamburg ein"))?.text).toContain("ganztägig");
    const lookup = await ask(2, "Check die Adresse vom Hüpfpark Hamburg. Zeit ist 14:30 Uhr - 16:30 Uhr");
    expect(lookup?.refs?.calendarSource).toBe(job.event_key);
    expect(lookup?.buttons).toBeUndefined();
    const revised = await ask(3, "Ja, trag das ein");
    expect(run.mock.calls[2][1].conversation?.calendarLookup).toBe(true);
    expect(JSON.parse(run.mock.calls[2][1].message).calendarDraft).toMatchObject({ day: "2027-01-10", start: null });
    expect(revised?.text).toContain("10.01.2027 von 14:30 bis 16:30 Uhr");
    expect(revised?.text).toContain(location);
    expect(rpc.mock.calls.at(-1)?.[1]).toMatchObject({operation:"revise",source_key:job.event_key,reply_to:sent});
  } finally { run.mockRestore(); search.mockRestore(); }
});

it.each([[], ["different"], ["draft", "another"]])("rechecks a changed task proposal after interpreting its status (%s)", async (...changed) => {
  enableConversationPilot();
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "draftStatus", language: "de" });
  const sealed = storeContext(config, job.binding, "draft", auth, {
    draftTitle: "Karten abholen", visible: [], more: false, filter: { match: null, from: null, through: null },
  });
  let checks = 0;
  rpc.mockImplementation(async name => {
    if (name === "wa_reserve") return { data: {} };
    if (name === "wa_memory_read") return { data: { revision: null, sealed: null } };
    if (name === "wa_agent_context") return { data: { source: "draft", sealed } };
    if (name === "wa_revision_sources") return { data: ++checks === 1 ? ["draft"] : changed };
    throw Error(name);
  });
  try {
    const result = await text("¿Quedó guardada la propuesta? Contesta en alemán.");
    expect(checks).toBe(2);
    expect(result?.text).toContain("nicht sicher prüfen");
    expect(result?.buttons).toBeUndefined();
    expect(calls()).not.toContain("wa_decide");
    expect(calls()).not.toContain("wa_revise");
  } finally { run.mockRestore(); }
});

it.each([true, false])("verifies the live quote before revising a multilingual task, still open %s", async active => {
  enableConversationPilot();
  const draftTitle = "Recoger a Nora";
  const sealed = storeContext(config, job.binding, "draft", auth, {
    draftTitle, visible: [], more: false, filter: { match: null, from: null, through: null },
  });
  let callsToSources = 0;
  rpc.mockImplementation(async (name, args) => {
    if (name === "wa_reserve") return { data: {} };
    if (name === "wa_agent_context") return { data: { source: "draft", sealed } };
    if (name === "wa_revision_sources") return { data: ++callsToSources === 1 || active ? ["draft"] : ["different"] };
    if (name === "wa_revise") return { data: { action: "tasks.create", values: args.patch,
      title: null, due: null, expires: "2026-12-16T12:10:00Z" } };
    throw Error(name);
  });
  vi.stubEnv("ORDILO_TRANSLATE_CARDS", "0");
  const loop = await import("@/lib/agent/loop");
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "draftTiming", language: "es",
    timing: { day: tomorrow, time: "16:30", halfDayMissing: false, resumes: false } });
  try {
    const preview = await dialog(client, config, job, auth, {
      command: "text", to: config.number, text: "Mejor mañana a las cuatro y media de la tarde.", context: "quote",
    });
    expect(run.mock.calls[0][1].reads).toEqual({});
    expect(JSON.stringify(run.mock.calls[0][1])).not.toContain(draftTitle);
    expect(callsToSources).toBe(2);
    if (active) {
      expect(rpc).toHaveBeenCalledWith("wa_revise", expect.objectContaining({ source_key: "draft",
        patch: { title: "Recoger a Nora · 16:30", due_date: tomorrow } }));
      expect(preview?.buttons).toHaveLength(2);
    } else {
      expect(calls()).not.toContain("wa_revise");
      expect(preview?.buttons).toBeUndefined();
    }
    expect(calls()).not.toContain("wa_decide");
  } finally { run.mockRestore(); }
});

it("returns a quoted clarification in the speaker's language without preparing an edit", async () => {
  enableConversationPilot();
  const sealed = storeContext(config, job.binding, "draft", auth, {
    draftTitle: "Billets", visible: [], more: false, filter: { match: null, from: null, through: null },
  });
  rpc.mockImplementation(async name => {
    if (name === "wa_reserve") return { data: {} };
    if (name === "wa_agent_context") return { data: { source: "draft", sealed } };
    if (name === "wa_revision_sources") return { data: ["draft"] };
    throw Error(name);
  });
  const loop = await import("@/lib/agent/loop");
  const clarification = "Tu préfères quinze ou seize heures ?";
  const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind: "answer", retention: "conversation",
    language: "fr", text: clarification, keepDialogue: true });
  try {
    const answer = await dialog(client, config, job, auth, { command: "text", to: config.number,
      text: "Plutôt quinze ou seize heures", context: "quote" });
    expect(answer).toEqual({ private: true, text: clarification });
    expect(run.mock.calls[0][1].reads).toEqual({});
    expect(calls()).not.toContain("wa_revise");
    expect(calls()).not.toContain("wa_decide");
  } finally { run.mockRestore(); }
});

it.each([[false,true],[true,true],[false,false],[true,false]])(
  "keeps a draft detail local and rechecks the proposal · quoted %s live %s", async (quoted, live) => {
    enableConversationPilot();
    const loop = await import("@/lib/agent/loop");
    const run = vi.spyOn(loop, "runLoop").mockResolvedValue({ kind:"draftContent", subject:"libros", language:"de" });
    const draftTitle = "6 libros para Mara";
    const sealed = storeContext(config, job.binding, "draft", auth, {
      draftTitle, visible:[], more:false, filter:{match:null,from:null,through:null},
    });
    let count = 0;
    const base = rpc.getMockImplementation()!;
    rpc.mockImplementation((name,args) => {
      if (name === "wa_agent_context") return {data:{source:"draft",sealed}};
      if (name === "wa_revision_sources") return {data:++count === 1 || live ? ["draft"] : ["other"]};
      return base(name,args);
    });
    try {
      const result = await dialog(client, config, job, auth, {
        command:"text", text:"¿Cuántos libros decía el borrador? Antworte auf Deutsch.", to:config.number,
        context:quoted ? "quote" : undefined,
      });
      expect(run.mock.calls[0][1].conversation?.taskDraft).toBe("current");
      expect(JSON.stringify(run.mock.calls)).not.toContain(draftTitle);
      expect(count).toBe(2);
      expect(result?.text.includes(draftTitle)).toBe(live);
      expect(result?.personalLookup).toBe(true);
      expect(result?.buttons).toBeUndefined();
      expect(calls()).not.toContain("wa_decide");
      expect(calls()).not.toContain("wa_revise");
    } finally { run.mockRestore(); }
  });
