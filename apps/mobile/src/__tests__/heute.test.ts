import { Platform } from "react-native";
import {
  acceptInboundSuggestion,
  eventOccursOn,
  formatDueLabel,
  formatInboundWhen,
  getEventOccurrences,
  getHomeGreeting,
  getHomePriorityTask,
  getInboundHeadline,
  getOpenTasksWithoutDueDate,
  getUpcomingEntries,
  getHeuteBriefing,
  getUpcomingAgenda,
  tomorrowBrief,
  groupDocumentPeople,
  formatDaySummary,
  mergeJournalDocuments,
  setHeuteTaskStatus,
  type HeuteDocument,
  type HeuteEvent,
  type HeuteInboundDiscovery,
  type HeuteTask,
} from "../lib/heute";

const mockGetUser = jest.fn();
const mockFrom = jest.fn();
const mockRpc = jest.fn();

jest.mock("../lib/supabase", () => ({
  getSupabase: () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    rpc: mockRpc,
  }),
}));

const DOCUMENT = (id: string, status = "confirmed"): HeuteDocument => ({
  id,
  title: `Dokument ${id}`,
  originalFilename: null,
  mimeType: "application/pdf",
  documentType: "letter",
  status,
  createdAt: "2026-08-21T10:00:00Z",
  summary: null,
  people: [],
});

const TASK = (overrides: Partial<HeuteTask> = {}): HeuteTask => ({
  id: "task-1",
  familyId: "fam-1",
  title: "Rechnung bezahlen",
  description: null,
  dueDate: "2026-08-21",
  status: "open",
  confidence: 1,
  confirmed: true,
  createdAt: "2026-08-21T10:00:00Z",
  tags: [],
  documentId: null,
  documentTitle: null,
  assignedTo: null,
  ...overrides,
});

const EVENT = (overrides: Partial<HeuteEvent> = {}): HeuteEvent => ({
  id: "event-1",
  title: "Elternabend",
  startsOn: "2026-08-21",
  endsOn: "2026-08-21",
  allDay: false,
  startsTime: "18:00",
  endsTime: "19:00",
  recurrence: "none",
  recurrenceUntil: null,
  recurrenceExceptions: [],
  location: null,
  responsibleMemberId: null,
  attendeeNames: [],
  attendeeIds: [],
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
});

describe("Heute pure helpers", () => {
  it("uses the Home greeting boundaries, including evening overnight", () => {
    expect(getHomeGreeting(new Date(2026, 7, 21, 5))).toBe("Guten Morgen");
    expect(getHomeGreeting(new Date(2026, 7, 21, 12))).toBe("Guten Tag");
    expect(getHomeGreeting(new Date(2026, 7, 21, 18))).toBe("Guten Abend");
    expect(getHomeGreeting(new Date(2026, 7, 21, 2))).toBe("Guten Abend");
  });

  it("merges review documents before recent rows without duplicates or failures", () => {
    const merged = mergeJournalDocuments(
      [DOCUMENT("review", "analyzed"), DOCUMENT("failed", "failed")],
      [DOCUMENT("review", "analyzed"), DOCUMENT("recent"), DOCUMENT("failed", "failed")],
    );

    expect(merged.map((document) => document.id)).toEqual(["review", "recent"]);
  });

  it("uses human due labels for today and overdue tasks", () => {
    const now = new Date(2026, 7, 21, 12);
    expect(formatDueLabel("2026-08-21", now)).toEqual({
      text: "Heute",
      overdue: false,
    });
    expect(formatDueLabel("2026-08-20", now)).toEqual({
      text: "seit gestern",
      overdue: true,
    });
    expect(formatDueLabel("2026-08-05", now)).toEqual({
      text: "seit 2 Wochen",
      overdue: true,
    });
  });

  it("adds the year to due labels outside the current year", () => {
    const now = new Date(2026, 11, 20, 12);
    expect(formatDueLabel("2026-12-21", now)?.text).toBe("Morgen");
    expect(formatDueLabel("2026-12-28", now)?.text).toBe("Mo., 28. Dez.");
    expect(formatDueLabel("2027-01-01", now)?.text).toBe("Fr., 1. Jan. 2027");
  });

  it("keeps far-future tasks out of the immediate priority hero", () => {
    const now = new Date(2026, 7, 21, 12);
    expect(
      getHomePriorityTask(
        [TASK({ dueDate: "2026-08-29", title: "Nächste Woche" })],
        now,
      ),
    ).toBeNull();
    expect(
      getHomePriorityTask(
        [TASK({ dueDate: "2026-08-22", title: "Morgen" })],
        now,
      )?.title,
    ).toBe("Morgen");
  });

  it("keeps open tasks without a deadline available for the next list", () => {
    const undated = getOpenTasksWithoutDueDate([
      TASK({ id: "undated-old", dueDate: null, createdAt: "2026-08-20T10:00:00Z" }),
      TASK({ id: "done", dueDate: null, status: "done" }),
      TASK({ id: "unconfirmed", dueDate: null, confirmed: false }),
      TASK({ id: "undated-new", dueDate: null, createdAt: "2026-08-21T10:00:00Z" }),
    ]);

    expect(undated.map((task) => task.id)).toEqual([
      "undated-new",
      "undated-old",
    ]);
  });

  it("expands recurring events but respects exceptions", () => {
    const weekly = EVENT({
      recurrence: "weekly",
      recurrenceExceptions: ["2026-08-28"],
    });

    expect(eventOccursOn(weekly, "2026-08-28")).toBe(false);
    expect(eventOccursOn(weekly, "2026-09-04")).toBe(true);
    expect(
      getEventOccurrences([weekly], new Date(2026, 7, 21), 14).map(
        (occurrence) => occurrence.date,
      ),
    ).toEqual(["2026-08-21", "2026-09-04"]);
  });

  it("combines upcoming tasks and events into one date-sorted preview", () => {
    const entries = getUpcomingEntries(
      [TASK({ id: "task-2", dueDate: "2026-08-24", title: "Versicherung" })],
      [
        {
          id: "event-2",
          title: "Kinderarzt",
          date: "2026-08-22",
          startsTime: "09:00",
          allDay: false,
          location: null,
          attendeeNames: [],
          attendeeIds: [],
        },
      ],
      new Date(2026, 7, 21),
    );

    expect(entries.map((entry) => entry.title)).toEqual([
      "Kinderarzt",
      "Versicherung",
    ]);
  });

  it("uses the singular inbound headline for a task discovery", () => {
    const discovery: HeuteInboundDiscovery = {
      id: "email-1",
      subject: "Schule",
      fromAddress: "Schule <post@schule.de>",
      receivedAt: "2026-08-21T10:00:00Z",
      retentionPending: true,
      suggestions: [
        {
          id: "suggestion-1",
          kind: "task",
          title: "Unterschreiben",
          startsOn: null,
          startsTime: null,
          endsTime: null,
          location: null,
          note: null,
        },
      ],
    };

    expect(getInboundHeadline(discovery)).toBe(
      "Ich habe eine Aufgabe in einer E-Mail gefunden.",
    );
  });

  it("shows a proposal's German date and time before it can be accepted", () => {
    expect(
      formatInboundWhen({
        id: "suggestion-2",
        kind: "calendar_event",
        title: "Elternabend",
        startsOn: "2026-08-27",
        startsTime: "18:00:00",
        endsTime: "19:30:00",
        location: null,
        note: null,
      }),
    ).toBe("Donnerstag, 27. August, 18:00–19:30 Uhr");
  });
});

describe("Heute mutations", () => {
  it("updates a task and records task_completed after marking it done", async () => {
    const query = {} as { update: jest.Mock; eq: jest.Mock };
    query.update = jest.fn(() => query);
    query.eq = jest.fn(async () => ({ error: null }));
    mockFrom.mockReturnValue(query);

    const result = await setHeuteTaskStatus("task-1", "done", "fam-1");

    expect(result).toEqual({ success: true, data: null });
    expect(mockFrom).toHaveBeenCalledWith("tasks");
    expect(query.update).toHaveBeenCalledWith({ status: "done" });
    expect(query.eq).toHaveBeenCalledWith("id", "task-1");
  });

  it("returns a German error when the task update is rejected", async () => {
    const query = {} as { update: jest.Mock; eq: jest.Mock };
    query.update = jest.fn(() => query);
    query.eq = jest.fn(async () => ({ error: { message: "RLS" } }));
    mockFrom.mockReturnValue(query);

    await expect(setHeuteTaskStatus("task-1", "done", "fam-1")).resolves.toEqual({
      success: false,
      error: "Das hat gerade nicht geklappt. Bitte versuch es nochmal.",
    });
  });

  it("calls the inbound-accept RPC with the suggestion id", async () => {
    const suggestionQuery = {} as {
      select: jest.Mock;
      eq: jest.Mock;
      maybeSingle: jest.Mock;
    };
    suggestionQuery.select = jest.fn(() => suggestionQuery);
    suggestionQuery.eq = jest.fn(() => suggestionQuery);
    suggestionQuery.maybeSingle = jest.fn(async () => ({
      data: { kind: "calendar_event", family_id: "fam-1" },
      error: null,
    }));
    const productEventsQuery = {
      insert: jest.fn(async () => ({ error: null })),
    };
    mockFrom.mockImplementation((table: string) =>
      table === "inbound_suggestions" ? suggestionQuery : productEventsQuery,
    );
    mockRpc.mockResolvedValue({ error: null });

    await expect(acceptInboundSuggestion("suggestion-1")).resolves.toEqual({
      success: true,
      data: null,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockRpc).toHaveBeenCalledWith("accept_inbound_suggestion", {
      p_suggestion_id: "suggestion-1",
    });
    expect(productEventsQuery.insert).toHaveBeenCalledWith({
      user_id: "user-1",
      family_id: "fam-1",
      event_name: "calendar_event_created",
      properties: { source: "inbound_email", platform: Platform.OS },
    });
  });

  describe("briefing", () => {
    const today = new Date(2026, 7, 21);

    it("puts an overdue task before everything else", () => {
      const briefing = getHeuteBriefing(
        [TASK({ id: "late", dueDate: "2026-08-19" }), TASK({ id: "today", dueDate: "2026-08-21" })],
        [DOCUMENT("d1", "analyzed")],
        0,
        today,
      );
      expect(briefing).toMatchObject({ kind: "task", task: { id: "late" }, due: { overdue: true } });
    });

    it("asks for a look at new documents before tomorrow's task", () => {
      const briefing = getHeuteBriefing(
        [TASK({ id: "tomorrow", dueDate: "2026-08-22" })],
        [DOCUMENT("d1", "analyzed"), DOCUMENT("d2", "analyzed")],
        0,
        today,
      );
      expect(briefing).toMatchObject({ kind: "review", count: 2, document: { id: "d1" } });
    });

    it("falls back to tomorrow, then to calm", () => {
      expect(
        getHeuteBriefing([TASK({ id: "tomorrow", dueDate: "2026-08-22" })], [], 0, today),
      ).toMatchObject({ kind: "task", task: { id: "tomorrow" } });
      expect(getHeuteBriefing([TASK({ dueDate: "2026-09-10" })], [DOCUMENT("d1")], 3, today)).toEqual({
        kind: "calm",
        upcomingCount: 3,
        nextTask: null,
      });
    });

    it("names the next task beyond the week when the week is empty", () => {
      const briefing = getHeuteBriefing(
        [
          TASK({ id: "later", dueDate: "2026-09-18", title: "Zeugnis abgeben" }),
          TASK({ id: "next", dueDate: "2026-09-04", title: "Rückmeldung zur Klassenfahrt" }),
          TASK({ id: "undated", dueDate: null }),
        ],
        [],
        0,
        today,
      );
      expect(briefing).toMatchObject({
        kind: "calm",
        upcomingCount: 0,
        // ICU spells the short month differently across Node versions.
        nextTask: { task: { id: "next" }, dateLabel: formatDueLabel("2026-09-04", today)!.text },
      });
    });

    it("keeps the calm briefing without a next task when nothing is dated", () => {
      expect(getHeuteBriefing([TASK({ dueDate: null })], [], 0, today)).toEqual({
        kind: "calm",
        upcomingCount: 0,
        nextTask: null,
      });
    });
  });

  it("groups the coming days into an agenda with events before tasks", () => {
    const { days, hiddenCount } = getUpcomingAgenda(
      [
        TASK({ id: "t1", dueDate: "2026-08-22", title: "Formular zurückgeben" }),
        TASK({ id: "t2", dueDate: "2026-08-25", title: "Rechnung zahlen" }),
        TASK({ id: "old", dueDate: "2026-08-20" }),
      ],
      [
        {
          id: "e1",
          title: "Sportfest",
          date: "2026-08-22",
          startsTime: "08:15:00",
          allDay: false,
          location: "Sporthalle",
          attendeeNames: ["Emma"],
          attendeeIds: ["m1"],
        },
      ],
      new Date(2026, 7, 21),
    );
    expect(hiddenCount).toBe(0);
    expect(days.map((day) => day.label)).toEqual(["Morgen", "Di., 25. Aug."]);
    expect(days[0].entries.map((entry) => [entry.kind, entry.title, entry.time])).toEqual([
      ["event", "Sportfest", "08:15"],
      ["task", "Formular zurückgeben", null],
    ]);
  });

  it("names the year on agenda days in the next year", () => {
    const { days } = getUpcomingAgenda(
      [
        TASK({ id: "t1", dueDate: "2026-12-30", title: "Geschenke abholen" }),
        TASK({ id: "t2", dueDate: "2027-01-02", title: "Rechnung zahlen" }),
      ],
      [],
      new Date(2026, 11, 28),
    );
    expect(days.map((day) => day.label)).toEqual(["Mi., 30. Dez.", "Sa., 2. Jan. 2027"]);
  });

  it("caps the agenda and reports what it left out", () => {
    const tasks = Array.from({ length: 8 }, (_, index) =>
      TASK({ id: `t${index}`, dueDate: "2026-08-23", title: `Aufgabe ${index}` }),
    );
    const { days, hiddenCount } = getUpcomingAgenda(tasks, [], new Date(2026, 7, 21), 6);
    expect(days[0].entries).toHaveLength(6);
    expect(hiddenCount).toBe(2);
  });

  it("maps person entities to family members per document", () => {
    const people = groupDocumentPeople(
      [
        { document_id: "d1", entity_value: "Emma", linked_object_id: "m1" },
        { document_id: "d1", entity_value: "Emma Müller", linked_object_id: "m1" },
        { document_id: "d1", entity_value: "Herr Braun", linked_object_id: null },
        { document_id: "d2", entity_value: "Leon", linked_object_id: "m2" },
      ],
      [{ id: "m1", name: "Emma Müller", role: "Tochter", avatarColor: "#27AE60" }],
    );
    expect(people.get("d1")).toEqual([
      { id: "m1", name: "Emma Müller", color: "#27AE60" },
      { id: null, name: "Herr Braun", color: null },
    ]);
    expect(people.get("d2")).toEqual([{ id: null, name: "Leon", color: null }]);
  });

  it("writes the day summary as one plain sentence", () => {
    expect(formatDaySummary({ todayEvents: 0, todayTasks: 0, reviewDocuments: 0 })).toBeNull();
    expect(formatDaySummary({ todayEvents: 1, todayTasks: 0, reviewDocuments: 0 })).toBe("Heute: 1 Termin");
    expect(formatDaySummary({ todayEvents: 2, todayTasks: 1, reviewDocuments: 3 })).toBe(
      "Heute: 2 Termine, 1 Aufgabe und 3 neue Dokumente",
    );
  });
});

describe("tomorrow's briefing", () => {
  it("counts the entire next local day across New Year and skips completed tasks", () => {
    const now = new Date(2026, 11, 31, 18);
    const date = "2027-01-01";
    const events = getEventOccurrences([EVENT({
      title: "Winterausflug", startsOn: date, endsOn: date, attendeeNames: ["Emma"],
    })], now);
    const tasks = Array.from({ length: 7 }, (_, i) => TASK({ id: String(i), dueDate: date }));
    tasks.push(TASK({ dueDate: date, status: "done" }));
    const result = tomorrowBrief(tasks, events, now);
    expect(result.summary).toBe("Morgen habt ihr 1 Termin und 7 Aufgaben.");
    expect(result.question).toContain("Was muss Emma am 01.01.2027 für „Winterausflug“ mitnehmen?");
    expect(tomorrowBrief(tasks, events, new Date(2026, 11, 31, 17, 59)).summary).toBeNull();
    expect(tomorrowBrief([], [], now)).toMatchObject({ question: null, summary: null });
  });
});
