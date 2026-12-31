// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyFamilyMemoryPatch,
  emptySharedFamilyMemory,
  formatFamilyMemoryForPrompt,
  loadFamilyMemory,
  openFamilyMemory,
  resolveFamilyMemoryKey,
  saveFamilyMemory,
  sealFamilyMemory,
  serializeFamilyMemoryForClient,
} from "../store";
import { decodeMergedMemory, familyMemoryKey, memoryKey } from "@/lib/whatsapp/memory";
import type { Config } from "@/lib/whatsapp/config";
import { buildAgenticSystemPrompt } from "@/lib/ai/chat";

const key = randomBytes(32).toString("hex");
const altKey = randomBytes(32).toString("hex");

afterEach(() => {
  delete process.env.FAMILY_MEMORY_KEY;
  delete process.env.WHATSAPP_DATA_KEY;
});

describe("shared family_memory store & Web/iOS <-> WhatsApp parity", () => {
  it("resolves FAMILY_MEMORY_KEY over WHATSAPP_DATA_KEY and rejects invalid keys", () => {
    expect(resolveFamilyMemoryKey()).toBeNull();
    process.env.WHATSAPP_DATA_KEY = key;
    expect(resolveFamilyMemoryKey()).toBe(key);
    process.env.FAMILY_MEMORY_KEY = altKey;
    expect(resolveFamilyMemoryKey()).toBe(altKey);
    process.env.FAMILY_MEMORY_KEY = "not-hex";
    expect(resolveFamilyMemoryKey()).toBeNull();
  });

  it("uses byte-compatible AES-256-GCM encryption between Web/iOS store and WhatsApp decodeMergedMemory", () => {
    const familyId = randomUUID();
    const binding = randomUUID();
    const actor = randomUUID();
    const waConfig: Config = {
      number: "491701234567",
      phoneId: "123",
      access: "a".repeat(20),
      key,
      secret: "s".repeat(20),
      verify: "v".repeat(20),
      version: "v27.0",
    };

    const shared = {
      version: 1 as const,
      notes: ["Mila hat donnerstags Ballett um 17 Uhr", "Wir wohnen in Hamburg"],
    };

    const sealedFromApp = sealFamilyMemory(key, familyId, shared);
    expect(openFamilyMemory(key, familyId, sealedFromApp)).toEqual(shared);

    // Wrong familyId AAD must fail decryption
    expect(() => openFamilyMemory(key, randomUUID(), sealedFromApp)).toThrow();

    // WhatsApp reads the exact blob written by Web/iOS App seamlessly
    const mergedInWhatsApp = decodeMergedMemory(
      waConfig,
      memoryKey(binding, { actor, family: familyId, scopes: ["tasks.read"] }),
      familyId,
      { sealed: null, family_sealed: sealedFromApp },
    );
    expect(mergedInWhatsApp.notes).toEqual(shared.notes);
    expect(familyMemoryKey(familyId)).toBe("family_memory:" + familyId);
  });

  it("applies patches (add/remove note, remove detail/school/plan, clear_all) and enforces optimistic concurrency", async () => {
    const familyId = randomUUID();
    const memberId = randomUUID();
    const eventHash = "b".repeat(64);
    const now = new Date("2026-06-15T10:00:00Z");

    let row: { family_id: string; revision: string; sealed: string } | null = null;
    const mockClient = {
      from: (table: string) => {
        expect(table).toBe("family_memory");
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: row, error: null }),
            }),
          }),
          insert: async (payload: { family_id: string; revision: string; sealed: string }) => {
            if (row) return { error: { code: "23505" } };
            row = payload;
            return { error: null };
          },
          update: (payload: { revision: string; sealed: string }) => ({
            eq: () => ({
              eq: (_col: string, expectedRev: string) => ({
                select: async () => {
                  if (!row || row.revision !== expectedRev) return { data: [], error: null };
                  row = { family_id: familyId, revision: payload.revision, sealed: payload.sealed };
                  return { data: [{ revision: payload.revision }], error: null };
                },
              }),
            }),
          }),
        };
      },
    } as unknown as Parameters<typeof loadFamilyMemory>[0];

    const initial = await loadFamilyMemory(mockClient, familyId, key);
    expect(initial.configured).toBe(true);
    expect(initial.revision).toBeNull();
    expect(initial.memory).toEqual(emptySharedFamilyMemory());

    const added = applyFamilyMemoryPatch(initial.memory, { kind: "add_note", note: "Leo hat dienstags Judo" });
    expect(added.ok).toBe(true);
    if (!added.ok) return;

    const firstSave = await saveFamilyMemory(mockClient, familyId, {
      ...added.next,
      details: [{
        member: memberId,
        kind: "hobby",
        value: "Fußball",
        observed: "2026-06-10T10:00:00Z",
        relationship: "child",
        sharedBy: "Anna",
      }],
      learning: [{
        memberId,
        since: "2026-01-01T00:00:00Z",
        relationship: "child",
        fact: {
          value: "Stadtteilschule Mitte",
          institution: "school",
          source: "text",
          event: eventHash,
          observed: "2026-06-01T10:00:00Z",
          validUntil: "2027-07-01T00:00:00Z",
          sharedBy: "Anna",
        },
      }],
      plans: [{
        memberId,
        relationship: "child",
        since: "2026-06-01T00:00:00Z",
        versions: [{
          event: eventHash,
          topic: "Sommer",
          statement: "Klassenfahrt im Juli",
          source: "text",
          observed: "2026-06-10T10:00:00Z",
          expires: "2026-07-30T00:00:00Z",
          sharedBy: "Christian",
        }],
      }],
    }, null, key);
    expect(firstSave.ok).toBe(true);
    if (!firstSave.ok) return;

    const unavailable = await loadFamilyMemory(mockClient, familyId, altKey);
    expect(unavailable).toMatchObject({ configured: false, revision: null });
    expect((await loadFamilyMemory(mockClient, familyId, key)).memory).toEqual(firstSave.memory);

    // Stale revision fails with conflict
    const conflict = await saveFamilyMemory(mockClient, familyId, emptySharedFamilyMemory(), randomUUID(), key);
    expect(conflict).toEqual({ ok: false, reason: "conflict" });

    // Serialization and prompt formatting resolve member names & partner attribution
    const members = [{ id: memberId, name: "Leo", role: "child" }];
    const clientView = serializeFamilyMemoryForClient(firstSave.memory, members, now);
    expect(clientView.notes).toEqual(["Leo hat dienstags Judo"]);
    expect(clientView.schools[0]).toMatchObject({ memberName: "Leo", value: "Stadtteilschule Mitte", sharedBy: "Anna" });
    expect(clientView.details[0]).toMatchObject({ memberName: "Leo", kindLabel: "Hobby", value: "Fußball", sharedBy: "Anna" });
    expect(clientView.plans[0]).toMatchObject({ memberName: "Leo", statement: "Klassenfahrt im Juli", sharedBy: "Christian" });

    const formatted = formatFamilyMemoryForPrompt(firstSave.memory, members, now);
    expect(formatted).toContain("Leo hat dienstags Judo");
    expect(formatted).toContain("Leo: Schule Stadtteilschule Mitte (geteilt von Anna)");
    expect(formatted).toContain("Plan Leo: Klassenfahrt im Juli (geteilt von Christian)");

    const cancelled = structuredClone(firstSave.memory);
    cancelled.plans![0].versions[0].cancelled = true;
    cancelled.plans![0].versions[0].statement = "Die Klassenfahrt fällt aus.";
    const cancellation = formatFamilyMemoryForPrompt(cancelled, members, now);
    expect(cancellation).toContain("Absage Leo: Die Klassenfahrt fällt aus.");
    expect(cancellation).not.toContain("Plan Leo:");

    // Prompt places family memory inside AKTUELLER KONTEXT at the end (preserving prefix cache)
    const prompt = buildAgenticSystemPrompt({
      members: [{ name: "Leo", role: "child" }],
      documentCount: 4,
      speakerName: "Anna",
      familyMemory: formatted,
    }, now);
    const ctxIdx = prompt.indexOf("AKTUELLER KONTEXT:");
    const memIdx = prompt.indexOf("GEMEINSAMES FAMILIENGEDÄCHTNIS");
    expect(ctxIdx).toBeGreaterThan(0);
    expect(memIdx).toBeGreaterThan(ctxIdx);

    // Removing individual items and clearing all works cleanly
    const removedSchool = applyFamilyMemoryPatch(firstSave.memory, { kind: "remove_school", memberId });
    expect(removedSchool.ok && removedSchool.next.learning?.[0]?.fact).toBeUndefined();
    const removedDetail = applyFamilyMemoryPatch(firstSave.memory, {
      kind: "remove_detail", memberId, detailKind: "hobby", value: "Fußball",
    });
    expect(removedDetail.ok && removedDetail.next.details).toBeUndefined();
    const removedPlan = applyFamilyMemoryPatch(firstSave.memory, { kind: "remove_plan", memberId, event: eventHash });
    expect(removedPlan.ok && removedPlan.next.plans).toBeUndefined();
    const cleared = applyFamilyMemoryPatch(firstSave.memory, { kind: "clear_all" });
    expect(cleared).toEqual({ ok: true, next: emptySharedFamilyMemory() });
    const party = () => ({ actor: randomUUID(), member: randomUUID() });
    const kept = { shopping: ["Tee"], requests: [{ id: "1234abcd", text: "Frühdienst?", from: party(),
      to: party(), created: new Date().toISOString() }] };
    expect(applyFamilyMemoryPatch({ ...firstSave.memory, ...kept }, { kind: "clear_all" }))
      .toEqual({ ok: true, next: { ...emptySharedFamilyMemory(), ...kept } });
  });
});

it("round-trips full multibyte capacity and ranks late entries before the prompt cutoff", () => {
  const family = randomUUID(), member = randomUUID();
  const now = new Date("2026-09-10T00:00:00Z");
  const notes = Array.from({length:200}, (_,i)=>String(i).padEnd(160,"界"));
  notes[199] = "Die Schuppenschlüssel liegen im Korb";
  const details = Array.from({length:200}, (_,i)=>({
    member, relationship:"child" as const, kind:"hobby" as const,
    value:String(i).padEnd(120,"界"), observed:now.toISOString(),
  }));
  details[199].value = "Bogenschießen";
  const full = { ...emptySharedFamilyMemory(), notes, details };
  const cipher = sealFamilyMemory(key,family,full);
  expect(cipher.length).toBeGreaterThan(16384);
  expect(cipher.length).toBeLessThanOrEqual(524288);
  expect(openFamilyMemory(key,family,cipher)).toEqual(full);
  expect(applyFamilyMemoryPatch(full,{kind:"add_note",note:"Noch etwas"}).ok).toBe(false);
  const removed = applyFamilyMemoryPatch(full,{kind:"remove_note",index:199});
  expect(removed.ok && removed.next.notes).toEqual(notes.slice(0,199));
  const members = [{id:member,name:"Leni",role:"child"}];
  const prompt = formatFamilyMemoryForPrompt(full,members,now,"Wo sind die Schuppenschlüssel?");
  expect(prompt.startsWith("- "+notes[199])).toBe(true);
  expect(prompt.length).toBeLessThanOrEqual(1500);
  const complete = new Set([...notes.map(n=>"- "+n),...details.map(d=>"- Leni (Hobby): "+d.value)]);
  expect(prompt.split("\n").every(line=>complete.has(line))).toBe(true);
  const query = "Wann ist Bogenschießen?";
  expect(formatFamilyMemoryForPrompt(full,members,now,query)).toContain("Bogenschießen");
  expect(formatFamilyMemoryForPrompt(full,members,new Date(+now+181*86400000),query)).not.toContain("Bogenschießen");
});

it("prioritizes implicit preferences in a crowded meal or gift request",()=>{
  const member=randomUUID(), now=new Date();
  const members=[{id:member,name:"Mira",role:"child"}];
  const base={member,observed:now.toISOString(),relationship:"child" as const};
  const full={...emptySharedFamilyMemory(),notes:Array.from({length:200},(_,i)=>"Regal "+i),
    details:[{...base,kind:"preference" as const,value:"isst keine Pilze"},
      {...base,kind:"hobby" as const,value:"Klettern"}]};
  expect(formatFamilyMemoryForPrompt(full,members,now,"Was kochen wir?").split("\n")[0]).toContain("isst keine Pilze");
  expect(formatFamilyMemoryForPrompt(full,members,now,"Was soll ich schenken?")).toContain("Klettern");
  expect(formatFamilyMemoryForPrompt(full,members,new Date(+now+181*86400000),"Was kochen wir?")).not.toContain("Pilze");
});

it("finds late household items by purpose or regional vocabulary without network access",()=>{
  const notes=[...Array.from({length:190},(_,i)=>"Regal "+i),"Tortenglocke im Bastelschrank","Brotdosen im Flur"];
  const search=(q:string)=>formatFamilyMemoryForPrompt({version:1,notes},[],new Date(),q).split("\n")[0];
  expect(search("Womit kann ich den Kuchen abdecken?")).toContain("Bastelschrank");
  expect(search("Wo ist die Vesperdose?")).toContain("Flur");
});

it("deletes only the selected category and refuses ambiguous legacy deletions",()=>{
  const member=randomUUID(), now=new Date();
  const base={member,observed:now.toISOString(),kind:"preference" as const,value:"Orange",relationship:"self" as const};
  const memory={...emptySharedFamilyMemory(),details:[{...base,category:"Farbe" as const},{...base,category:"Obst" as const}]};
  const view=serializeFamilyMemoryForClient(memory,[],now);
  expect(view.details.map(d=>d.category)).toEqual(["Farbe","Obst"]);
  const action={kind:"remove_detail" as const,memberId:member,detailKind:"preference",value:"Orange"};
  expect(applyFamilyMemoryPatch(memory,action).ok).toBe(false);
  const updated=applyFamilyMemoryPatch(memory,{...action,category:view.details[0].category});
  expect(updated.ok && updated.next.details).toEqual([memory.details[1]]);
});
