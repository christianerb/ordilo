// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { resolveFamilyAssignee } from "@/lib/agent/family-names";
import { runAgentTurn } from "@/lib/agent/run";
import { proposalText } from "@/lib/agent/task-copy";
import { open, type Config } from "../config";
import { proposeCalendarAction } from "../calendar-actions";
import { shouldStageLearning } from "../worker";

const config: Config = {
  number: "491701234567",
  phoneId: "123",
  access: "a".repeat(20),
  key: randomBytes(32).toString("hex"),
  secret: "s".repeat(20),
  verify: "v".repeat(20),
  version: "v27.0",
};

const received = "2026-06-15T08:00:00+02:00";

describe("partner handoffs (tasks & calendar)", () => {
  it("resolves family assignees by exact name or unique first name and rejects ambiguous names", () => {
    const anna = { id: randomUUID(), name: "Anna Müller" };
    const max1 = { id: randomUUID(), name: "Max Müller" };
    const max2 = { id: randomUUID(), name: "Max Schmidt" };
    const members = [anna, max1, max2];

    expect(resolveFamilyAssignee("Anna", members)).toEqual({ status: "matched", member: anna });
    expect(resolveFamilyAssignee("anna müller", members)).toEqual({ status: "matched", member: anna });
    expect(resolveFamilyAssignee("Max", members)).toEqual({ status: "ambiguous", names: ["Max Müller", "Max Schmidt"] });
    expect(resolveFamilyAssignee("Max Schmidt", members)).toEqual({ status: "matched", member: max2 });
    expect(resolveFamilyAssignee("Opa", members)).toEqual({ status: "none" });
  });

  it("attaches assigned_to on task creation and supports reassign-only updates", async () => {
    const annaId = randomUUID();
    const taskId = randomUUID();
    const resolveAssignee = vi.fn(async (name: string) => {
      if (name.toLowerCase() === "anna") return { id: annaId, name: "Anna" };
      if (name.toLowerCase() === "max") return "ambiguous" as const;
      return null;
    });

    const created = await runAgentTurn(
      { text: "Milch kaufen für morgen für Anna", received, scopes: ["tasks.read", "tasks.propose"] },
      {
        plan: async () => [{
          action: "create",
          match: null,
          title: "Milch kaufen",
          due: "2026-06-16",
          clearDue: false,
          from: null,
          through: null,
          assignee: "Anna",
        }],
        resolveAssignee,
        list: vi.fn(),
        get: vi.fn(),
      },
    );
    expect(created).toEqual({
      kind: "propose",
      command: {
        action: "tasks.create",
        values: { title: "Milch kaufen", due_date: "2026-06-16", assigned_to: annaId },
      },
    });

    const reassigned = await runAgentTurn(
      { text: "Übergib Milch kaufen an Anna", received, scopes: ["tasks.read", "tasks.propose"] },
      {
        plan: async () => [{
          action: "update",
          match: "Milch kaufen",
          title: null,
          due: null,
          clearDue: false,
          from: null,
          through: null,
          assignee: "Anna",
        }],
        resolveAssignee,
        list: async () => ({
          tasks: [{ id: taskId, title: "Milch kaufen", status: "open", due_date: "2026-06-16" }],
          nextOffset: null,
        }),
        get: async () => ({
          task: { id: taskId, title: "Milch kaufen", status: "open", due_date: "2026-06-16" },
        }),
      },
    );
    expect(reassigned).toEqual({
      kind: "propose",
      command: {
        action: "tasks.update",
        id: taskId,
        values: { assigned_to: annaId },
      },
    });

    const ambiguous = await runAgentTurn(
      { text: "Milch kaufen für Max", received, scopes: ["tasks.read", "tasks.propose"] },
      {
        plan: async () => [{
          action: "create",
          match: null,
          title: "Milch kaufen",
          due: null,
          clearDue: false,
          from: null,
          through: null,
          assignee: "Max",
        }],
        resolveAssignee,
        list: vi.fn(),
        get: vi.fn(),
      },
    );
    expect(ambiguous.kind).toBe("clarify");
  });

  it("renders natural German proposal copy for task handoffs", () => {
    expect(proposalText({
      action: "tasks.create",
      title: null,
      due: null,
      values: { title: "Ballettschuhe kaufen", due_date: "2026-06-16", assigned_to: randomUUID() },
    }, received, "Anna")).toContain("für Anna auf eure Liste setzen");

    expect(proposalText({
      action: "tasks.update",
      title: "Ballettschuhe kaufen",
      due: "2026-06-16",
      values: { assigned_to: randomUUID() },
    }, received, "Anna")).toContain("an Anna übergeben");
  });

  it("seals responsibleMemberId and displays responsible person in calendar proposals", async () => {
    const memberId = randomUUID();
    const familyId = randomUUID();
    const eventKey = "a".repeat(64);
    let capturedCipher = "";

    const client = {
      rpc: vi.fn(async (_fn: string, args: Record<string, unknown>) => {
        if (args.operation === "prepare") {
          capturedCipher = String(args.cipher);
          return { data: "prepared", error: null };
        }
        return { data: null, error: null };
      }),
      from: () => {
        const chain = {
          select: () => chain,
          eq: () => chain,
          lte: () => chain,
          gte: () => chain,
          order: () => chain,
          limit: async () => ({ data: [], error: null }),
        };
        return chain;
      },
    } as unknown as Parameters<typeof proposeCalendarAction>[0];

    const reply = await proposeCalendarAction(
      client,
      config,
      { id: 1, lease: randomUUID(), event_key: eventKey, received_at: received },
      familyId,
      {
        action: "create",
        title: "Kinderarzt Leo",
        day: "2026-06-18",
        start: "14:00",
        end: "15:00",
        responsibleMemberId: memberId,
        responsibleName: "Christian",
      },
    );

    expect(reply.text).toContain("Kinderarzt Leo");
    expect(reply.text).toContain("(zuständig: Christian)");
    expect(reply.buttons?.map(b => b.title)).toEqual(["Eintragen", "Abbrechen"]);
    const sealedCommand = open(config, "calendar:" + eventKey, capturedCipher) as Record<string, unknown>;
    expect(sealedCommand.responsibleMemberId).toBe(memberId);
  });

  it("allows multi-intent learning alongside task/calendar proposals while protecting voice confirm buttons", () => {
    const job = { binding: randomUUID(), research_parent: null };
    const buttons = [{ id: "confirm:1", title: "Anlegen" }];

    // Multi-intent text turn that also proposed a task/calendar action -> allowed
    expect(shouldStageLearning(job, { command: "text" }, { buttons })).toBe(true);
    const voice = { id: "v1", sha256: "a".repeat(64), mime_type: "audio/ogg" as const };
    // Multi-intent voice note under default automatic learning -> allowed
    expect(shouldStageLearning(job, { command: "other", voice }, { buttons }, "Mila hat donnerstags Ballett, trag Ballettschuhe ein")).toBe(true);
    // Strict voice-confirm mode must NOT overwrite existing action buttons
    vi.stubEnv("ORDILO_AGENT_VOICE_CONFIRM", "1");
    try {
      expect(shouldStageLearning(job, { command: "other", voice }, { buttons }, "Mila hat donnerstags Ballett")).toBe(false);
      expect(shouldStageLearning(job, { command: "other", voice }, {}, "Mila hat donnerstags Ballett")).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
    // File search, archive doc, deferred, research child, and button taps remain excluded
    expect(shouldStageLearning(job, { command: "button" }, {})).toBe(false);
    expect(shouldStageLearning(job, { command: "text" }, { fileSearch: true })).toBe(false);
    expect(shouldStageLearning(job, { command: "text" }, { archiveDoc: randomUUID() })).toBe(false);
    expect(shouldStageLearning(job, { command: "text" }, { deferred: true })).toBe(false);
    expect(shouldStageLearning({ binding: job.binding, research_parent: 42 }, { command: "text" }, {})).toBe(false);
  });
});
