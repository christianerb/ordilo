// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { open, seal, type Config } from "../config";
import { decodeMergedMemory, familyMemoryKey, memoryKey, memoryStore } from "../memory";
import {
  mergeMemory,
  personalMemorySchema,
  sharedFamilyMemorySchema,
  splitMemory,
  type Memory,
} from "@/lib/agent/memory";
import { currentDetails } from "@/lib/agent/personal-details";
import { explainRecall } from "@/lib/agent/recall";
import type { FamilyGraph } from "@/lib/agent/family-graph";

const config: Config = {
  number: "491701234567",
  phoneId: "123",
  access: "a".repeat(20),
  key: randomBytes(32).toString("hex"),
  secret: "s".repeat(20),
  verify: "v".repeat(20),
  version: "v27.0",
};

describe("shared family_memory multiplayer brain", () => {
  it("splits and merges personal preferences vs shared family knowledge and migrates legacy blobs", () => {
    const legacy: Memory = {
      version: 1,
      short: true,
      emojis: false,
      tone: "direct",
      initiative: true,
      notes: ["Leo hat donnerstags Judo um 16 Uhr", "Wir wohnen in Hamburg"],
    };

    const { personal, shared } = splitMemory(legacy);
    expect(personalMemorySchema.parse(personal)).toEqual({
      version: 1,
      short: true,
      emojis: false,
      tone: "direct",
      initiative: true,
    });
    expect(sharedFamilyMemorySchema.parse(shared)).toEqual({
      version: 1,
      notes: legacy.notes,
    });

    // Legacy fallback when family_memory is not yet initialized
    expect(mergeMemory(legacy, null)).toEqual(legacy);

    // Split merge when family_memory exists
    expect(mergeMemory(personal, shared)).toEqual(legacy);
  });

  it("shares notes and details between two parents on different WhatsApp bindings with independent preferences", async () => {
    const familyId = randomUUID();
    const momActor = randomUUID();
    const dadActor = randomUUID();
    const momBinding = randomUUID();
    const dadBinding = randomUUID();

    let sharedRow: { revision: string; sealed: string } | null = null;
    let momRow: { revision: string; sealed: string } | null = null;
    const dadPersonal = seal(config, memoryKey(dadBinding, { actor: dadActor, family: familyId, scopes: ["tasks.read"] }), {
      version: 1,
      short: true,
      tone: "direct",
    });

    const momRpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === "wa_memory_read") {
        return {
          data: {
            revision: momRow?.revision ?? null,
            context_revision: momRow?.revision ?? null,
            sealed: momRow?.sealed ?? null,
            family_revision: sharedRow?.revision ?? null,
            family_context_revision: sharedRow?.revision ?? null,
            family_sealed: sharedRow?.sealed ?? null,
          },
          error: null,
        };
      }
      if (name === "wa_memory_save") {
        expect(args.update_family).toBe(true);
        momRow = { revision: randomUUID(), sealed: String(args.sealed_value) };
        sharedRow = { revision: randomUUID(), sealed: String(args.family_sealed) };
        return { data: true, error: null };
      }
      return { data: null, error: null };
    });

    const momJob = { id: 1, lease: randomUUID(), binding: momBinding, event_key: "e".repeat(64) };
    const momAuth = { actor: momActor, family: familyId, scopes: ["tasks.read"] };
    await memoryStore(
      { rpc: momRpc } as unknown as Parameters<typeof memoryStore>[0],
      config,
      momJob,
      momAuth,
    ).handle({ kind: "add", note: "Mila hat montags Ballett um 17 Uhr" }, config.number);

    expect(sharedRow).not.toBeNull();
    const decodedShared = sharedFamilyMemorySchema.parse(open(config, familyMemoryKey(familyId), sharedRow!.sealed));
    expect(decodedShared.notes).toEqual(["Mila hat montags Ballett um 17 Uhr"]);

    // Dad reads from his own binding with his own personal style ("direct", short: true)
    const dadMerged = decodeMergedMemory(
      config,
      memoryKey(dadBinding, { actor: dadActor, family: familyId, scopes: ["tasks.read"] }),
      familyId,
      { sealed: dadPersonal, family_sealed: sharedRow!.sealed },
    );
    expect(dadMerged.notes).toEqual(["Mila hat montags Ballett um 17 Uhr"]);
    expect(dadMerged.short).toBe(true);
    expect(dadMerged.tone).toBe("direct");
  });

  it("lets a partner read shared self-details and attributes recall to the partner who shared it", () => {
    const momActor = randomUUID();
    const dadActor = randomUUID();
    const momMemberId = randomUUID();
    const dadMemberId = randomUUID();
    const childId = randomUUID();
    const now = new Date("2026-06-10T10:00:00Z");

    const dadGraph: FamilyGraph = {
      actor: dadActor,
      members: [
        { id: momMemberId, name: "Lisa", linked_user_id: momActor, birthdate: null },
        { id: dadMemberId, name: "Christian", linked_user_id: dadActor, birthdate: null },
        { id: childId, name: "Leo", linked_user_id: null, birthdate: null },
      ],
      edges: [
        { member_id: childId, related_member_id: dadMemberId, role: "Kind" },
        { member_id: childId, related_member_id: momMemberId, role: "Kind" },
      ],
    };

    const memory: Memory = {
      version: 1,
      notes: [],
      details: [{
        member: momMemberId,
        kind: "routine",
        value: "dienstags um 18 Uhr Yoga",
        observed: "2026-06-08T09:00:00.000Z",
        source: "text",
        relationship: "self",
        sharedBy: "Lisa",
      }],
      learning: [{
        memberId: childId,
        since: "2026-06-01T00:00:00.000Z",
        relationship: "child",
        fact: {
          value: "Grundschule Nord",
          institution: "school",
          source: "text",
          event: "a".repeat(64),
          observed: "2026-06-09T09:00:00.000Z",
          validUntil: "2027-06-09T09:00:00.000Z",
          sharedBy: "Lisa",
        },
      }],
    };

    // Dad can read Lisa's shared routine
    const lisaDetails = currentDetails(memory.details!, dadGraph, "Lisa", now);
    expect(lisaDetails).toHaveLength(1);
    expect(lisaDetails[0].value).toBe("dienstags um 18 Uhr Yoga");

    // Attribution to Lisa when Dad asks "Woher weißt du das?"
    const rev = randomUUID();
    const graphRev = "b".repeat(64);
    const schoolOrigin = explainRecall(
      { person: "leo", graph: graphRev, memory: rev, evidence: { member: childId, kind: "school" } },
      "Woher weißt du das?",
      { graph: dadGraph, revision: graphRev },
      memory,
      rev,
      now,
    );
    expect(schoolOrigin).toContain("Lisa hat mir am");
    expect(schoolOrigin).toContain("Leo");

    const routineOrigin = explainRecall(
      { person: "lisa", graph: graphRev, memory: rev, evidence: { member: momMemberId, kind: "routine" } },
      "Woher weißt du das?",
      { graph: dadGraph, revision: graphRev },
      memory,
      rev,
      now,
    );
    expect(routineOrigin).toContain("Lisa hat mir das am");
  });
});

it("does not claim the old plan is current while a delivered change is awaiting retry", async () => {
  const revision = randomUUID();
  const rpc = vi.fn().mockResolvedValue({ data: { revision, learning_pending: true, sealed: null } });
  const store = memoryStore({ rpc } as unknown as Parameters<typeof memoryStore>[0], config,
    { id: 2, lease: randomUUID(), binding: randomUUID(), event_key: "a".repeat(64) },
    { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read"] });
  const result = await store.retrieve({ subject: "self", history: false, name: null, anchor: "Insel" },
    "Wie kommen wir zur Insel?", config.number, revision);
  expect(result.text).toContain("prüfe noch");
  expect(rpc).toHaveBeenCalledOnce();
});
