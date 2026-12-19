// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const requireUserMock = vi.fn();
const getBearerTokenMock = vi.fn();
const serverClientMock = vi.fn();

vi.mock("@/lib/auth/require-user", () => ({
  requireUser: () => requireUserMock(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => serverClientMock(),
  getBearerToken: () => getBearerTokenMock(),
}));

import { GET, PATCH } from "../route";

const key = randomBytes(32).toString("hex");
const familyId = randomUUID();
const userId = randomUUID();

function buildSupabaseMock(role: "owner" | "adult" | "member" | null) {
  let memoryRow: { family_id: string; revision: string; sealed: string } | null = null;
  return {
    from: (table: string) => {
      if (table === "family_memberships") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({ data: role ? { role } : null, error: null }),
        };
        return chain;
      }
      if (table === "family_members") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: async () => ({
            data: [{ id: randomUUID(), name: "Anna", role: "adult" }],
            error: null,
          }),
        };
        return chain;
      }
      if (table === "family_memory") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: memoryRow, error: null }),
            }),
          }),
          insert: async (payload: { family_id: string; revision: string; sealed: string }) => {
            memoryRow = payload;
            return { error: null };
          },
          update: (payload: { revision: string; sealed: string }) => ({
            eq: () => ({
              eq: (_col: string, expectedRev: string) => ({
                select: async () => {
                  if (!memoryRow || memoryRow.revision !== expectedRev) return { data: [], error: null };
                  memoryRow = { family_id: familyId, revision: payload.revision, sealed: payload.sealed };
                  return { data: [{ revision: payload.revision }], error: null };
                },
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };
}

beforeEach(() => {
  process.env.FAMILY_MEMORY_KEY = key;
  requireUserMock.mockResolvedValue({ user: { id: userId }, status: null, json: null });
  getBearerTokenMock.mockResolvedValue(null);
});

afterEach(() => {
  delete process.env.FAMILY_MEMORY_KEY;
  vi.clearAllMocks();
});

describe("/api/family/memory route", () => {
  it("rejects cross-origin PATCH without Bearer token (CSRF guard)", async () => {
    const res = await PATCH(new Request("https://app.ordilo.de/api/family/memory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", origin: "https://evil.example" },
      body: JSON.stringify({ familyId, action: { kind: "add_note", note: "Test" } }),
    }));
    expect(res.status).toBe(403);
  });

  it("blocks non-adults from editing while allowing owners to add and remove notes with no-store header", async () => {
    serverClientMock.mockResolvedValue(buildSupabaseMock("member"));
    const denied = await PATCH(new Request("https://app.ordilo.de/api/family/memory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", origin: "https://app.ordilo.de" },
      body: JSON.stringify({ familyId, action: { kind: "add_note", note: "Mila hat Ballett" } }),
    }));
    expect(denied.status).toBe(403);

    const db = buildSupabaseMock("owner");
    serverClientMock.mockResolvedValue(db);

    const initial = await GET(new Request(`https://app.ordilo.de/api/family/memory?familyId=${familyId}`));
    expect(initial.status).toBe(200);
    expect(initial.headers.get("Cache-Control")).toBe("private, no-store");
    const initialBody = await initial.json();
    expect(initialBody.notes).toEqual([]);
    expect(initialBody.revision).toBeNull();

    const added = await PATCH(new Request("https://app.ordilo.de/api/family/memory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", origin: "https://app.ordilo.de" },
      body: JSON.stringify({
        familyId,
        expectedRevision: null,
        action: { kind: "add_note", note: "Mila hat donnerstags Ballett um 17 Uhr" },
      }),
    }));
    expect(added.status).toBe(200);
    const addedBody = await added.json();
    expect(addedBody.notes).toEqual(["Mila hat donnerstags Ballett um 17 Uhr"]);
    expect(typeof addedBody.revision).toBe("string");

    const removed = await PATCH(new Request("https://app.ordilo.de/api/family/memory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", origin: "https://app.ordilo.de" },
      body: JSON.stringify({
        familyId,
        expectedRevision: addedBody.revision,
        action: { kind: "remove_note", index: 0 },
      }),
    }));
    expect(removed.status).toBe(200);
    expect((await removed.json()).notes).toEqual([]);
  });
});
