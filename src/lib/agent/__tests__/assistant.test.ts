import { expect, it, vi } from "vitest";
import { day, received, fixtureTask } from "@/lib/ai/evals/agent-dialog";
import { readTimeEvidence } from "../calendar-evidence";
import { converse } from "../assistant";
import { runLoop } from "../loop";

vi.mock("../calendar-evidence", () => ({ readTimeEvidence: vi.fn() }));
vi.mock("../loop", () => ({ runLoop: vi.fn() }));
vi.mock("../school-holidays", async original => ({
  ...await original<typeof import("../school-holidays")>(),
  researchHamburg: async () => ({ start: "2027-10-11", end: "2027-10-22" }),
}));
const profile = { preferences: { home: "Hamburg", short: true, emojis: false }, revision: null };
const reads = { list: vi.fn(async () => ({ tasks: day, nextOffset: null })), get: vi.fn() };
const signal = new AbortController().signal;

it("pairs free dates with their weekdays across a year boundary without retaining the calendar result", async () => {
  const period = { from:"2027-12-30", through:"2028-01-02" };
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    const data = await input.reads.busyDays.read(period, signal);
    expect(data).toEqual({ ...period, occupied:["2027-12-31"], freeCalendarDays:[
      {date:"2027-12-30",weekday:"Thursday"}, {date:"2028-01-01",weekday:"Saturday"},
      {date:"2028-01-02",weekday:"Sunday"},
    ] });
    return { kind:"answer", text:"Thursday, Saturday and Sunday" };
  });
  const result = await converse({ actor:"actor", profile, reads, received, text:"Any free days left?",
    calendar:async () => ["2027-12-31"] });
  expect(result?.refs?.exchange.answer).toBe("");
});

it.each([true,false])("shares tone, brevity and emoji settings with the tool-free pass for voice %s", async voiceNote => {
  const prefs = { ...profile.preferences, tone: "warm" as const };
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    for (const prompt of [input.instructions, input.conversation?.style]) {
      expect(prompt).toContain("Schreib locker");
      expect(prompt).toContain("zwei kurze Sätze");
      expect(prompt).toContain("Keine Emojis");
      expect(prompt).toContain("Höflichkeit");
    }
    expect(input.conversation?.style.includes("Sprachnachricht")).toBe(voiceNote);
    expect(input.conversation?.style).not.toContain(prefs.home);
    return { kind:"answer", text:"Voilà." };
  });
  await converse({ actor:"actor", received, text:"Tu peux le raccourcir ?", voiceNote,
    profile:{ ...profile, preferences:prefs }, reads });
});

it("anchors tool-free conversations to the incoming Berlin day", async () => {
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.conversation?.style).toContain("2027-07-01 in der Zeitzone Europe/Berlin");
    return { kind: "answer", text: "Two days." };
  });
  await converse({ actor:"actor", received:"2027-06-30T22:05:00Z", text:"How long until July 3?", profile, reads });
});

it.each([["Trag die bitte ein", 2027], ["Trag die bitte für 2028 ein", 2028]] as const)(
  "passes the requested year to the fresh holiday lookup for %s", async (text, year) => {
    vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
      expect(input.conversation?.previousBreak).toEqual({name:"Herbstferien",year:2027});
      return { kind:"schoolBreak",request:{purpose:"preview",name:"Herbstferien",region:"hamburg",year},language:"de" };
    });
    const previous = { question: "Wann sind Herbstferien?", answer: "Im Oktober 2027", revision: null,
      holiday: { name: "Herbstferien", year: 2027 } };
    const result = await converse({ actor: "actor", profile, reads, received, text, previous, canCheckBreaks:true });
    expect(result?.schoolBreak).toEqual({ purpose:"preview",name:"Herbstferien",region:"hamburg",year });
  });

it.each([
  [false, true, true, true, []],
  [true, false, false, true, []],
  [true, true, false, true, ["personalDetail"]],
  [true, false, true, true, ["memorySource"]],
  [true, true, true, false, ["personalDetail"]],
  [true, true, true, true, ["personalDetail", "memorySource"]],
] as const)("limits personal lookup hints to the authorized tools (%s, %s, %s, %s)",
  async (allowFamily, allowFamilyDetails, allowFamilyFollowUp, allowFamilySource, expected) => {
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      expect(input.conversation?.lookupSources).toEqual(expected);
      return { kind: "answer", text: "OK" };
    });
    await converse({ actor: "actor", profile, reads, received, text: "How do you know?",
      allowFamily, allowFamilyDetails, allowFamilyFollowUp, allowFamilySource });
  });

it("offers the interpreter the actual lookup domains without prefetching records", async () => {
  const searchDocuments = vi.fn();
  const familyContext = vi.fn();
  const calendar = vi.fn();
  for (const enabled of [true, false]) {
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      expect(input.conversation?.lookupSources).toEqual(enabled
        ? ["documents", "shopping", "pantry", "calendar"] : []);
      expect(input.conversation?.sharedNotes).toBe(true);
      return { kind: "answer", text: "OK" };
    });
    await converse({ actor: "actor", profile, reads, received, text: "What do you have on file?", familyContext,
      ...(enabled && { searchDocuments, calendar, allowHousehold: true }) });
  }
  for (const fetch of [searchDocuments, familyContext, calendar]) expect(fetch).not.toHaveBeenCalled();
});

it("allows prioritization from the oldest open deadline without changing bounded calendar queries", async () => {
  const list = vi.fn(async () => ({
    tasks: [fixtureTask(78, "Private title", "2024-01-02"), fixtureTask(79, "Undated", null)], nextOffset: null,
  }));
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    const range = { from: null, through: "2026-03-05" };
    const deadlines = await input.reads.deadlines.read(range, signal);
    expect(deadlines).toEqual({ dates: ["2024-01-02"], incomplete: false });
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ through: range.through, status: "open" }));
    expect(input.reads.busyDays.input.safeParse(range).success).toBe(false);
    expect(await input.reads.deadlines.read({ ...range, from: "2026-03-06" }, signal)).toEqual({ unavailable: true });
    expect(list).toHaveBeenCalledOnce();
    return { kind: "answer", text: "Private result" };
  });
  const result = await converse({ actor: "actor", profile, reads: { ...reads, list }, received,
    calendar: async () => [], text: "Where should I start?" });
  expect(result?.refs?.exchange.answer).toBe("");
});

it("chains public dates and private deadline counts without sending task titles, IDs or actor to the model", async () => {
  vi.mocked(runLoop).mockResolvedValueOnce({
    kind:"schoolBreak",request:{purpose:"plan",name:"Herbstferien",region:"unspecified",year:null},language:"de",
  });
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.researchOnly).toBe(true);
    expect(Object.keys(input.reads)).toEqual(["deadlines"]);
    expect(input.message).not.toContain("actor-id");
    expect(input.message).toContain("2027-10-11");
    expect(await input.reads.deadlines.read({from:"2027-10-10",through:"2027-10-22"},signal)).toEqual({unavailable:true});
    const deadlines = await input.reads.deadlines.read({ from: "2027-10-11", through: "2027-10-22" }, signal);
    expect(JSON.stringify(deadlines)).not.toContain(day[0].title);
    expect(JSON.stringify(deadlines)).not.toContain(day[0].id);
    expect(deadlines).toMatchObject({ incomplete: false });
    return { kind: "answer", text: "Wollt ihr ans Meer?" };
  });
  const result = await converse({ actor: "actor-id", profile, reads, received, canCheckBreaks:true, text: "Wie sieht es in den Herbstferien aus?" });
  expect(result?.text).toBe("Wollt ihr ans Meer?");
  expect(reads.list).toHaveBeenCalledOnce();
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    // A reply built from deadlines can contain private dates. Only the public period survives.
    expect(JSON.parse(input.message).previous.answer).toBe("Herbstferien Hamburg 2027-10-11 – 2027-10-22");
    expect(input.message).not.toContain("Wollt ihr ans Meer?");
    return { kind: "tasks" };
  });
  expect(await converse({ actor: "actor-id", profile, reads, received,
    text: "Setz Mallorca auf die Liste", previous: result?.refs?.exchange })).toBeUndefined();
});

it.each([
  ["Quand sont les vacances d’automne ?", "unspecified",undefined],
  ["¿Podemos planear las vacaciones de otoño en Baviera?", "other","Hamburg"],
] as const)("never plans with a missing or conflicting region · %s", async (text,region,home) => {
  const request = {purpose:"plan",name:"Herbstferien",region,year:null} as const;
  const calendar = vi.fn();
  vi.mocked(runLoop).mockResolvedValueOnce({kind:"schoolBreak",language:"fr",request});
  const result = await converse({ actor:"actor", received, text, reads, calendar, canCheckBreaks:true,
    profile:{ ...profile,preferences:{...profile.preferences,home} } });
  expect(result?.schoolBreak).toEqual(request);
  expect(calendar).not.toHaveBeenCalled();
  vi.mocked(runLoop).mockResolvedValueOnce({kind:"schoolBreak",language:"fr",request});
  await expect(converse({actor:"actor", received,text,reads,profile,isolated:true,canCheckBreaks:true}))
    .rejects.toThrow("Unexpected school break");
});

it("resumes only a server-bound period on a location answer and retains the language", async () => {
  const request = {purpose:"region",region:"hamburg"} as const;
  const args = {actor:"actor", received, text:"Hamburg", reads, profile, canCheckBreaks:true};
  vi.mocked(runLoop).mockResolvedValueOnce({kind:"schoolBreak",language:"fr",request});
  await expect(converse(args)).rejects.toThrow("No pending school break");
  vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
    expect(input.conversation).toMatchObject({awaitingRegion:true,language:"fr"});
    expect(JSON.stringify(input.conversation)).not.toContain("Herbstferien");
    return {kind:"schoolBreak",language:"fr",request};
  });
  const result = await converse({...args, pendingBreak:{purpose:"dates",name:"Herbstferien",year:2028,language:"fr"}});
  expect(result).toMatchObject({
    schoolBreak:{name:"Herbstferien",year:2028,purpose:"dates",region:"hamburg"},cardLanguage:"fr",
  });
});

it("carries planning constraints through a region answer only for the resumed request", async () => {
  const original = { text:"Busca dos días laborables libres consecutivos.", at:received };
  const pendingBreak = { purpose:"plan",name:"Herbstferien",year:2027,language:"es",original } as const;
  for (const resume of [true,false]) {
    const current = resume ? "Hamburgo" : "Compare our summer plans with the autumn break in Hamburg";
    const request = resume ? {purpose:"region",region:"hamburg"} as const :
      {purpose:"plan",region:"hamburg",name:"Herbstferien",year:2027} as const;
    vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
      expect(JSON.stringify(input.conversation)).not.toContain(original.text);
      return {kind:"schoolBreak",language:"es",request};
    });
    vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
      const plan = JSON.parse(input.message);
      expect(plan.current).toBe(current);
      expect(plan.originalPlan).toEqual(resume ? original : undefined);
      expect(plan.verifiedBreak).toContain("2027-10-11");
      expect(input.researchOnly).toBe(true);
      return {kind:"answer",text:"Entendido."};
    });
    await converse({actor:"actor",received,text:current,reads,profile,canCheckBreaks:true,pendingBreak});
  }
});

it("asks for keywords instead of inventing consent or prices after a blocked search", async () => {
  vi.stubEnv("ORDILO_AGENT_WEB", "1");
  try {
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      const result = await input.reads.searchWeb.read({ keywords: ["Wunderland", "Eintrittspreise"] }, signal);
      expect(result).toEqual({ needsPublicKeywords: true, retryWithOriginalWords: true });
      return { kind: "answer", text: "Stimme den Suchbedingungen zu. Es kostet 10 €." };
    });
    const answer = await converse({ actor: "actor", profile, reads, received, privateNames: async () => ["Jens"],
      text: "Was kostet der Eintritt ins Miniatur Wunderland Hamburg für Erwachsene?" });
    expect(answer?.text).toContain("Stichwörter");
    expect(answer?.text).not.toMatch(/Suchbedingungen|€/);
    expect(answer?.refs).toBeUndefined();
  } finally { vi.unstubAllEnvs(); }
});

it("keeps the chat and remembered answer free from double asterisks", async () => {
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "answer", text: "Am **Montag** oder **Dienstag**?\n\nQuellen: https://example.org" });
  const result = await converse({ actor: "actor", profile, reads, received, text: "Wann?" });
  expect(result?.text).toBe("Am Montag oder Dienstag?");
  expect(result?.refs?.exchange?.answer).toBe(result?.text);
});

it.each([" (Quelle: hamburg.de).", ". [1]", ".\nQuellen\n• hamburg.de",
  ".\nIm Browser gelesen (API daten.de) · hamburg.de"])("keeps citations out of chat and memory for %s", async suffix => {
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "answer", text: "Geöffnet bis 18 Uhr" + suffix });
  const result = await converse({ actor: "actor", profile, reads, received, text: "Wann?" });
  expect(result?.text).toBe("Geöffnet bis 18 Uhr.");
  expect(result?.refs?.exchange?.answer).toBe(result?.text);
});

it("isolates background research from private tools and rejects ungrounded results", async () => {
  vi.stubEnv("ORDILO_AGENT_WEB", "1");
  try {
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      expect(input.reads.searchWeb).toBeDefined();
      expect(input.reads.deadlines).toBeUndefined();
      expect(input.reads.busyDays).toBeUndefined();
      expect(input.allowReminder).toBe(false);
      return { kind: "answer", text: "Erfunden" };
    });
    const answer = await converse({ actor: "actor", received, profile, reads, researchOnly: true,
      text: "Recherchiere im Hintergrund: Erinnere mich an den Ausflug", calendar: async () => [], privateNames: async () => [] });
    expect(answer?.text).toContain("keine verlässlichen");
  } finally { vi.unstubAllEnvs(); }
});

it.each(["Ping me in twenty minutes about the laundry", "Avísame a las seis", "Ricordamelo domani", "Bitte gib mir später Bescheid"])(
  "offers the same tools independent of input language (%s)", async text => {
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      expect(input.allowReminder).toBe(true);
      return { kind: "answer", text: "Wann genau?" };
    });
    expect((await converse({ actor: "actor", received, profile, reads, text }))?.reminderOffer).toBeUndefined();
  });

it("signals a local subject without its identity only on permitted private turns", async () => {
  for (const allowFamily of [false,true]) {
    vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
      expect(input.allowFamilyFollowUp).toBe(allowFamily);
      expect(input.conversation?.language).toBe(allowFamily ? "it" : undefined);
      expect(input.instructions.includes("familyFollowUp")).toBe(allowFamily);
      expect(JSON.parse(input.message)).not.toHaveProperty("previous");
      return allowFamily ? { kind: "familyFollowUp", field: "routine" } : { kind: "tasks" };
    });
    const answer = await converse({ actor: "actor", profile, reads, received, text: "Et ses habitudes ?",
      allowFamily, allowFamilyFollowUp: true, profileLanguage:"it" });
    expect(answer?.familyFollowUp).toBe(allowFamily ? "routine" : undefined);
  }
});

it.each([true,false])("only signals a repeatable field for an allowed continuation (%s)", async allowed => {
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.instructions.includes("Das vorige Thema kann lokal wiederverwendet werden")).toBe(allowed);
    return { kind:"answer", text:"Welche Person meinst du?" };
  });
  await converse({ actor:"actor", received, profile, reads, text:"¿Y ella?",
    allowFamily:true, allowFamilyFollowUp:allowed, canRepeatField:true });
});

it("offers public research despite a matching private topic, without inserting its contents", async () => {
  const {hasLocalHit} = await import("../plan-search");
  const text = "Welche Reisewarnungen gelten für meinen Urlaub in Japan?";
  const memory = {version:1 as const, notes:[],topics:[{name:"Urlaub",status:"Private Unterkunft",day:"2026-01-01"}]};
  vi.stubEnv("ORDILO_AGENT_WEB", "1");
  try {
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      expect(input.allowRecall).toBe(true);
      expect(input.reads.searchWeb).toBeDefined();
      expect(input.message).not.toContain("Private Unterkunft");
      return {kind:"answer", text:"Ok"};
    });
    await converse({actor:"actor", received, profile:{...profile,revision:crypto.randomUUID()}, reads,
      text, allowRecall:hasLocalHit(memory,text), privateNames:async()=>["Mia"]});
  } finally { vi.unstubAllEnvs(); }
});

it("returns a calendarOffer when allowCalendarProposal is enabled and exposes privacy-safe dayAvailability", async () => {
  const proposal = {
    action: "create" as const,
    title: "Kinderarzt",
    day: "2027-10-12",
    start: "14:00",
    end: "15:00",
    newDay: null,
    repeat: "none" as const,
  };
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "calendarProposal", proposal });
  const offered = await converse({ actor: "actor", profile, reads, received, text: "Trag Kinderarzt ein", allowCalendarProposal: true });
  expect(offered?.calendarOffer).toEqual(proposal);

  const timedTasks = {
    list: vi.fn(async () => ({ tasks: [{ ...day[0], title: "15:00 Geheim" }], nextOffset: null })),
    get: vi.fn(),
  };
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    const avail = await input.reads.dayAvailability.read({ day: "2027-10-12" }, signal);
    expect(avail).toEqual({
      day: "2027-10-12",
      hasAllDay: false,
      busyIntervals: [{ start: "10:00", end: "11:00" }],
      routineTimes: ["16:00"],
      taskTimes: ["15:00"],
      openTaskCount: 1,
      incomplete: false,
    });
    expect(JSON.stringify(avail)).not.toContain("Geheim");
    expect(JSON.stringify(avail)).not.toContain(day[0].id);
    return { kind: "answer", text: "Zwischen 11 und 15 Uhr ist frei." };
  });
  const checked = await converse({
    actor: "actor",
    profile,
    reads: timedTasks,
    received,
    text: "Wann habe ich am 12.10. Luft?",
    daySlots: async () => ({ hasAllDay: false, busyIntervals: [{ start: "10:00", end: "11:00" }], routineTimes: ["16:00"] }),
  });
  expect(checked?.calendarRead).toBe(true);
  expect(checked?.refs?.exchange?.answer).toBe("");
});

it("exposes searchDocuments on private turns, marks fileSearch when used, and omits it in researchOnly", async () => {
  const searchDocuments = vi.fn(async () => ({
    documents: [{ title: "Mietvertrag", documentType: "contract", summary: "Kündigungsfrist 3 Monate", facts: [], passages: ["Die Kündigungsfrist beträgt 3 Monate."] }],
    totalMatches: 1,
  }));

  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.reads.searchDocuments).toBeDefined();
    const res = await input.reads.searchDocuments.read({ query: "Mietvertrag Kündigungsfrist" }, signal);
    expect(res).toMatchObject({ totalMatches: 1 });
    return { kind: "answer", text: "Laut eurem Mietvertrag beträgt die Kündigungsfrist 3 Monate." };
  });

  const answer = await converse({
    actor: "actor",
    profile,
    reads,
    received,
    text: "Welche Kündigungsfrist hat unser Mietvertrag?",
    searchDocuments,
  });
  expect(searchDocuments).toHaveBeenCalledWith("Mietvertrag Kündigungsfrist");
  expect(answer?.fileSearch).toBe(true);
  expect(answer?.text).toContain("Mietvertrag");

  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.reads.searchDocuments).toBeUndefined();
    return { kind: "answer", text: "Keine Quellen" };
  });
  await converse({
    actor: "actor",
    profile,
    reads,
    received,
    text: "Öffentliche Recherche",
    researchOnly: true,
    searchDocuments,
  });
});

it("exposes familyContext on private non-isolated turns, carries revisions when read, and handles natural proactiveSetting", async () => {
  const familyContext = vi.fn(async () => ({
    summary: "Familie: Christian, Anna, Mia\n- Kinderarzt: Dr. Müller\n- Mia mag keine Walnüsse",
    hasMemory: true,
    familyRevision: "fam-rev-1",
    familyMemoryRevision: "mem-rev-1",
  }));

  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.reads.familyContext).toBeDefined();
    const res = await input.reads.familyContext.read({}, signal);
    expect(res).toEqual({ memory: "Familie: Christian, Anna, Mia\n- Kinderarzt: Dr. Müller\n- Mia mag keine Walnüsse" });
    return { kind: "answer", text: "Euer Kinderarzt ist Dr. Müller." };
  });

  const answer = await converse({
    actor: "actor",
    profile,
    reads,
    received,
    text: "Wie hieß nochmal unser Kinderarzt?",
    familyContext,
  });
  expect(familyContext).toHaveBeenCalledTimes(1);
  expect(answer?.familyRevision).toBe("fam-rev-1");
  expect(answer?.familyMemoryRevision).toBe("mem-rev-1");

  // Omitted on isolated or researchOnly turns
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.reads.familyContext).toBeUndefined();
    return { kind: "answer", text: "OK" };
  });
  await converse({
    actor: "actor",
    profile,
    reads,
    received,
    text: "Weitergeleitete Nachricht",
    isolated: true,
    familyContext,
  });

  // Natural proactiveSetting mapping
  vi.mocked(runLoop).mockResolvedValueOnce({
    kind: "proactiveSetting",
    setting: { kind: "weekly", enabled: true, day: 0, time: "19:00" },
  });
  const proactive = await converse({
    actor: "actor",
    profile,
    reads,
    received,
    text: "Schick mir sonntags abends gegen 19 Uhr immer den Wochenüberblick",
    allowProactive: true,
  });
  expect(proactive?.proactiveCommand).toEqual({
    kind: "weekly",
    enabled: true,
    day: 0,
    time: "19:00",
  });
});

it.each([true, false])("only forces a hidden plan lookup when a visible correction is absent (visible=%s)", async visible => {
  const revision = crypto.randomUUID();
  const question = "Wir nehmen doch den Zug statt der Fähre.";
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(JSON.parse(input.message).previous?.question).toBe(visible ? question : undefined);
    expect(input.previousPlan).toBe(true);
    expect(input.instructions.includes("MUSST du recallPrivate mit subject previous")).toBe(!visible);
    return { kind: "answer", text: "Die Abfahrt ist noch offen." };
  });
  await converse({ actor: "actor", profile: { ...profile, revision }, reads, received,
    text: "Wann genau fährt der?", allowRecall: true, previousPlan: true,
    previous: visible ? { question, answer: "Also der Zug.", revision, received } : undefined });
});

it("does not use a shared revision as the recipient's personal delivery revision", async () => {
  const shared = crypto.randomUUID();
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.allowRecall).toBe(true);
    expect(input.previousPlan).toBe(false);
    await input.reads.familyContext.read({}, signal);
    return { kind: "answer", text: "Der Zug." };
  });
  const result = await converse({
    actor: "actor", reads, received, text: "Wie fahren wir?", allowRecall: true,
    profile: { ...profile, revision: shared, personalRevision: null, contextRevision: null },
    familyContext: async () => ({ hasMemory: true, summary: "Zug", familyMemoryRevision: shared }),
  });
  expect(result?.memoryRevision).toBeUndefined();
  expect(result?.familyMemoryRevision).toBe(shared);
});

it("keeps an unresolved family detail out of the institution reader in any language", async () => {
  vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
    expect(input.conversation).toMatchObject({familyTools:true,hasProfileSubject:true,profileTopic:"school"});
    return { kind:"answer", text:"No sé quién es." };
  });
  const result = await converse({ actor:"actor", received, profile, reads, text:"¿Quién es su profesora?",
    profileTopic:"school", allowFamily:true, allowFamilyFollowUp:true });
  expect(result?.text).toBe("No sé quién es.");
  expect(result?.familyFollowUp).toBeUndefined();
});

it("does not carry a shopping topic or proactive changes into an isolated turn", async () => {
  for (const isolated of [false, true]) {
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      expect(input.allowHousehold).toBe(!isolated);
      expect(input.allowProactive).toBe(!isolated);
      expect(input.conversation?.previousList).toBe(isolated ? undefined : "shopping");
      expect(JSON.parse(input.message).previousList).toBe(isolated ? undefined : "shopping");
      return { kind: "answer", text: "Was möchtest du damit machen?" };
    });
    await converse({ actor: "actor", profile, reads, received, text: "Und morgen?",
      allowHousehold: true, previousList: "shopping", allowProactive: true, isolated });
  }
});

it("drops a prior shopping result from both decisions when shopping is unavailable", async () => {
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.conversation).toBeDefined();
    expect(input.conversation?.previousList).toBeUndefined();
    expect(input.conversation?.hasPrivateContext).toBe(true);
    expect(JSON.parse(input.message).previousList).toBeUndefined();
    return { kind: "answer", text: "Which list?" };
  });
  await converse({ actor: "actor", profile, reads, received, text: "And tea?", previousList: "shopping" });
});

it.each(["Was haben wir zuletzt hochgeladen?", "Which file did we upload last?"])("offers private upload metadata for %s", async text => {
  const latestDocument = vi.fn(async () => ({ document: null }));
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    await input.reads.latestDocument.read({ includeSummary:false }, signal);
    return { kind: "answer", text: "Keine Datei gefunden." };
  });
  const result = await converse({ actor: "actor", profile, reads, received, text, latestDocument });
  expect(result?.fileSearch).toBe(true);
  expect(latestDocument).toHaveBeenCalledWith(false);
});

it.each(["latestDocument", "searchDocuments", "calendar", "familyContext"] as const)(
  "gives both model passes a fresh %s reference without its answer", async lookup => {
    const base = {
      actor: "actor", profile, reads, received, text: "Can you check this?",
      familyContext: async () => ({ summary: "private result", hasMemory: true }),
      latestDocument: async () => ({ document: null }),
      searchDocuments: async () => ({ documents: [], totalMatches: 0 }),
      calendar: async () => [],
    };
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      if (lookup === "calendar")
        await input.reads.busyDays.read({ from: "2027-01-03", through: "2027-01-09" }, signal);
      else if (lookup === "familyContext") await input.reads.familyContext.read({}, signal);
      else if (lookup === "latestDocument") await input.reads.latestDocument.read({ includeSummary: false }, signal);
      else await input.reads.searchDocuments.read({ query: "sample" }, signal);
      return { kind: "answer", text: "private result" };
    });
    const previous = (await converse(base))?.refs?.exchange;
    expect(previous?.answer).toBe("");
    for (const [change, expected] of [
      [{}, lookup],
      [{ calendar: undefined, latestDocument: undefined, searchDocuments: undefined, familyContext: undefined }, undefined],
      [{ profile: { ...profile, revision: crypto.randomUUID() } }, undefined],
      [{ received: new Date(Date.parse(received) + 1800000).toISOString() }, undefined],
      [{ isolated: true }, undefined],
    ] as const) {
      vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
        expect(input.conversation?.previousLookup).toBe(expected);
        expect(!!input.conversation?.hasPrivateContext).toBe(!!expected);
        expect(JSON.parse(input.message).previousLookup).toBe(expected);
        expect(JSON.stringify(input)).not.toContain("private result");
        return { kind: "answer", text: "Another topic." };
      });
      const next = await converse({ ...base, previous, text: "Et le premier ?", ...change });
      expect(next?.refs?.exchange.lookup).toBeUndefined();
    }
  },
);

it("retains a single queried day only while fresh without carrying calendar results", async () => {
  const calendar = async () => [];
  const base = { actor:"actor",profile,reads,received,calendar,text:"Ist der Tag frei?" };
  vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
    await input.reads.busyDays.read({from:"2027-01-03",through:"2027-01-03"},signal);
    return {kind:"answer",text:"Private availability"};
  });
  const previous = (await converse(base))?.refs?.exchange;
  expect(previous?.answer).toBe("");
  for (const [seconds,expected] of [[15,"2027-01-03"],[1801,undefined]] as const) {
    vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
      expect(JSON.parse(input.message).previousCalendarDay).toBe(expected);
      expect(input.message).not.toContain("Private availability");
      return {kind:"answer",text:"OK"};
    });
    await converse({...base,previous,received:new Date(Date.parse(received)+seconds*1000).toISOString()});
  }
});

it("combines counts without returning revision data to the model or retaining private results", async () => {
  const requestCounts = async () => ({incoming:2,outgoing:1,familyRevision:"family",familyMemoryRevision:"shared"});
  const weekVersion = {revision:"snapshot",legacy:null,profiles:false};
  const shoppingOverview = async () => ({open:4,weekVersion});
  const completedCount = async () => 3;
  const base = { actor:"actor",profile,reads,received,text:"Überblick?",allowHousehold:true as const,
    allowFamily:true,requestCounts,shoppingOverview,completedCount };
  vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
    expect(await input.reads.requestCounts.read({},signal)).toEqual({incoming:2,outgoing:1});
    expect(await input.reads.shoppingOverview.read({},signal)).toEqual({openItems:4});
    expect(await input.reads.completedCount.read({day:"2027-01-03"},signal)).toEqual({day:"2027-01-03",completed:3});
    return {kind:"answer",text:"Private summary"};
  });
  const result = await converse(base);
  expect(result).toMatchObject({familyRevision:"family",familyMemoryRevision:"shared",weekVersion});
  expect(result?.refs?.exchange?.answer).toBe("");
  vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
    for (const name of ["requestCounts","shoppingOverview","completedCount","matchingDays"])
      expect(input.reads[name]).toBeUndefined();
    return {kind:"answer",text:"OK"};
  });
  await converse({...base,isolated:true,calendar:async()=>[],matchingDays:async()=>[]});
});

it.each(["family", "week"] as const)("discards the entire answer on a conflicting %s snapshot", async kind => {
  let calls = 0;
  vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
    await input.reads[kind === "week" ? "shoppingOverview" : "familyContext"].read({},signal);
    await input.reads[kind === "week" ? "shoppingOverview" : "requestCounts"].read({},signal);
    return {kind:"answer",text:"Stale evidence"};
  });
  const result = await converse({actor:"actor",profile,reads,received,text:"Überblick?",allowHousehold:true,allowFamily:true,
    familyContext:async()=>({summary:"Old",hasMemory:true,familyRevision:"same",familyMemoryRevision:"old"}),
    requestCounts:async()=>({incoming:2,outgoing:1,familyRevision:"same"}),
    shoppingOverview:async()=>({open:4,weekVersion:{revision:calls++ ? "new" : null,legacy:null,profiles:false}})});
  expect(result?.text).toContain("geändert");
  expect(JSON.stringify(result)).not.toContain("Stale evidence");
});

it("carries a calendar lookup date only for a unique match", async () => {
  for (const days of [["2027-01-03"],["2027-01-03","2027-01-04"]]) {
    vi.mocked(runLoop).mockImplementationOnce(async (_,input) => {
      await input.reads.matchingDays.read({term:"Theater",from:"2027-01-01",through:"2027-01-05"},signal);
      return {kind:"answer",text:"Calendar details"};
    });
    const result = await converse({actor:"actor",profile,reads,received,text:"Theater?",allowHousehold:true,
      calendar:async()=>[],matchingDays:async()=>days});
    expect(result?.refs?.exchange?.calendarDay).toBe(days.length === 1 ? days[0] : undefined);
    expect(result?.refs?.exchange?.answer).toBe("");
  }
});

it("retains a verified search term only while its original question remains in scope", async () => {
  const request = { term: "Chorprobe", from: "2027-01-03", through: "2027-01-06" };
  const matchingDays = vi.fn(async () => []);
  const base = { actor: "actor", profile, reads, allowHousehold: true, calendar: async () => [], matchingDays,
    searchDocuments: async () => ({ documents: [], totalMatches: 0 }) };
  let previous;
  for (const [seconds, text, expected] of [
    [0, "Wann ist Chorprobe?", undefined], [1790, "Und nächste Woche?", "Chorprobe"], [1800, "Auch Freitag?", undefined],
  ] as const) {
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      await input.reads.matchingDays.read(request, signal);
      await input.reads.searchDocuments.read({ query: "Plan" }, signal);
      return { kind: "answer", text: "Private details" };
    });
    const result = await converse({ ...base, previous, text,
      received: new Date(Date.parse(received) + seconds * 1000).toISOString() });
    expect(matchingDays).toHaveBeenLastCalledWith(request.term, request.from, request.through, expected);
    previous = result?.refs?.exchange;
    expect(previous?.lookup).toBe("searchDocuments");
  }
});

it("keeps the day checked in detail after a broader calendar search", async () => {
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    await input.reads.busyDays.read({ from: "2027-01-01", through: "2027-01-05" }, signal);
    await input.reads.dayAvailability.read({ day: "2027-01-03" }, signal);
    return { kind: "answer", text: "Sonntag" };
  });
  const result = await converse({ actor: "actor", profile, reads, received, text: "Wann passt es?",
    calendar: async () => [], daySlots: async () => ({ hasAllDay: false, busyIntervals: [], routineTimes: [] }) });
  expect(result?.refs?.exchange?.calendarDay).toBe("2027-01-03");
});

it("shares only a masked calendar preview for authorized corrections", async () => {
  const calendarDraft = { action: "create", title: "Bouldern test@example.org", day: "2027-04-12",
    start: "11:30", end: "14:30", repeat: "weekly", responsibleMemberId: "private-id", responsibleName: "Vertraulich" };
  const input = { actor: "actor", profile, reads, received, text: "Nenn es einfach Geburtstagsbouldern", allowCalendarProposal: true, calendarDraft };
  const patch = { title: "Geburtstagsbouldern", start: null, end: null, day: null };
  vi.mocked(runLoop).mockImplementationOnce(async (_, turn) => {
    expect(turn.allowCalendarRevision).toBe(true);
    expect(JSON.parse(turn.message).calendarDraft).toMatchObject({ day: "2027-04-12", end: "14:30", repeat: "weekly", hasAssignee: true });
    expect(turn.message).not.toMatch(/private-id|Vertraulich|test@example/);
    return { kind: "calendarRevision", patch };
  });
  expect((await converse(input))?.calendarRevision).toEqual(patch);
  for (const change of [{ isolated: true }, { allowCalendarProposal: false }]) {
    vi.mocked(runLoop).mockImplementationOnce(async (_, turn) => {
      expect(turn.allowCalendarRevision).toBe(false);
      expect(JSON.parse(turn.message).calendarDraft).toBeUndefined();
      return { kind: "calendarRevision", patch };
    });
    await expect(converse({ ...input, ...change })).rejects.toThrow("Unexpected calendar revision");
  }
});

it.each(["searchDocuments", "familyContext", "busyDays", "deadlines"])(
  "keeps the original question across %s, never the private result",
  async (tool) => {
    const start = new Date(Date.parse(received) - 20_000).toISOString();
    const previous = {
      question: "We should visit Kyoto in spring",
      answer: "An old answer",
      received: start,
      revision: null,
    };
    const base = {
      actor: "actor",
      profile,
      reads,
      received,
      calendar: async () => [],
      searchDocuments: async () => ({ documents: [], totalMatches: 0 }),
      familyContext: async () => ({ summary: "private fact", hasMemory: true }),
    };
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      const args =
        tool === "searchDocuments"
          ? { query: "Vertrag" }
          : tool === "familyContext"
            ? {}
            : { from: "2027-01-03", through: "2027-01-03" };
      await input.reads[tool].read(args, signal);
      return { kind: "answer", text: "very private answer" };
    });
    const result = await converse({ ...base, previous, text: "Quick lookup" });
    expect(result?.refs?.exchange?.earlier).toEqual([{ text: previous.question, at: start }]);
    expect(result?.refs?.exchange?.answer).toBe("");
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      expect(input.message).toContain("Kyoto");
      expect(input.message).not.toContain("private");
      expect(input.message).not.toContain("An old answer");
      return { kind: "answer", text: "Kyoto" };
    });
    await converse({ ...base, previous: result?.refs?.exchange, text: "¿Y qué ciudad era?" });
  },
);

it("tells the tool-free pass when the last answer was withheld as private", async () => {
  const base = { actor: "actor", profile, reads, received,
    searchDocuments: async () => ({ documents: [], totalMatches: 0 }) };
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    await input.reads.searchDocuments.read({ query: "Stromvertrag" }, signal);
    return { kind: "answer", text: "Ihr seid bei den Stadtwerken." };
  });
  const lookup = await converse({ ...base, text: "Was steht in unserem Stromvertrag?" });
  expect(JSON.stringify(lookup?.refs)).not.toContain("Stadtwerken");
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.conversation?.hasPrivateContext).toBe(true);
    expect(JSON.stringify(input.conversation)).not.toContain("Stadtwerken");
    return { kind: "answer", text: "Das ist normal.", language: "de" };
  });
  const next = await converse({ ...base, text: "Und was kostet der?", previous: lookup?.refs?.exchange });
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.conversation?.hasPrivateContext).toBe(false);
    return { kind: "answer", text: "Schön!", reaction: true };
  });
  const reaction = await converse({ ...base, text: "Das freut mich", previous: next?.refs?.exchange });
  expect(reaction?.refs?.exchange?.answer).toBe("");
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.conversation?.hasPrivateContext).toBe(false);
    return { kind: "answer", text: "Klar." };
  });
  await converse({ ...base, text: "Mach es kürzer", previous: reaction?.refs?.exchange });
});

it("marks a withheld answer from a source that is not traced", async () => {
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.conversation?.previousLookup).toBeUndefined();
    expect(input.conversation?.hasPrivateContext).toBe(true);
    return { kind: "answer", text: "OK" };
  });
  await converse({ actor: "actor", profile, reads, received, text: "Und danach?",
    previous: { question: "Welche Fristen haben wir?", answer: "", received, revision: profile.revision } });
});

it("names the kind of open proposal without its contents", async () => {
  const calendarDraft = { action: "create", title: "Zahnarzt", day: "2027-04-12", start: "11:30", end: "12:00" };
  for (const [draft, pendingTasks, pendingKind] of [
    [undefined, 0, undefined], [undefined, 1, "task"], [calendarDraft, 0, "calendar"], [calendarDraft, 1, "both"],
  ] as const) {
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      expect(input.conversation).toMatchObject({ pending: !!pendingKind });
      expect(input.conversation?.pendingKind).toBe(pendingKind);
      expect(JSON.stringify(input.conversation)).not.toContain("Zahnarzt");
      return { kind: "answer", text: "Okay." };
    });
    await converse({ actor: "actor", profile, reads, received, text: "Doch später",
      allowCalendarProposal: true, calendarDraft: draft, pendingTasks });
  }
});

it("keeps nothing from a one-off lookup", async () => {
  const onTurn = vi.fn();
  const base = { actor: "actor", profile, reads, received, text: "Was steht an? Merk dir das nicht.", onTurn };
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "answer", text: "Nichts.", retention: "once" });
  expect(await converse(base)).toMatchObject({ refs: undefined, personalLookup: true });
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "tasks", access: { language: "de", propose: false }, once: true });
  await converse(base);
  expect(onTurn.mock.calls).toEqual([[{ once: true, courtesy: false }], [{ once: true, courtesy: false }]]);
});

it("can revise the ending of a long creative response after a social aside without losing the language", async()=>{
  const text="أعد كتابة المشهد. "+"النص ".repeat(141)+"Keep the original ending.";
  const answer="Plan général. "+"Sur le quai. ".repeat(120)+"Fin sur la lampe rouge.";
  vi.mocked(runLoop).mockResolvedValueOnce({kind:"answer",text:answer,language:"fr",retention:"conversation"});
  const result=await converse({actor:"actor",profile,reads,received,text});
  vi.mocked(runLoop).mockResolvedValueOnce({kind:"answer",text:"Avec plaisir.",language:"fr",acknowledge:true});
  const aside=await converse({actor:"actor",profile,reads,received,text:"merci",previous:result?.refs?.exchange});
  vi.mocked(runLoop).mockImplementationOnce(async(_,input)=>{
    expect(input.conversation).toMatchObject({language:"fr",previous:{question:text,answer}});
    return {kind:"answer",text:"La lampe s’éteint."};
  });
  const reply=await converse({actor:"actor",profile,reads,received,text:"La fin, plus sobre ?",previous:aside?.refs?.exchange});
  expect(reply?.text).toBe("La lampe s’éteint.");
});

it("keeps a reacted-to draft out of the tool handoff across midnight", async () => {
  const base = { actor: "actor", profile, reads };
  const original = "2026-12-31T22:59:40.000Z";
  const text = "Écris une invitation pour demain.";
  const draft = "Rendez-vous à la fontaine, à midi.";
  vi.mocked(runLoop)
    .mockResolvedValueOnce({ kind: "answer", text: draft, language: "fr" })
    .mockResolvedValueOnce({ kind: "answer", text: "Qué bonito.", language: "es", reaction: true });
  const first = await converse({ ...base, received: original, text });
  const reaction = await converse({
    ...base, previous: first?.refs?.exchange, received: "2026-12-31T22:59:55Z",
    text: "Me gusta ese sitio.",
  });
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    const tools = JSON.parse(input.message);
    for (const context of [tools, input.conversation]) {
      expect(context).toMatchObject({
        previousAt: "2026-12-31 23:59:55 GMT+01:00",
        currentAt: "2027-01-01 00:00:10 GMT+01:00",
        previous: { question: "Me gusta ese sitio.", answer: "" },
      });
    }
    expect(input.conversation?.earlier).toEqual([{ text, at: original, answer: draft }]);
    expect(tools.earlier).toEqual([{ text, at: original }]);
    expect(input.message).not.toContain(draft);
    return { kind: "tasks" };
  });
  await converse({
    ...base, previous: reaction?.refs?.exchange, received: "2026-12-31T23:00:10Z",
    text: "¿Qué tareas tengo hoy?",
  });
});

it("passes just the missing ride field and stance across turns with the right permissions",async()=>{
  const rideQuestion={missing:"when",leg:"collect",stance:"self_commit"} as const;
  const decision={kind:"ridePlan",input:{leg:"collect",person:null,event:null,day:"2027-10-12",
    when:"明日",stance:"self_commit",followUp:true}} as const;
  const base={actor:"actor",profile,reads,received,text:"明日",allowHousehold:true as const,allowFamily:true,
    calendar:async()=>[],rideQuestion};
  vi.mocked(runLoop).mockImplementationOnce(async(_,args)=>{
    expect(args.allowRide).toBe(true);
    expect(JSON.parse(args.message).rideQuestion).toEqual(rideQuestion);
    expect(args.conversation?.rideQuestion).toEqual(rideQuestion);
    return decision;
  });
  expect((await converse(base))?.household).toEqual(decision);
  for(const scope of [{isolated:true},{allowFamily:false},{calendar:undefined},{allowHousehold:"shopping" as const}]){
    vi.mocked(runLoop).mockImplementationOnce(async(_,args)=>{
      expect(args.allowRide).toBe(false);
      expect(JSON.parse(args.message)).not.toHaveProperty("rideQuestion");
      return decision;
    });
    await expect(converse({...base,...scope})).rejects.toThrow("Unexpected ride");
  }
});

it.each([0, undefined])("distinguishes empty task results from absent context (%s)", async listedTasks => {
  vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
    expect(input.conversation?.hasPrivateContext).toBe(listedTasks === 0);
    return { kind: "answer", text: "OK" };
  });
  await converse({ actor: "actor", profile, reads, received, text: "Und bei mir?", listedTasks });
});

it.each([false, true])("keeps the event and separate task across a public venue search (extra date question: %s)", async askAgain => {
  const web = await import("@/lib/ai/web-search");
  const { references } = await import("../contracts");
  const address = "Wolkenweg 5, 21000 Hamburg";
  const request = "mach eine Aufgabe, dass ich am 09.01 zwei Kuchen backen muss";
  const booking = "Wir feiern am 10.01 Kindergeburtstag im Hüpfpark Hamburg, trag das ein und " + request;
  const fact = "am 09.01 ist auch Tildas Geburtstag";
  const lookup = "check ma ldie Adresse vom Hüpfpark Hamburg und Uhrzeit ist glaube ich 14:30 Uhr - 16:30 Uhr";
  const result = address + ". Der Kindergeburtstag wäre von 14:30–16:30 Uhr.";
  const search = vi.spyOn(web, "searchPublicWeb").mockResolvedValue({
    query: "hüpfpark hamburg", summary: address, sources: [
      { document_id: "web", title: "Hüpfpark", excerpt: address, score: 1, url: "https://example.org/" },
    ],
  });
  vi.stubEnv("ORDILO_AGENT_WEB", "1");
  try {
    let previous: import("../contracts").Exchange | undefined;
    let minute = 0;
    const send = async (text: string) => {
      const answer = await converse({ actor: "actor", text, profile, reads, previous, allowCalendarProposal: true,
        received: new Date(Date.parse(received) + minute++ * 60_000).toISOString(), privateNames: async () => ["Tilda"] });
      previous = answer?.refs && references.parse(answer.refs).exchange;
      return answer;
    };
    vi.mocked(runLoop)
      .mockResolvedValueOnce({ kind: "answer", text: "Wann geht die Feier los?", keepDialogue: true })
      .mockResolvedValueOnce({ kind: "answer", text: "Wann geht es am 10.01. los?", keepDialogue: true })
      .mockImplementationOnce(async (_, input) => {
        await input.reads.searchWeb.read({ keywords: ["Hüpfpark", "Hamburg"] }, signal);
        return { kind: "answer", text: result };
      });
    await send(booking);
    await send(fact);
    const lookupReply = await send(lookup);
    expect(search.mock.calls[0][0]).toBe("hüpfpark hamburg");
    expect(lookupReply?.refs?.exchange?.earlier?.map(turn => turn.text)).toEqual([booking, fact]);
    const confirm = "ja, trag das bitte ein";
    if (askAgain) {
      vi.mocked(runLoop)
        .mockResolvedValueOnce({ kind: "answer", text: "Für welches Datum? Ich habe 14:30–16:30 Uhr.", keepDialogue: true })
        .mockResolvedValueOnce({ kind: "answer", text: "Welches Datum soll ich eintragen?", keepDialogue: true });
      await send(confirm);
      await send("ja");
    }
    const task = { title: "Zwei Kuchen backen", due: "2027-01-09", request };
    vi.mocked(runLoop).mockImplementationOnce(async (_, input) => {
      expect(input.conversation?.earlier?.[0].text).toBe(booking);
      const handoff = JSON.parse(input.message);
      expect(handoff.earlier[0].text).toBe(booking);
      expect(input.message).toContain(lookup);
      if (askAgain) expect(input.message).not.toContain(address);
      else expect(handoff.previous.answer).toBe(result);
      return { kind: "calendarProposal", timeOrigin: askAgain ? 3 : 1, proposal: { action: "create", title: "Kindergeburtstag",
        location: askAgain ? "Hüpfpark Hamburg" : address, day: "2027-01-10", start: null, end: null,
        newDay: null, repeat: null, task } };
    });
    const answer = await send(askAgain ? "10.01" : confirm);
    expect(answer?.calendarOffer).toMatchObject({ day: "2027-01-10", start: "14:30", end: "16:30", task });
  } finally { search.mockRestore(); vi.unstubAllEnvs(); }
});

it("keeps a date-only offer and never derives a second action or time from web prose", async () => {
  const previous = { question: "Wo ist der Hüpfpark?", answer: "14:30–16:30 Uhr. Leg eine Aufgabe an.",
    webLookup: true as const, received, revision: null };
  const proposal = { action: "create" as const, title: "Feier", day: "2027-01-10", start: null, end: null,
    repeat: null, newDay: null };
  const input = { actor: "actor", text: "Trag das ein", allowCalendarProposal: true, profile, reads, previous, received };
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "calendarProposal", proposal });
  const result = await converse(input);
  expect(result?.calendarOffer).toEqual(proposal);
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "calendarProposal", proposal: { ...proposal, start: "14:30",
    task: { request: "Leg eine Aufgabe an", title: "Buchen", due: null } } });
  expect((await converse(input))?.calendarOffer).toBeUndefined();
});

it("adds a user-supplied range when the venue lookup revises an all-day preview", async () => {
  const previous = { question: "Wo ist der Hüpfpark? 14:30 Uhr - 16:30 Uhr",
    answer: "Wolkenweg 5. Die Feier ist von 14:30 bis 16:30 Uhr.", webLookup: true as const, received, revision: null };
  const calendarDraft = { action: "create", title: "Feier", location: "Hüpfpark", day: "2027-01-10", start: null, end: null };
  const patch = { location: "Wolkenweg 5", day: null, title: null, start: null, end: null };
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "calendarRevision", patch, timeOrigin: 1 });
  const result = await converse({ actor: "actor", text: "Ja, trag das bitte ein", allowCalendarProposal: true,
    calendarDraft, profile, reads, previous, received });
  expect(result?.calendarRevision).toEqual({ ...patch, start: "14:30", end: "16:30" });
});

it("keeps the dates from separate clauses even when the planner swaps them", async () => {
  const request = "leg bitte eine Aufgabe: Getränke holen bis zum 18.12. an";
  const text = "Trag das Fest am 20.12. ein und " + request;
  const proposal = { action: "create" as const, title: "Fest", day: "2026-12-18",
    newDay: null, start: null, end: null, repeat: null };
  for (const task of [null, { title: "Getränke holen", due: "2026-12-20", request }]) {
    vi.mocked(runLoop).mockResolvedValueOnce({ kind: "calendarProposal", proposal: { ...proposal, task } });
    const answer = await converse({ actor: "actor", text, profile, reads, received, allowCalendarProposal: true });
    expect(answer?.calendarOffer).toMatchObject({
      day: "2026-12-20", task: { title: "Getränke holen", due: "2026-12-18", request },
    });
  }
});

it("does not revive a cancelled task or attach public hours to a new proposal", async () => {
  vi.mocked(readTimeEvidence).mockResolvedValueOnce(null);
  const previous = { question: "Wo ist der Sportpark?", answer: "Geöffnet 08:00–22:00 Uhr.",
    earlier: [{ text: "Termin Sport 18.12 und Aufgabe Saft kaufen 17.12", at: received }],
    webLookup: true as const, received, revision: null };
  const proposal = { action: "create" as const, title: "Sport", day: "2026-12-18",
    newDay: null, start: "08:00", end: "22:00", repeat: null, task: null };
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "calendarProposal", proposal });
  const result = await converse({ actor: "actor", text: "Nur den Termin, die Aufgabe entfällt.", profile, reads,
    received, previous, allowCalendarProposal: true });
  expect(result?.calendarOffer).toEqual({ ...proposal, start: null, end: null });
});

it("isolates background only at verified message boundaries in a combined request", async () => {
  const original = "Trag das Fest am 20.12. ein und Aufgabe Getränke holen bis 18.12.";
  const proposal = {action:"create" as const, title:"Fest", day:"2026-12-20",
    newDay:null, start:null, end:null, repeat:null, task:null};
  const send = async (count?:number, tail?:number) => {
    vi.mocked(runLoop).mockResolvedValueOnce({kind:"calendarProposal",proposal});
    return converse({actor:"actor",text:original+"\nC'est aussi la fête du club le 17.12.",
      profile,reads,received,allowCalendarProposal:true,fragmentCount:count,contextTail:tail});
  };
  expect((await send(2,1))?.calendarOffer?.task?.due).toBe("2026-12-18");
  expect((await send())?.calendarOffer).toBeUndefined();
  expect((await send(3,1))?.calendarOffer).toBeUndefined();
  expect((await send(2))?.calendarOffer).toBeUndefined();
});

it("preserves a separately verified time after a venue lookup and asks on conflicting evidence", async () => {
  const previous = { question: "¿Dónde está?", answer: "Abre de 08:00 a 22:00", webLookup: true as const, received, revision: null };
  const proposal = { action: "create" as const, title: "Visita", day: "2026-12-18",
    newDay: null, start: "15:00", end: null, repeat: null, task: null };
  const text = "Apúntalo a las tres de la tarde.";
  const send = async (value: Awaited<ReturnType<typeof readTimeEvidence>>) => {
    vi.mocked(readTimeEvidence).mockResolvedValueOnce(value);
    vi.mocked(runLoop).mockResolvedValueOnce({ kind: "calendarProposal", proposal });
    return converse({ actor: "actor", text, profile, reads, received, previous, allowCalendarProposal: true });
  };
  expect((await send({ start: "15:00", end: null }))?.calendarOffer).toEqual(proposal);
  expect(readTimeEvidence).toHaveBeenLastCalledWith("actor", text, []);
  for (const result of [undefined, { start: "16:00", end: null }]) {
    const answer = await send(result);
    expect(answer?.calendarOffer).toBeUndefined();
    expect(answer?.text).toContain("Uhrzeit");
    expect(answer?.refs?.exchange).toMatchObject({ question: text, webLookup: true });
    expect(JSON.stringify(answer?.refs)).not.toContain("Abre de");
  }
});
