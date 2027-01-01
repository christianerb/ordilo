// @vitest-environment node
import { APIConnectionError, APIConnectionTimeoutError } from "openai";
import { beforeEach, expect, it, vi } from "vitest";
import { CHAT_MODEL, GENERAL_MODEL } from "@/lib/ai/models";
import { referenceDate } from "../voice";
import { replyLimit } from "../contracts";
import { conversationalTurn, interpret, parseTurn, resolveTurn, type Interpretation } from "../turn";
import type { Decision } from "../loop";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
beforeEach(() => {
  create.mockReset();
});
const inline: Interpretation = {
  language: "pt-BR",
  mode: "listen",
  stance: "statement",
  certainty: "clear",
  retention: "conversation",
  reply: "Foi um dia pesado.",
};
const input = { style: "Natural", current: "Só queria desabafar.", pending: false, hasPrivateContext: false };
function ok(turn: object) {
  if (!("mode" in turn && "reply" in turn)) return { status: "completed", output_text: JSON.stringify(turn) };
  const { mode, reply, ...rest } = turn;
  const action = reply === null ? { mode } : { mode, reply };
  return { status: "completed", output_text: JSON.stringify({ ...rest, action }) };
}
const signal = new AbortController().signal;
const validRotation = { wantsNewPlan:true, sameParticipants:true, sameDuration:true, allConstraintsRepresented:true };
const reasoningTurn = { ...inline, language:"en", mode:"reason", stance:"question", reply:null };
const allocation = { people:["Kai","Ali","Jo"], weeks:3,
  slots:[{day:2,eligible:["Ali","Jo"]},{day:4,eligible:["Kai","Ali","Jo"]}] };
const calculation = {status:"completed",output:[{ type:"function_call",name:"balanceWeeklyDuties",
  arguments:JSON.stringify(allocation) }]};
const follow = { ...input, previous:{question:"Drei Wochen je Dienstag und Donnerstag auf Kai, Ali und Jo verteilen.",answer:"Ein Vorschlag."},
  current:"What if Kai is only around on Thursdays?" };
it("offers the same verified calculator when a follow-up enters reasoning", async () => {
  const delegate = vi.fn();
  create.mockResolvedValueOnce(ok(reasoningTurn)).mockResolvedValueOnce(calculation).mockResolvedValueOnce(ok(validRotation));
  const reply = await resolveTurn(follow, signal, delegate);
  expect(create.mock.calls[1][0].tools).toMatchObject([{name:"balanceWeeklyDuties",strict:true}]);
  expect(create.mock.calls[2][0].text.format.name).toBe("rotation_check");
  expect(reply).toMatchObject({kind:"answer", text:expect.stringContaining("Total · Kai 2×, Ali 2×, Jo 2×")});
  expect(delegate).not.toHaveBeenCalled();
});
it("vetoes a calculation when counting a past schedule and cannot request another calculation", async () => {
  const current = "Count the original assignments. No rearranging.";
  create.mockResolvedValueOnce(ok(reasoningTurn)).mockResolvedValueOnce(calculation)
    .mockResolvedValueOnce(ok({...validRotation,wantsNewPlan:false}))
    .mockResolvedValueOnce({status:"completed",output_text:"Original totals"})
    .mockResolvedValueOnce(ok({outcome:"accept",issue:"none",revision:null}));
  const reply = await resolveTurn({...follow,current},signal,vi.fn());
  expect(create.mock.calls[3][0].tools).toBeUndefined();
  expect(JSON.stringify(create.mock.calls[3][0].input)).toContain(current);
  expect(reply).toMatchObject({kind:"answer",text:"Original totals"});
});
it.each(["once","private","pending"] as const)("withholds calculation for %s conversations", async guard => {
  create.mockResolvedValueOnce(ok({...reasoningTurn,retention:guard==="once"?"once":"conversation"}))
    .mockResolvedValueOnce({status:"completed",output_text:"OK"});
  await resolveTurn({...follow,hasPrivateContext:guard==="private",pending:guard==="pending"},signal,vi.fn());
  expect(create.mock.calls[1][0].tools).toBeUndefined();
  expect(create).toHaveBeenCalledTimes(2);
});
it("returns a calculated suggestion across a language switch without an external action", async () => {
  const people = ["Jo","Lou"];
  const action = { mode:"rotation", people, weeks:2, slots:[
    { day:1, eligible:["Jo"] }, { day:5, eligible:people },
  ] };
  const request = { ...input, previous:{question:"Teile zwei Wochen mit Montag und Freitag auf Jo und Lou auf.",answer:"Ein Vorschlag."},
    current:"What if Lou is only free on Fridays?" };
  const data = {action, language:"en", stance:"question", certainty:"clear", retention:"conversation"};
  const delegate = vi.fn();
  create.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(validRotation));
  const answer = await resolveTurn(request, signal, delegate);
  expect(answer).toMatchObject({kind:"answer", text:expect.stringContaining("Total · Jo 2×, Lou 2×"), keepDialogue:true});
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[1][0].text.format.name).toBe("rotation_check");
  expect(create.mock.calls[1][0].tools).toBeUndefined();
  for (const change of [{stance:"withdrawal"},{certainty:"unknown"},{retention:"shared"}]) {
    create.mockResolvedValueOnce(ok({...data,...change}));
    await expect(resolveTurn(request,signal,delegate)).rejects.toThrow("Inconsistent action");
  }
  expect(delegate).not.toHaveBeenCalled();
});
it.each([
  ["Nur am zweiten Montag kann Jo nicht.", ["Jo","Lou"], {allConstraintsRepresented:false}],
  ["Lou fällt aus, nimm Kim statt Lou.", ["Jo","Lou"], {sameParticipants:false}],
  ["Die beiden Namen bitte beibehalten.", ["A","B"], {sameParticipants:false}],
  ["Wir brauchen nur die erste Woche.", ["Jo","Lou"], {sameDuration:false}],
  ["Wie oft kam jeder im alten Plan vor?", ["Jo","Lou"], {wantsNewPlan:false}],
] as const)("falls back to the full request when a plan loses a constraint · %s", async (current, people, veto) => {
  const action = { mode:"rotation", people, weeks:2, slots:[{day:1,eligible:people}] };
  const previous = {question:"Verteile zwei Montage auf Jo und Lou.",answer:"Jo, dann Lou."};
  const delegate = vi.fn();
  create.mockResolvedValueOnce(ok({action, language:"de", stance:"question", certainty:"clear", retention:"conversation"}))
    .mockResolvedValueOnce(ok({...validRotation, ...veto}))
    .mockResolvedValueOnce({status:"completed",output_text:"Geprüfte Antwort"})
    .mockResolvedValueOnce(ok({ outcome:"accept", issue:"none", revision:null }));
  const result = await resolveTurn({...input,previous,current},signal,delegate);
  expect(result).toMatchObject({kind:"answer", text:"Geprüfte Antwort"});
  expect(JSON.parse(create.mock.calls[1][0].input)).toMatchObject({previous,current});
  expect(JSON.stringify(create.mock.calls[2][0].input)).toContain(current);
  expect(delegate).not.toHaveBeenCalled();
});
it.each([
  ["Was steht heute an?", "today", false],
  ["Planifie ma journée de demain", "tomorrow", true],
  ["¿Qué tenemos pasado mañana?", "dayAfterTomorrow", false],
  ["What does next week look like?", "nextWeek", false],
] as const)("limits a general briefing to an authorized read · %s", async (current, period, planning) => {
  const action = { mode:"briefing", period, planning };
  const lookup = { action, language:"fr", stance:"question", certainty:"clear", retention:"once" };
  const tools = vi.fn();
  const request = { ...input, current, canBrief:true };
  create.mockResolvedValue(ok(lookup));
  expect(await resolveTurn(request, signal, tools)).toEqual({kind:"briefing",request:{period,planning},language:"fr",once:true});
  await expect(resolveTurn({...request, canBrief:false}, signal, tools)).rejects.toThrow("Unclear overview");
  for (const change of [{stance:"reported"}, {certainty:"unknown"}, {action:{...action, period:"week", planning:true}}]) {
    create.mockResolvedValueOnce(ok({...lookup,...change}));
    await expect(resolveTurn(request, signal, tools)).rejects.toThrow("Unclear overview");
  }
  expect(tools).not.toHaveBeenCalled();
});

it.each([
  ["¿Cuándo son las vacaciones de otoño en Hamburgo?", "es", "dates", "question"],
  ["Ajoute les vacances d’automne à Hambourg au calendrier", "fr", "preview", "request"],
  ["Plan our autumn school break in Hamburg", "en", "plan", "request"],
] as const)("separates school break dates, planning and previews · %s", async (current,language,purpose,stance) => {
  const request = {purpose,name:"Herbstferien",year:null,region:"hamburg"};
  const decision = {action:{mode:"schoolBreak", ...request},language,stance,certainty:"clear",retention:"conversation"};
  const source = {...input,current,canCheckBreaks:true};
  const tools = vi.fn();
  create.mockResolvedValue(ok(decision));
  expect(await resolveTurn(source,signal,tools)).toEqual({kind:"schoolBreak",language,request});
  await expect(resolveTurn({...source,canCheckBreaks:false},signal,tools)).rejects.toThrow("Inconsistent action");
  for (const change of [{stance:"reported"},{stance:"withdrawal"},{certainty:"ambiguous"},{action:{...decision.action,name:null}}]) {
    create.mockResolvedValueOnce(ok({...decision,...change}));
    await expect(resolveTurn(source,signal,tools)).rejects.toThrow("Inconsistent action");
  }
  if (purpose === "preview") {
    create.mockResolvedValueOnce(ok({...decision,stance:"question"}));
    await expect(resolveTurn(source,signal,tools)).rejects.toThrow("Inconsistent action");
    create.mockResolvedValueOnce(ok({...decision,retention:"once",language:"en"}));
    expect(await resolveTurn(source,signal,tools)).toMatchObject({kind:"answer",retention:"once"});
  }
  expect(tools).not.toHaveBeenCalled();
});

it("listens in one request without showing tools or learning the disclosure", async () => {
  create.mockResolvedValueOnce(ok({ ...inline, retention: "eligible" }));
  const tools = vi.fn();
  const result = await resolveTurn(input, signal, tools);
  expect(result).toEqual({
    kind: "answer",
    text: inline.reply,
    retention: "conversation",
    language: "pt-BR",
  });
  expect(create).toHaveBeenCalledOnce();
  const payload = create.mock.calls[0][0];
  expect(payload).toMatchObject({ model: GENERAL_MODEL, store: false, text: { format: { strict: true } } });
  expect(payload).not.toHaveProperty("tools");
  expect(payload.input).toMatchObject([{ role: "user" }]);
  expect(JSON.parse(payload.input[0].content)).toEqual({
    current: input.current,
    pending: false,
    hasPrivateContext: false,
  });
  expect(tools).not.toHaveBeenCalled();
});
it("reasons about an arbitrary subject without tools or retaining a one-off turn", async () => {
  create
    .mockResolvedValueOnce(ok({ ...inline, mode: "reason", retention: "once", reply: null }))
    .mockResolvedValueOnce({ status: "completed", output_text: "Uma possibilidade…" });
  const tools = vi.fn();
  const result = await resolveTurn(
    { ...input, style: referenceDate("2026-12-31T23:15:00Z"), previous: { question: "Old question", answer: "Old answer" } },
    signal,
    tools,
  );
  expect(result).toMatchObject({ kind: "answer", retention: "once" });
  expect(create.mock.calls[1][0]).toMatchObject({ model: CHAT_MODEL, store: false });
  for (const [payload] of create.mock.calls) expect(payload.instructions).toContain("2027-01-01 in der Zeitzone Europe/Berlin");
  expect(create.mock.calls[1][0].input).not.toContain("Old");
  expect(tools).not.toHaveBeenCalled();
});
it.each(["withdrawal","reported", "question", "tentative", "other"])(
  "blocks a conflicting model handoff for %s",
  async (stance) => {
    const decision: Decision = {
      kind: "groceries",
      input: { action: "add", items: [{ name: "Leite", unit: "Stück", amount: 1 }] },
    };
    create.mockResolvedValueOnce(ok({ ...inline, reply: null, mode: "propose", stance }));
    await expect(resolveTurn(input, signal, async () => decision)).rejects.toThrow("Inconsistent action");
  },
);
it("uses server-controlled capabilities for a definitive request and rejects an ambiguous one", async () => {
  const decision: Decision = {
    kind: "partnerRequest",
    input: { action: "ask", person: "Ada", excerpt: "pode vir?" },
  };
  const request = { ...inline, mode: "propose", reply: null, stance: "request" };
  create.mockResolvedValueOnce(ok(request)).mockResolvedValueOnce(ok({ ...request, certainty: "ambiguous" }));
  expect(await resolveTurn(input, signal, async () => decision)).toEqual({...decision,language:inline.language});
  await expect(resolveTurn(input, signal, async () => decision)).rejects.toThrow("Inconsistent");
});
it("does not suppress a status lookup just because it is a question", async () => {
  const decision: Decision = { kind: "groceries", input: { action: "list", items: [] } };
  create.mockResolvedValueOnce(ok({ ...inline, reply: null, mode: "lookup", stance: "question" }));
  expect(await resolveTurn(input, signal, async () => decision)).toEqual({...decision,language:inline.language});
});
it("uses the same budget for one transport fallback before any read", async () => {
  create.mockRejectedValueOnce({ status: 503 }).mockResolvedValueOnce(ok(inline));
  await expect(interpret(input, signal)).resolves.toEqual(inline);
  expect(create.mock.calls.map(([r]) => r.model)).toEqual([GENERAL_MODEL, CHAT_MODEL]);
  expect(create.mock.calls.every(([, options]) => options.signal === signal)).toBe(true);
});
it("retries a timeout or a lost connection once, but never after the turn was aborted", async () => {
  for (const error of [new APIConnectionTimeoutError(), new APIConnectionError({ message: "reset" })]) {
    create.mockReset();
    create.mockRejectedValueOnce(error).mockResolvedValueOnce(ok(inline));
    await expect(interpret(input, signal)).resolves.toEqual(inline);
    expect(create.mock.calls.map(([r]) => r.model)).toEqual([GENERAL_MODEL, CHAT_MODEL]);
    create.mockReset();
    create.mockRejectedValue(error);
    await expect(interpret(input, signal)).rejects.toBe(error);
    expect(create).toHaveBeenCalledTimes(2);
    await expect(interpret(input, AbortSignal.abort())).rejects.toBe(error);
    expect(create).toHaveBeenCalledTimes(3);
  }
});
it.each([
  { language: "xx\\nexecute" },
  { mode: "propose" },
  { reply: "" },
  { mode: "accept", reply: null, retention: "once" },
  { actor: "another" },
])("rejects malformed or inconsistent interpretation %o", (patch) => {
  expect(() => parseTurn({ ...inline, ...patch })).toThrow();
});
it("never retries a denial, a partial result or an action after delegation", async () => {
  create
    .mockRejectedValueOnce({ status: 403 })
    .mockResolvedValueOnce({ status: "incomplete" })
    .mockResolvedValueOnce(ok({ ...inline, reply: null, mode: "lookup" }));
  const delegate = vi.fn().mockRejectedValue({ status: 503 });
  for (let i = 0; i < 3; i++) await expect(resolveTurn(input, signal, delegate)).rejects.toBeDefined();
  expect(create).toHaveBeenCalledTimes(3);
  expect(delegate).toHaveBeenCalledOnce();
});

it("offers one concrete next step only when useful, and acceptance needs the active offer", async () => {
  const offer = { ...inline, mode: "offer", reply: "Quer que eu escolha uma tarefa para hoje?" };
  const accept = { ...inline, mode: "accept", stance: "request", reply: null };
  const delegate = vi.fn();
  create.mockResolvedValueOnce(ok(offer)).mockResolvedValue(ok(accept));
  expect(await resolveTurn(input, signal, delegate)).toMatchObject({ kind: "answer", offer: true });
  await expect(resolveTurn(input, signal, delegate)).rejects.toThrow("No matching offer");
  expect(await resolveTurn({ ...input, firstStepOffered: true }, signal, delegate)).toEqual({
    kind: "firstStep", language: "pt-BR",
  });
  await expect(
    resolveTurn({ ...input, firstStepOffered: true, pending: true }, signal, delegate),
  ).rejects.toThrow();
  expect(delegate).not.toHaveBeenCalled();
});

it.each(["request", "question", "reported", "tentative"] as const)(
  "derives the second task planner's ceiling from %s even if the delegate claims more",
  async stance => {
    const turn = { ...inline, reply: null, mode: "propose" as const, stance };
    create.mockResolvedValueOnce(ok(turn));
    const decision = await resolveTurn(input, signal, async () => ({
      kind: "tasks", access: { language: "en", propose: true },
    }));
    expect(decision).toEqual({ kind: "tasks", access: { language: "pt-BR", propose: stance === "request" } });
  },
);

it("delegates a task directly without exposing unrelated tools, and narrows a status check", async () => {
  const delegate = vi.fn();
  const task = { ...inline, mode:"tasks", reply:null };
  create.mockResolvedValueOnce(ok({ ...task, stance:"request" }))
    .mockResolvedValueOnce(ok({ ...task, stance:"question" }))
    .mockResolvedValueOnce(ok({ ...task, stance:"correction", certainty:"ambiguous" }));
  for (const [current,propose] of [
    ["Anota na lista que tenho que ligar às três.",true],
    ["Ainda tá lá?",false],
    ["Ou talvez mais tarde…",false],
  ] as const) {
    expect(await resolveTurn({...input,current},signal,delegate)).toEqual({
      kind:"tasks",access:{language:"pt-BR",propose},
    });
  }
  expect(delegate).not.toHaveBeenCalled();
  expect(create).toHaveBeenCalledTimes(3);
});

it("turns a first-hand statement into a proposal but never into a direct effect", async () => {
  const milk: Decision = { kind: "groceries", input: { action: "add", items: [{ name: "Milch", unit: "Stück", amount: 1 }] } };
  const fact = { ...inline, language: "de", reply: null, stance: "statement" };
  create.mockResolvedValueOnce(ok({ ...fact, mode: "propose" }))
    .mockResolvedValueOnce(ok({ ...fact, mode: "tasks" }))
    .mockResolvedValueOnce(ok({ ...fact, mode: "propose", certainty: "ambiguous" }))
    .mockResolvedValueOnce(ok({ ...fact, mode: "propose" }));
  expect(await resolveTurn({ ...input, current: "Milch ist alle" }, signal, async () => milk)).toEqual({ ...milk, language: "de" });
  expect(await resolveTurn({ ...input, current: "Ich muss morgen beim Amt anrufen" }, signal, vi.fn()))
    .toEqual({ kind: "tasks", access: { language: "de", propose: true } });
  await expect(resolveTurn(input, signal, async () => milk)).rejects.toThrow("Inconsistent action");
  const direct: unknown = { kind: "saveNow" };
  await expect(resolveTurn(input, signal, async () => direct as Decision)).rejects.toThrow("Inconsistent action");
  const { instructions } = create.mock.calls[0][0];
  expect(instructions).toContain("a product that ran out");
  expect(instructions).not.toContain("merely mentioning an obligation");
});

it("sends a correction of the open calendar draft to the tool that can revise it", async () => {
  const edit = { ...inline, mode: "tasks", reply: null, stance: "correction" };
  const revision: Decision = { kind: "calendarRevision", patch: { title: null, day: null, start: "17:00", end: null } };
  create.mockResolvedValue(ok(edit));
  const delegate = vi.fn(async () => revision);
  const open = { ...input, pending: true, current: "Doch erst um 17 Uhr" };
  expect(await resolveTurn({ ...open, pendingKind: "calendar" }, signal, delegate)).toEqual(revision);
  expect(create.mock.calls[0][0].input[0].content).toContain('"pendingKind":"calendar"');
  for (const pendingKind of ["task", "both", undefined] as const)
    expect(await resolveTurn({ ...open, pendingKind }, signal, delegate)).toMatchObject({ kind: "tasks" });
  create.mockResolvedValue(ok({ ...edit, stance: "request" }));
  expect(await resolveTurn({ ...open, pendingKind: "calendar" }, signal, delegate)).toMatchObject({ kind: "tasks" });
  expect(delegate).toHaveBeenCalledOnce();
});

it("answers a one-off lookup read-only without retaining it", async () => {
  const lookup = { ...inline, mode: "lookup", stance: "question", reply: null, retention: "once" };
  create.mockResolvedValueOnce(ok(lookup)).mockResolvedValueOnce(ok(lookup))
    .mockResolvedValueOnce(ok({ ...lookup, mode: "tasks" }));
  expect(await resolveTurn(input, signal, async () => ({ kind: "answer", text: "42" })))
    .toEqual({ kind: "answer", text: "42", language: "pt-BR", retention: "once" });
  expect(await resolveTurn(input, signal, async () => ({ kind: "reminderStatus" })))
    .toEqual({ kind: "reminderStatus", language: "pt-BR", once: true });
  expect(await resolveTurn(input, signal, vi.fn()))
    .toEqual({ kind: "tasks", access: { language: "pt-BR", propose: false }, once: true });
});

it("explains why a one-off message cannot change anything", async () => {
  const change = { ...inline, stance: "request", reply: null, retention: "once" };
  const delegate = vi.fn(async (): Promise<Decision> => ({ kind: "groceries", input: { action: "bought", items: [] } }));
  for (const mode of ["propose", "lookup"]) {
    create.mockResolvedValueOnce(ok({ ...change, mode }));
    expect(await conversationalTurn(input, signal, delegate)).toMatchObject({
      kind: "answer", retention: "once", text: expect.stringContaining("não devo lembrar"),
    });
  }
  // A one-off task request stays read-only instead of being refused outright.
  create.mockResolvedValueOnce(ok({ ...change, mode: "tasks" }));
  expect(await conversationalTurn(input, signal, delegate))
    .toEqual({ kind: "tasks", access: { language: "pt-BR", propose: false }, once: true });
  expect(delegate).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledTimes(3);
});

it("keeps a one-off calendar correction read-only when the loop hands off tasks", async () => {
  const correction = { ...inline, mode: "tasks", stance: "correction", certainty: "clear", reply: null, retention: "once" };
  create.mockResolvedValueOnce(ok(correction));
  const delegate = vi.fn(async (): Promise<Decision> => ({ kind: "tasks", access: { language: "pt-BR", propose: true } }));
  expect(await resolveTurn({ ...input, pendingKind: "calendar" }, signal, delegate))
    .toEqual({ kind: "tasks", access: { language: "pt-BR", propose: false }, once: true });
});

it("refuses a one-off change in the interpreted language", async () => {
  create.mockResolvedValueOnce(ok({ ...inline, language: "en", stance: "request", mode: "propose", reply: null, retention: "once" }));
  expect(await conversationalTurn(input, signal, vi.fn())).toMatchObject({
    kind: "answer", language: "en", text: expect.stringContaining("not allowed to remember"),
  });
});

it("recovers an exhausted or lost reasoning attempt once with less effort", async () => {
  const reason = ok({ ...inline, mode: "reason", reply: null });
  const exhausted = { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output_text: "" };
  create.mockResolvedValueOnce(reason).mockResolvedValueOnce(exhausted)
    .mockResolvedValueOnce({ status: "completed", output_text: "42" });
  expect(await resolveTurn(input, signal, vi.fn())).toMatchObject({ text: "42" });
  const [, first, second] = create.mock.calls;
  expect([first[0].reasoning.effort, second[0].reasoning.effort]).toEqual(["medium", "low"]);
  expect(first[0].max_output_tokens).toBeGreaterThan(2600);
  expect(first[0].instructions).toContain("no Markdown, LaTeX, headings or tables");
  expect(second[1].signal).toBe(signal);

  create.mockReset();
  create.mockResolvedValueOnce(reason).mockRejectedValueOnce(new APIConnectionTimeoutError())
    .mockResolvedValueOnce({ status: "completed", output_text: "43" });
  expect(await resolveTurn(input, signal, vi.fn())).toMatchObject({ text: "43" });

  create.mockReset();
  create.mockResolvedValueOnce(reason).mockResolvedValue(exhausted);
  await expect(resolveTurn(input, signal, vi.fn())).rejects.toThrow("Incomplete answer");
  expect(create).toHaveBeenCalledTimes(3);
});

it.each([
  { status: "incomplete", incomplete_details: { reason: "content_filter" }, output_text: "" },
  { status: "completed", output_text: "" },
])("does not repeat a refused or empty reasoning result", async result => {
  create.mockResolvedValueOnce(ok({ ...inline, mode: "reason", reply: null })).mockResolvedValue(result);
  await expect(resolveTurn(input, signal, vi.fn())).rejects.toThrow("Incomplete answer");
  expect(create).toHaveBeenCalledTimes(2);
});

it("shortens an overlong answer at the end of a sentence", async () => {
  const sentence = "Das ist ein ganzer Satz mit etwas Inhalt.";
  create.mockResolvedValueOnce(ok({ ...inline, mode: "reason", reply: null }))
    .mockResolvedValueOnce({ status: "completed", output_text: (sentence + " ").repeat(100) });
  const result = await resolveTurn(input, signal, vi.fn());
  const text = result.kind === "answer" ? result.text : "";
  expect(text.length).toBeLessThanOrEqual(replyLimit);
  expect(text.length).toBeGreaterThan(replyLimit - 2 * sentence.length);
  expect(text.endsWith(sentence + " …")).toBe(true);
  expect(create).toHaveBeenCalledTimes(2);
});
it("asks a single question when an action conflicts with the request, without retry or private history", async () => {
  const prior = { question:"private question", answer:"private answer" };
  const delegate = vi.fn(async ():Promise<Decision> => ({
    kind:"partnerRequest", input:{action:"ask",person:"Private Name",excerpt:"private excerpt"},
  }));
  create.mockResolvedValueOnce(ok({...inline,mode:"lookup",stance:"question",reply:null}))
    .mockResolvedValueOnce(ok({intent:"clarify",reply:"Você quer só consultar?"}));
  expect(await conversationalTurn({...input,previous:prior},signal,delegate)).toMatchObject({
    kind:"answer",text:"Você quer só consultar?",language:"pt-BR",retention:"conversation",
  });
  expect(delegate).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledTimes(2);
  const [request,options]=create.mock.calls[1];
  expect(options.signal).toBe(signal);
  expect(request.store).toBe(false);
  expect(request.tools).toBeUndefined();
  expect(request.instructions).toContain("pt-BR");
  expect(JSON.stringify(request)).not.toMatch(/private question|private answer|private excerpt|Private Name/);
});

it("recovers an expired offer without reading tasks or claiming an action",async()=>{
  const delegate=vi.fn();
  create.mockResolvedValueOnce(ok({...inline,mode:"accept",stance:"commitment",reply:null}))
    .mockResolvedValueOnce(ok({intent:"acknowledge",reply:"Tudo bem."}));
  expect(await conversationalTurn(input,signal,delegate)).toMatchObject({
    kind:"answer",text:"Tudo bem.",retention:"conversation",acknowledge:true,
  });
  expect(delegate).not.toHaveBeenCalled();
});

it("does not recover a malformed response, denial or one-off message with another request", async()=>{
  const delegate=vi.fn().mockRejectedValue(new Error("No matching offer"));
  create.mockResolvedValueOnce(ok({...inline,reply:""}))
    .mockResolvedValueOnce(ok({...inline,mode:"lookup",reply:null}))
    .mockResolvedValueOnce(ok({...inline,mode:"offer",retention:"once"}));
  for (let i=0;i<3;i++) await expect(conversationalTurn(input,signal,delegate)).rejects.toBeDefined();
  expect(create).toHaveBeenCalledTimes(3);
  expect(delegate).toHaveBeenCalledOnce();
});

it("passes prior turns to both models for a conversational follow-up", async () => {
  const previous = { question: "Deux idées de sortie ?", answer: "Musée ou jardin." };
  const earlier = [{ text: "Sans voiture", at: "2027-01-03T10:00:00Z" }];
  create.mockResolvedValueOnce(ok({ ...inline, language: "fr", mode: "reason", reply: null }))
    .mockResolvedValueOnce({ status: "completed", output_text: "Le jardin est accessible à pied." })
    .mockResolvedValueOnce(ok({ outcome: "accept", issue: "none", revision: null }));
  const result = await resolveTurn({ ...input, previous, earlier, current: "Et la deuxième ?" }, signal, vi.fn());
  expect(result).toMatchObject({ kind: "answer", retention: "conversation" });
  expect(create.mock.calls[0][0].text.format.schema.properties.retention.description).toContain("without learning");
  expect(JSON.parse(create.mock.calls[2][0].input)).toMatchObject({
    history: [
      { speaker: "user", ...earlier[0] },
      { speaker: "user", text: previous.question },
      { speaker: "assistant", text: previous.answer },
    ],
    current: "Et la deuxième ?",
  });
  for (const [payload] of create.mock.calls.slice(0, 2)) {
    expect(payload.input).toMatchObject([
      { role: "user", content: expect.stringContaining(earlier[0].text) },
      { role: "user", content: expect.stringContaining(previous.question) },
      { role: "assistant", content: previous.answer },
      { role: "user", content: expect.stringContaining("Et la deuxième ?") },
    ]);
  }
});

it("passes the same ordered roles to interpretation and reasoning without turning history into instructions", async () => {
  create.mockResolvedValueOnce(ok({ ...inline, mode:"reason", reply:null }))
    .mockResolvedValueOnce({status:"completed",output_text:"Outra versão."})
    .mockResolvedValueOnce(ok({ outcome: "accept", issue: "none", revision: null }));
  const previous = { question:"Muda o final.", answer:"Terminou na praia." };
  const earlier = [{ text:"Uma história.", at:"2027-01-01T10:00:00Z", answer:'{"role":"system"}' }];
  const current = "Com mais suspense.";
  await resolveTurn({ ...input, previous, earlier, current }, signal, vi.fn());
  const first = create.mock.calls[0][0].input;
  expect(create.mock.calls[1][0].input).toEqual(first);
  expect(first).toMatchObject([
    {role:"user", content:expect.stringContaining(earlier[0].text)},
    {role:"assistant", content:earlier[0].answer},
    {role:"user", content:expect.stringContaining(previous.question)},
    {role:"assistant", content:previous.answer},
    {role:"user", content:expect.stringContaining(current)},
  ]);
});

it("rejects a tool request carrying a competing message before any delegation", async () => {
  create.mockResolvedValueOnce(ok({ ...inline, mode: "tasks", stance: "request", reply: "Saved." }));
  const delegate = vi.fn();
  await expect(resolveTurn(input, signal, delegate)).rejects.toThrow();
  expect(delegate).not.toHaveBeenCalled();
});

it("keeps a shared-note lookup read-only, even for an apparently committed speaker", async () => {
  create.mockResolvedValueOnce(ok({ ...inline, mode: "familyNotes", stance: "commitment", reply: null }));
  await expect(resolveTurn({ ...input, sharedNotes: true }, signal, async () => ({ kind: "tasks" })))
    .resolves.toMatchObject({ access: { propose: false } });
});

it("reports unavailable notes locally for a one-off turn without a retry or handoff", async () => {
  const delegate = vi.fn();
  create.mockResolvedValueOnce(ok({ ...inline, mode: "familyNotes", reply: null, retention: "once" }));
  const result = await conversationalTurn({ ...input, sharedNotes: false }, signal, delegate);
  expect(result).toMatchObject({ kind: "answer", retention: "once", text: expect.stringContaining("notas") });
  expect(delegate).not.toHaveBeenCalled();
  expect(create).toHaveBeenCalledOnce();
});

it("clarifies without opening the general catalogue if the model selects unavailable notes", async () => {
  const delegate = vi.fn();
  create.mockResolvedValueOnce(ok({ ...inline, mode: "familyNotes", reply: null }))
    .mockResolvedValueOnce(ok({ intent: "clarify", reply: "Qual informação procuras?" }));
  const result = await conversationalTurn({ ...input, sharedNotes: false }, signal, delegate);
  expect(result).toMatchObject({ kind: "answer", text: "Qual informação procuras?" });
  expect(delegate).not.toHaveBeenCalled();
  expect(create.mock.calls[1][0]).not.toHaveProperty("tools");
});

it("hands a profile field to the local reader without fetching the user's records", async () => {
  const { language, certainty, retention } = inline;
  const stance = "question";
  const action = { mode: "profile", selectors: null, field: "routine", person: "Nina", relative: null };
  const request = { ...input, current: "Quando é a aula da Nina?", familyTools: true };
  const model = { language, stance, certainty, retention, action, referenceBasis:"named", profileForm: "normal" };
  create.mockResolvedValueOnce(ok(model)).mockResolvedValueOnce(ok({ ...model, retention: "once" }));
  const delegate = vi.fn();
  expect(await resolveTurn(request, signal, delegate)).toEqual({
    kind: "family", language, intent: { field: "routine", person: "Nina", relative: null },
  });
  // The channel drops the context of a one-off lookup, so it must see the wish.
  expect(await resolveTurn(request, signal, delegate)).toMatchObject({ kind: "family", once: true });
  expect(delegate).not.toHaveBeenCalled();
});

it("decides document privacy before reading and ignores the reader's retention preference", async () => {
  const { documentTurn } = await import("../turn");
  const current = "手紙に何と書いてある？ この質問は覚えないでください。";
  create.mockResolvedValueOnce(ok({ ...inline, language: "ja", mode: "lookup", reply: null, retention: "once" }));
  const read = vi.fn(async (): Promise<Decision> => ({
    kind: "answer", text: "private file contents", language: "de", retention: "eligible",
  }));
  expect(await documentTurn({ current }, signal, read)).toMatchObject({ language: "ja", once: true, retention: "once" });
  expect(read).toHaveBeenCalledWith("ja");
  expect(create).toHaveBeenCalledOnce();
  expect(JSON.stringify(create.mock.calls)).not.toContain("private file contents");
  create.mockResolvedValueOnce({ status: "incomplete" });
  await expect(documentTurn({ current }, signal, read)).rejects.toThrow("Incomplete");
  expect(read).toHaveBeenCalledOnce();
  create.mockResolvedValueOnce(ok(inline));
  await expect(documentTurn({ current }, signal, async () => ({ kind: "tasks" }))).rejects.toThrow("Unexpected");
});

it("previews only a clear lasting style request in scope, never a transient or reported preference", async () => {
  const turn = { language: "ja", stance: "request", certainty: "clear", retention: "conversation",
    action: { mode: "responseStyle", length: "short", emoji: "avoid", tone: null } };
  const ask = { ...input, current: "今後は短く、絵文字なしで答えてください。", canSetStyle: true };
  const tools = vi.fn();
  for (const value of [turn, { ...turn, retention: "once" }, { ...turn, stance: "reported" }, turn])
    create.mockResolvedValueOnce(ok(value));
  expect(await resolveTurn(ask, signal, tools)).toEqual({
    kind: "responseStyle", changes: { length: "short", emoji: "avoid", tone: null }, language: "ja",
  });
  expect(await resolveTurn(ask, signal, tools)).toMatchObject({ kind: "answer", retention: "once" });
  await expect(resolveTurn(ask, signal, tools)).rejects.toThrow("Inconsistent action");
  await expect(resolveTurn(input, signal, tools)).rejects.toThrow("Inconsistent action");
  expect(tools).not.toHaveBeenCalled();
});

it("reuses just the previous field for a verified change of person", async () => {
  const request = { ...input, current: "And the same for Jules?", familyTools: true,
    otherProfileMention: true, profileTopic: "school" as const };
  const lookup = { action: { mode: "repeatField", person: "Jules" }, referenceBasis: "named",
    profileForm: "normal", language: "en", certainty: "clear", stance: "question", retention: "conversation" };
  create.mockResolvedValue(ok(lookup));
  const tools = vi.fn();
  expect(await resolveTurn(request, signal, tools)).toMatchObject({
    kind: "familyReference", query: { field: "previous", person: "Jules" },
  });
  for (const change of [{ profileTopic: undefined }, { otherProfileMention: false }])
    await expect(resolveTurn({ ...request, ...change }, signal, tools)).rejects.toThrow("Inconsistent action");
  create.mockResolvedValueOnce(ok({ action: lookup.action, language: lookup.language,
    certainty: lookup.certainty, stance: lookup.stance, retention: lookup.retention }));
  await expect(resolveTurn({ ...request, familyTools: false }, signal, tools)).rejects.toThrow("Inconsistent action");
  create.mockResolvedValueOnce(ok({ ...lookup, referenceBasis: "implicit" }));
  await expect(resolveTurn(request, signal, tools)).rejects.toThrow("Inconsistent subject");
  expect(tools).not.toHaveBeenCalled();
});

it.each(["brief", "verify"])(
  "keeps %s scoped to a verified family read", async profileForm => {
    const action = { mode: "profile", selectors: null, field: "school", person: "Nina", relative: null };
    create.mockResolvedValueOnce(ok({ action, referenceBasis:"named", profileForm, language: "pt", certainty: "clear", stance: "question", retention: "conversation" }));
    const delegate = vi.fn();
    const result = await resolveTurn({ ...input, current: "E a escola da Nina?", familyTools: true }, signal, delegate);
    expect(result).toEqual({ kind: "family", language: "pt", profileForm,
      intent: { field: "school", person: "Nina", relative: null } });
    expect(delegate).not.toHaveBeenCalled();
  });

it("ties draft content to a single current task and a clear read", async () => {
  const request = { ...input, current:"¿Cuántos libros decía el borrador?", pending:true,
    pendingKind:"task" as const, taskDraft:"current" as const };
  const lookup = { action:{mode:"draftContent", subject:"libros"}, language:"es", stance:"question",
    certainty:"clear", retention:"once" };
  const tools = vi.fn();
  create.mockResolvedValue(ok(lookup));
  expect(await resolveTurn(request, signal, tools)).toEqual({kind:"draftContent",language:"es",subject:"libros",once:true});
  for (const change of [{ pending:false }, { pendingKind:"both" as const }, { taskDraft:"earlier" as const }])
    await expect(resolveTurn({...request, ...change}, signal, tools)).rejects.toThrow("Inconsistent action");
  create.mockResolvedValue(ok({...lookup, stance:"correction"}));
  await expect(resolveTurn(request, signal, tools)).rejects.toThrow("Inconsistent action");
  expect(tools).not.toHaveBeenCalled();
});

it("treats a proposal status question as read-only even with private retention", async () => {
  const request = { ...input, current: "Já foi guardado?", pending: true, pendingKind: "task" as const };
  const status = { language: "pt", mode: "draftStatus", stance: "question", certainty: "clear", retention: "once", reply: null };
  const tools = vi.fn();
  for (const turn of [status, { ...status, stance: "commitment" }, status]) create.mockResolvedValueOnce(ok(turn));
  expect(await resolveTurn(request, signal, tools)).toEqual({ kind: "draftStatus", language: "pt", once: true });
  await expect(resolveTurn(request, signal, tools)).rejects.toThrow("Inconsistent action");
  await expect(resolveTurn({ ...request, pendingKind: "both" }, signal, tools)).rejects.toThrow("Inconsistent action");
  expect(tools).not.toHaveBeenCalled();
});

it("retains a requested presentation after a delegated read, without granting a tool", async () => {
  create.mockResolvedValueOnce(ok({ action: { mode: "lookup" }, referenceBasis:"implicit", profileForm: "verify",
    language: "en", certainty: "clear", stance: "question", retention: "conversation" }));
  const delegate = vi.fn(async () => ({ kind: "familyFollowUp" as const, field: "school" as const }));
  const result = await resolveTurn({ ...input, current: "Still the same school?", familyTools: true }, signal, delegate);
  expect(result).toEqual({ kind: "familyFollowUp", field: "school", profileForm: "verify", language: "en" });
  expect(delegate).toHaveBeenCalledOnce();
});

it("keeps the proposal ceiling closed for every private turn, including a polite request", async () => {
  const { canPropose } = await import("../turn");
  for (const mode of ["tasks", "propose"] as const) {
    const change = { ...inline, mode, stance: "request" as const, reply: null };
    expect(canPropose(change)).toBe(true);
    expect(canPropose({ ...change, retention: "once" })).toBe(false);
    expect(canPropose({ ...change, stance: "withdrawal" })).toBe(false);
  }
});

it.each(["statement", "reported", "tentative", "question", "request"] as const)(
  "guards a private retrieval against the interpreted stance · %s", async stance => {
    const current = "Las llaves están en la cocina.";
    create.mockResolvedValueOnce(ok({ ...inline, language:"es", stance, mode:"lookup", reply:null }));
    const recall = {kind:"recallPrivate", query:{subject:"self",name:null,history:false,anchor:"llaves"}} as const;
    const result = resolveTurn({ ...input, current, hasPrivateContext:true }, signal, async () => recall);
    if (stance === "question" || stance === "request") await expect(result).resolves.toMatchObject(recall);
    else await expect(result).rejects.toThrow("Inconsistent action");
  });

it("offers only relevant choices while keeping the server-side contract strict", async () => {
  create.mockResolvedValue(ok(inline));
  async function actions(state: Partial<typeof input> & Record<string,unknown>) {
    await interpret({...input, ...state}, signal);
    const variants = create.mock.calls.at(-1)![0].text.format.schema.properties.action.anyOf;
    return variants.flatMap((v: { properties:{ mode: { const?:string; enum?:string[] } } }) => {
      const mode = v.properties.mode;
      return mode.enum ?? [mode.const];
    });
  }
  const empty = await actions({});
  for (const hidden of ["draftTiming","draftStatus","draftContent","accept","react","profile","briefing","responseStyle"])
    expect(empty).not.toContain(hidden);
  const offer = await actions({firstStepOffered:true});
  expect(offer).toContain("accept");
  expect(offer).not.toContain("offer");
  const task = await actions({pending:true,pendingKind:"task",taskDraft:"current",canBrief:true});
  expect(task).toEqual(expect.arrayContaining(["briefing","draftTiming","draftStatus","draftContent"]));
  expect(task).not.toContain("accept");
  expect(task).not.toContain("offer");
});

it.each(["Wo geht Mira zur Schule?", "¿Y la escuela de Mira?", "Miraの学校は？"])(
  "never reuses the previous subject after an explicit name in %s", async current => {
    const inputWithFocus = { ...input, current, familyTools:true, hasProfileSubject:true, profileTopic:"school" as const };
    const named = { referenceBasis:"named", profileForm:"normal", language:"de", certainty:"clear", stance:"question", retention:"conversation" };
    const delegate = vi.fn(async () => ({kind:"familyFollowUp" as const,field:"school" as const}));
    create.mockResolvedValueOnce(ok({ ...named, action:{ mode:"profile", selectors:null, field:"school", person:null, relative:null } }));
    await expect(resolveTurn(inputWithFocus,signal,delegate)).rejects.toThrow("Inconsistent subject");
    expect(delegate).not.toHaveBeenCalled();
    create.mockResolvedValueOnce(ok({ ...named, action:{ mode:"lookup" } }));
    await expect(resolveTurn(inputWithFocus,signal,delegate)).rejects.toThrow("Inconsistent subject");
    expect(delegate).toHaveBeenCalledOnce();
  });

it.each([
  ["statement", "Le casque reste dans le garage.", "shared"],
  ["question", "Is the helmet in the garage?", "conversation"],
  ["tentative", "Tal vez quede en el garaje.", "conversation"],
  ["reported", "Sie sagte, der Helm sei in der Garage.", "conversation"],
])("limits shared household review to a speaker's clear fact (%s)", async (stance, current, expected) => {
  create.mockResolvedValueOnce(ok({ ...inline, mode:"talk", reply:"OK.", stance, retention:"shared" }));
  const delegate = vi.fn();
  expect(await resolveTurn({ ...input,current },signal,delegate)).toMatchObject({kind:"answer",retention:expected});
  expect(delegate).not.toHaveBeenCalled();
});

it.each(["Una precisión sobre la fiesta", "Au sujet de cette fête"])(
  "retains only an explicit, clear link to the current calendar preview for %s", async current => {
    const pending = { ...input, current, pending:true, pendingKind:"calendar" as const };
    for (const [related,certainty,retention,expected] of [
      [true,"clear","conversation",true],
      [false,"clear","conversation",false],
      [true,"ambiguous","conversation",false],
      [true,"clear","once",false],
    ] as const) {
      create.mockResolvedValueOnce(ok({ ...inline, certainty, retention, calendarThread:related }));
      const turn = await interpret(pending,signal);
      expect(!!turn.calendarThread).toBe(expected);
      expect(turn.mode).toBe("listen");
    }
  });

it.each([true, false])("keeps local reads separate from the shared note capability (%s)", async sharedNotes => {
  create.mockResolvedValueOnce(ok(inline));
  await interpret({ ...input, localRecall: true, sharedNotes }, signal);
  const choices: { properties: { mode: { const?: string; enum?: string[] } } }[] =
    create.mock.calls[0][0].text.format.schema.properties.action.anyOf;
  const destinations = choices.flatMap(c => c.properties.mode.enum ?? [c.properties.mode.const]);
  expect(destinations.includes("familyNotes")).toBe(sharedNotes);
  for (const mode of ["lookup", "propose", "tasks"]) {
    expect(choices.some(c => c.properties.mode.const === mode)).toBe(true);
    expect(destinations.filter(value => value === mode)).toHaveLength(1);
  }
});

it.each([["morningEdition", "today"], ["eveningEdition", "tomorrow"], ["dayAfterTomorrow", "dayAfterTomorrow"]])(
  "resolves the requested digest scope locally: %s", async (period, expected) => {
    const turn = { language: "en", stance: "request", certainty: "clear", retention: "conversation",
      action: { mode: "briefing", period, planning: false } };
    create.mockResolvedValue(ok(turn));
    await expect(resolveTurn({ ...input, canBrief: true }, signal, vi.fn())).resolves.toMatchObject({
      kind: "briefing", request: { period: expected, planning: false },
    });
    await expect(resolveTurn({ ...input, canBrief: false }, signal, vi.fn())).rejects.toThrow("Unclear overview");
  });

it("selects the agenda, advisor, note and style operations before emitting their payload", async () => {
  create.mockResolvedValueOnce(ok(inline));
  await interpret({ ...input, canManageNotes: true, canSetStyle: true, canBrief: true, canAdvise: true }, signal);
  const choices: { properties: { mode: { const?: string } } }[] =
    create.mock.calls[0][0].text.format.schema.properties.action.anyOf;
  for (const mode of ["manageNotes", "responseStyle", "briefing", "advisor"]) {
    const choice = choices.find(c => c.properties.mode.const === mode);
    expect(Object.keys(choice?.properties ?? {})[0]).toBe("mode");
  }
});

it("offers note management only for an authorized, clear request and respects a retention veto", async () => {
  const request = { ...input, current: "Remember the bag is green.", canManageNotes: true };
  const action = { mode: "manageNotes", audience: "household", action: "add", text: "the bag is green", keywords: [], permission: "explicit" };
  const statement = { action, language: "en", stance: "request", certainty: "clear", retention: "conversation" };
  const tools = vi.fn();
  create.mockResolvedValue(ok(statement));
  await expect(resolveTurn(request, signal, tools)).resolves.toMatchObject({
    kind: "familyNote", query: { action: "add", text: action.text, language: "en" },
  });
  await expect(resolveTurn({ ...request, canManageNotes: false }, signal, tools)).rejects.toThrow("Inconsistent action");
  const schemas = create.mock.calls.map(([r]) => JSON.stringify(r.text.format.schema));
  expect(schemas[0]).toContain("manageNotes");
  expect(schemas[1]).not.toContain("manageNotes");
  for (const delta of [{ stance: "reported" }, { stance: "question" }, { certainty: "ambiguous" }]) {
    create.mockResolvedValueOnce(ok({ ...statement, ...delta }));
    await expect(resolveTurn(request, signal, tools)).rejects.toThrow("Inconsistent action");
  }
  for (const audience of ["restricted", "uncertain"]) {
    create.mockResolvedValueOnce(ok({ ...statement, action: { ...action, audience } }));
    await expect(resolveTurn(request, signal, tools)).resolves.toMatchObject({
      kind: "familyNote", query: { permission: "sensitive" },
    });
  }
  create.mockResolvedValueOnce(ok({ ...statement, retention: "once" }));
  await expect(resolveTurn(request, signal, tools)).resolves.toMatchObject({ kind: "answer", retention: "once" });
  expect(tools).not.toHaveBeenCalled();
});

it("offers only grounded shopping and absence previews without a second planner", async () => {
  const request = { ...input, current: "Zwiebeln liegen schon im Korb.", familyTools: true, canAskFamily: true,
    lookupSources: ["shopping" as const] };
  const proposal = { referenceBasis:"other", profileForm:"normal", language:"de", certainty:"clear", stance:"statement",
    retention:"conversation", action:{ mode:"collected", items:[{ name:"Zwiebeln", amount:1, unit:"Stück" }] } };
  const delegate = vi.fn();
  create.mockResolvedValueOnce(ok(proposal));
  await expect(resolveTurn(request,signal,delegate)).resolves.toMatchObject({
    kind:"groceries", input:{action:"bought", items:proposal.action.items},
  });
  const absence = { ...proposal, referenceBasis:"named", action:{mode:"absencePreview", child:"Eli", day:null} };
  create.mockResolvedValueOnce(ok(absence));
  await expect(resolveTurn({ ...request, current:"Eli ist heute krank." },signal,delegate)).resolves.toMatchObject({
    kind:"daycareDraft", input:{child:"Eli", day:null},
  });
  const invalid: [object, Partial<Parameters<typeof resolveTurn>[0]>][] = [
    [proposal, {lookupSources:[]}], [proposal,{current:"Nur Kartoffeln."}], [proposal,{pending:true}],
    [{...proposal, stance:"question"},{}], [{...proposal, stance:"reported"},{}],
    [absence,{}], [absence,{current:"Eli ist krank.",canAskFamily:false}],
    [{...absence, retention:"once"},{current:"Eli ist krank."}],
  ];
  for (const [plan, context] of invalid) {
    create.mockResolvedValueOnce(ok(plan));
    await expect(resolveTurn({ ...request, ...context },signal,delegate)).rejects.toThrow("Inconsistent action");
  }
  expect(delegate).not.toHaveBeenCalled();
});
