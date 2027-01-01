// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { firstStep } from "../first-step";
import { fixtureTask } from "@/lib/ai/evals/agent-dialog";
import { conversationalTurn } from "../turn";
import { cardCopy, fillCopy } from "../card-copy";
import { GENERAL_MODEL, CHAT_MODEL } from "@/lib/ai/models";
const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
const actor = "test-account-never-forward";
const result = (data: unknown) => ({ status: "completed", output_text: JSON.stringify(data) });
afterEach(() => {
  create.mockReset();
  vi.unstubAllEnvs();
});
function review(verdict: { approved: boolean; issue: string | null; correction: { key: string; text: string } | null },
  changes: Record<string, string | undefined> = {}) {
  return async ({ input }: { input: string }) => {
    const comparisons = Object.fromEntries(Object.keys(JSON.parse(input).original).map(key => [key, "equivalent"]));
    if (verdict.correction) comparisons[verdict.correction.key] = "incorrect";
    return result({ ...verdict, comparisons: { ...comparisons, ...changes } });
  };
}
function translation(patch: Record<string, string | undefined>, approved = true) {
  create
    .mockImplementationOnce(async ({ input }) => result({ ...JSON.parse(input).original, ...patch }))
    .mockImplementationOnce(review({ approved, issue: approved ? null : "Inverted action", correction: null }));
}
it("verifies the static copy once for concurrent requests, then inserts values locally", async () => {
  translation({
    weekly: "{day} ¿Te envío el resumen a las {time} ({zone})?",
    enable: "Activar",
    disable: "Desactivar",
  });
  expect((await cardCopy("schedule", "es-MX")).locale).toBe("de");
  expect(create).not.toHaveBeenCalled();
  const [a, b] = await Promise.all([
    cardCopy("schedule", "es-MX", actor),
    cardCopy("schedule", "es-mx", "second"),
  ]);
  expect(a).toEqual(b);
  expect(a.locale).toBe("es-MX");
  expect(a.labels.enable).toBe("Activar");
  const text = fillCopy(a.labels.weekly, { day: "miércoles", time: "17:42", zone: "Europe/Berlin" });
  expect(text).toBe("miércoles ¿Te envío el resumen a las 17:42 (Europe/Berlin)?");
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls.map(([r]) => r.model)).toEqual([GENERAL_MODEL, CHAT_MODEL]);
  for (const [request] of create.mock.calls) {
    expect(request.store).toBe(false);
    expect(request.tools).toBeUndefined();
    for (const secret of [actor, "17:42", "Europe/Berlin", "miércoles"])
      expect(JSON.stringify(request)).not.toContain(secret);
  }
  expect(await cardCopy("schedule", "es-MX")).toEqual(a);
  expect(create).toHaveBeenCalledTimes(2);
});
it.each([
  { weekly: "{time} {day}" },
  { weekly: "{time} {day} {zone} {day}" },
  { weekly: "{time} {day} {zone} {SECRET}" },
  { disable: "Einschalten" },
  { enable: "a".repeat(21) },
  { enable: "test\u202eOK" },
  { enable: "OK\nNo" },
  { enable: "example.org" },
  { extra: "Invented" },
])("rejects malformed buttons, markup and changed placeholders %#", async (patch) => {
  translation(patch);
  expect((await cardCopy("schedule", "fi", actor)).locale).toBe("de");
  expect(create).toHaveBeenCalledOnce();
});
it("abandons unverified or inverted copy and never caches the failure", async () => {
  translation({ save: "削除", remove: "保存" }, false);
  expect((await cardCopy("timeline", "ja", actor)).labels.save).toBe("Speichern");
  translation({ save: "保存", remove: "削除" });
  expect((await cardCopy("timeline", "ja", actor)).labels.save).toBe("保存");
  expect(create).toHaveBeenCalledTimes(4);
});
it("places dates locally in the translated order and rejects inconsistent verdicts", async () => {
  translation({ until: "{date} tarihine kadar" });
  const { labels } = await cardCopy("timeline", "tr", actor);
  expect(fillCopy(labels.until, { date: "11.02.2027" })).toBe("11.02.2027 tarihine kadar");
  for (const [request] of create.mock.calls) {
    expect(request.input).toContain("{date}");
    expect(request.input).not.toContain("11.02.2027");
  }
  create.mockImplementationOnce(async ({ input }) => result(JSON.parse(input).original))
    .mockImplementationOnce(review({ approved: true, issue: "Ambiguous scope", correction: null }));
  expect((await cardCopy("timeline", "es", actor)).locale).toBe("de");
});

it.each(["incorrect", "uncertain", undefined])("requires every individual label to pass even with global approval (%s)", async status => {
  create.mockImplementationOnce(async ({ input }) => result(JSON.parse(input).original))
    .mockImplementationOnce(review({ approved: true, issue: null, correction: null }, { confirmShared: status }));
  expect((await cardCopy("notes", "sv-SE", actor)).locale).toBe("de");
  expect(create).toHaveBeenCalledTimes(2);
});

it.each([{ remove: "incorrect" }, { cancel: "equivalent", remove: "uncertain" }])(
  "rejects a proposed correction unless it addresses the sole flagged label %#", async changes => {
    create.mockImplementationOnce(async ({ input }) => result(JSON.parse(input).original))
      .mockImplementationOnce(review({ approved: false, issue: "Scope", correction: { key: "cancel", text: "Discard" } }, changes));
    expect((await cardCopy("timeline", "en-IN", actor)).locale).toBe("de");
    expect(create).toHaveBeenCalledTimes(2);
  });

it.each(["notes", "noteReplies"] as const)("keeps the same audience across localization and review of %s", async group => {
  translation({});
  await cardCopy(group, "es-CL", actor);
  expect(create).toHaveBeenCalledTimes(2);
  const [copy, check] = create.mock.calls.map(([r]) => JSON.parse(r.input));
  expect(copy.audience).toContain("one adult");
  expect(check.audience).toBe(copy.audience);
  expect(check.terminology).toBe(copy.terminology);
  expect(JSON.stringify(check)).not.toContain(actor);
});

it("validates a proposed label again in a separate review without its history", async () => {
  create.mockImplementationOnce(async ({ input }) => result(JSON.parse(input).original))
    .mockImplementationOnce(review({ approved:false, issue:"Unclear button", correction:{ key:"cancel", text:"Discard edit" } }))
    .mockImplementationOnce(review({ approved:true, issue:null, correction:null }));
  const copy = await cardCopy("timeline", "en-CA", actor);
  expect(copy.labels.cancel).toBe("Discard edit");
  expect(create).toHaveBeenCalledTimes(3);
  const checked = create.mock.calls[2][0].input;
  expect(JSON.parse(checked).result.cancel).toBe("Discard edit");
  expect(checked).not.toContain("Unclear button");
  expect(checked).not.toContain(actor);
});
it.each([["cancel", "a".repeat(21)], ["until", "no field"], ["madeUp", "Label"]])(
  "rejects an invalid repair locally for %s", async (key, text) => {
    create.mockImplementationOnce(async ({ input }) => result(JSON.parse(input).original))
      .mockImplementationOnce(review({ approved:false, issue:"Invalid", correction:{ key, text } }));
    expect((await cardCopy("timeline", "sv", actor)).locale).toBe("de");
    expect(create).toHaveBeenCalledTimes(2);
  });
it("does not allow a second repair or accept unverified replacements", async () => {
  create.mockImplementationOnce(async ({ input }) => result(JSON.parse(input).original))
    .mockImplementationOnce(review({ approved:false, issue:"Ambiguous", correction:{key:"cancel",text:"Annuler"} }))
    .mockImplementationOnce(review({ approved:false, issue:"Still ambiguous", correction:{key:"cancel",text:"Ignorer"} }));
  expect((await cardCopy("timeline","fr-CA",actor)).locale).toBe("de");
  expect(create).toHaveBeenCalledTimes(3);
});

it("cannot expand inserted values or substitute missing fields", () => {
  expect(fillCopy("{name}", { name: "{time} $&", time: "never" })).toBe("{time} $&");
  expect(() => fillCopy("{name}", {})).toThrow();
});
it("does no work for native language, invalid tags or the rollback switch", async () => {
  for (const tag of [undefined, "de", "de-AT", "es+injection", "en-aa-aa"]) {
    expect((await cardCopy("schedule", tag, actor)).locale).toBe("de");
  }
  vi.stubEnv("ORDILO_TRANSLATE_CARDS", "0");
  expect((await cardCopy("schedule", "es-MX", actor)).locale).toBe("de");
  expect(create).not.toHaveBeenCalled();
});
it("localizes an edit without exposing products, quantities or household information", async () => {
  const { describeEdit } = await import("@/lib/week/edit-preview");
  const { emptyPlan } = await import("@/lib/week/model");
  translation({
    askAdd: "Ajouter à la liste commune ?",
    add: "Ajouter",
    cancel: "Annuler",
    bunch: "bouquet",
  });
  const context = {
    start: "2027-04-04",
    today: "2027-04-04",
    members: [],
    events: [],
    actor,
    id: "fake-operation",
  };
  const result = await describeEdit(
    emptyPlan(),
    context,
    { type: "add", items: [{ name: "Coriandre fraîche", amount: 2.5, unit: "Bund" }] },
    false,
    "fr-FR",
  );
  expect(result).toEqual({
    text: "Ajouter à la liste commune ?\n2,5 bouquet Coriandre fraîche",
    confirm: "Ajouter",
    cancel: "Annuler",
  });
  expect(create).toHaveBeenCalledTimes(2);
  for (const field of ["2027-04-04", "Coriandre", "2.5", "2,5", actor, context.id])
    expect(JSON.stringify(create.mock.calls)).not.toContain(field);
});
it("keeps the recipient a required, non-expandable field", async () => {
  translation({ request: "¿Le pregunto a {name}?", send: "Preguntar", cancel: "Descartar" });
  const { labels } = await cardCopy("partner", "es", "test");
  expect(fillCopy(labels.request, { name: "Noa" })).toBe("¿Le pregunto a Noa?");
  expect(JSON.stringify(create.mock.calls)).not.toContain("Noa");
  translation({ request: "¿Se lo pregunto?" });
  expect((await cardCopy("partner", "es-AR", "test")).locale).toBe("de");
});

it("renders task edits from the server preview with literal private fields", async () => {
  const { localizedTask } = await import("../task-copy");
  translation({
    edit: "Modificar",
    changeTask: "¿Modifico esta tarea?",
    title: "Nuevo título «{value}»",
    before: "Vencía el {date}",
    owner: "Para {name}",
    removeDate: "Quitar la fecha",
  });
  const result = await localizedTask({
    action: "tasks.update", title: "Visita familiar", due: "2027-04-06",
    values: { title: "Prueba {name}", due_date: null, assigned_to: "private-id" },
  }, "es", actor, "Testperson");
  expect(result).toMatchObject({label:"Modificar", locale:"es"});
  expect(result?.text.split("\n")).toEqual(["¿Modifico esta tarea?", "„Visita familiar“",
    "Vencía el 6 de abril de 2027", "Nuevo título «Prueba {name}»", "Quitar la fecha", "Para Testperson"]);
  expect(create).toHaveBeenCalledTimes(2);
  for (const [request] of create.mock.calls)
    expect(JSON.stringify(request)).not.toMatch(/Visita familiar|private-id|Testperson|Prueba|2027/);
});

it("localizes follow-ups on empty and incomplete task lists without sending the question", async () => {
  const { runAgentTurn } = await import("../run");
  translation({ emptySelection: "No open tasks.", partialSelection: "Which tasks?" });
  for (const more of [false, true]) {
    const result = await runAgentTurn({ actor, taskAccess: { language: "en-NZ", propose: false },
      text: "How many of those private errands?", received: "2027-01-03T15:00:00Z", scopes: ["tasks.read"],
      context: { visible: [], more, countedTasks: more ? 3 : 0, filter: { match: null, from: null, through: null } } },
      { list: vi.fn(), get: vi.fn(), plan: async () => [{ action: "list", subset: true, match: null, title: null,
        from: null, through: null, clearDue: false, due: null }] });
    expect(result).toMatchObject({ text: more ? "Which tasks?" : "No open tasks." });
  }
  expect(JSON.stringify(create.mock.calls)).not.toContain("private errands");
});

it("translates only step controls and keeps one-off change requests out of the translator", async () => {
  const title = "Lou {time} 07:15";
  const list = vi.fn().mockResolvedValueOnce({ tasks: [fixtureTask(1, title, "2027-01-08")], nextOffset: null })
    .mockResolvedValueOnce({ tasks: [], nextOffset: null }).mockResolvedValueOnce({ error: "ACTION_FAILED" });
  const now = new Date("2027-01-08T10:00:00Z");
  const source = { list, get: vi.fn() };
  translation({ past: "L’heure de « {title} » est passée.", missing: "Lecture impossible.",
    empty: "Plus rien pour aujourd’hui.", withoutMemory: "Sans mémoire, je ne peux rien modifier." });
  expect((await firstStep(source, now, "fr-CA", actor)).text).toBe("L’heure de « Lou {time} 07:15 » est passée.");
  expect((await firstStep(source, now, "fr-CA", actor)).text).toBe("Plus rien pour aujourd’hui.");
  expect((await firstStep(source, now, "fr-CA", actor)).text).toBe("Lecture impossible.");
  const current = "Note Lucie, ne garde rien.";
  const tools = vi.fn();
  create.mockResolvedValueOnce(result({ language: "fr-CA", action: { mode: "propose" },
    stance: "request", certainty: "clear", retention: "once" }));
  const answer = await conversationalTurn({ current, style: "short", pending: false, hasPrivateContext: false },
    new AbortController().signal, tools, actor);
  expect(answer).toMatchObject({ kind: "answer", retention: "once", text: "Sans mémoire, je ne peux rien modifier." });
  expect(tools).not.toHaveBeenCalled();
  expect(create).toHaveBeenCalledTimes(3);
  for (const [request] of create.mock.calls.slice(0, 2)) {
    for (const privateValue of [title, current, actor, "2027-01-08"]) expect(request.input).not.toContain(privateValue);
  }
  expect(create.mock.calls[2][0].input).not.toContain(actor);
});

it("keeps verified school dates and the identity local and reuses the button language", async () => {
  translation({
    dates:"Hambourg · {name} du {start} au {end} inclus.",
    Herbstferien:"vacances d’automne", confirm:"Inscrire", cancel:"Annuler", saved:"Les vacances sont inscrites.",
  });
  const { labels,locale } = await cardCopy("holidays","fr",actor);
  const values = {name:labels.Herbstferien, start:"11 octobre 2027",end:"22 octobre 2027"};
  expect(fillCopy(labels.dates,values)).toBe("Hambourg · vacances d’automne du 11 octobre 2027 au 22 octobre 2027 inclus.");
  expect((await cardCopy("holidays",locale)).labels.saved).toBe("Les vacances sont inscrites.");
  expect(create).toHaveBeenCalledTimes(2);
  for (const [request] of create.mock.calls) {
    expect(request.input).not.toContain(actor);
    expect(request.input).not.toContain("2027");
  }
});

it("translates a subject clarification without the name, previous reply or household record", async () => {
  translation({ clarify:"De qui parles-tu exactement ?" });
  const result = await cardCopy("subject","fr-CA",actor);
  expect(result.labels.clarify).toBe("De qui parles-tu exactement ?");
  expect(create).toHaveBeenCalledTimes(2);
  expect(JSON.parse(create.mock.calls[0][0].input).original).toEqual({clarify:"Welche Person meinst du genau?"});
  for (const [request] of create.mock.calls) expect(request.input).not.toContain(actor);
});

it("localizes a signed calendar preview without transmitting the event or translating on a tap", async () => {
  const { proposeCalendarAction, calendarAction, resumeCalendar } = await import("@/lib/whatsapp/calendar-actions");
  translation({
    askCreate: "Add {title} on {when}?", allDay: "all day", owner: "owner: {name}",
    place: "Location: {place}", create: "Add", cancel: "Discard", created: "Added.",
  });
  const config = { access: "", secret: "", phoneId: "123", number: "491700000000", verify: "", version: "v23.0", key: "07".repeat(32) };
  const job = { id: 1, lease: "lease", event_key: "a".repeat(64), received_at: "2027-01-01T10:00:00Z" };
  let saved = "";
  const rpc = vi.fn(async (_: string, args: { operation: string; cipher?: string; command?: object }) => {
    if (args.operation === "prepare") {
      saved = args.cipher!;
      return { data: "prepared" };
    }
    if (args.operation === "apply") return { data: "created" };
    return { data: saved };
  });
  const client = { rpc } as unknown as Parameters<typeof proposeCalendarAction>[0];
  const preview = await proposeCalendarAction(client, config, job, "family", {
    action: "create", title: "Lunafest", day: "2027-05-21", location: "Heideweg", responsibleName: "Rin",
  }, undefined, { language: "en-US", actor });
  expect(preview.text).toBe("Add Lunafest on May 21, 2027 all day (owner: Rin)?\nLocation: Heideweg");
  expect(preview.buttons?.map(button => button.title)).toEqual(["Add", "Discard"]);
  expect((await resumeCalendar(client, config, { ...job, attempts: 2 }, "family"))?.text).toBe(preview.text);
  const applied = await calendarAction(client, config, job, {
    command: "button", button: preview.buttons![0].id, context: "sent", text: "", to: config.number,
  }, "family");
  expect(applied?.text).toBe("Added.");
  const write = rpc.mock.calls.at(-1)![1].command;
  expect(write).toMatchObject({ title: "Lunafest", day: "2027-05-21" });
  expect(write).not.toHaveProperty("locale");
  expect(create).toHaveBeenCalledTimes(2);
  for (const secret of [actor, "Lunafest", "Heideweg", "Rin", "2027"])
    expect(JSON.stringify(create.mock.calls)).not.toContain(secret);
});
