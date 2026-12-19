// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { createClient } from "@/lib/supabase/admin";
import {
  archiveAllowed,
  archiveEnabled,
  archiveRestricted,
  archiveSearch,
  searchFamilyArchive,
} from "../selected-archive";

afterEach(() => vi.unstubAllEnvs());

type FakeDoc = {
  id: string;
  family_id: string;
  status: string;
  document_type: string | null;
  secret: string | null;
  title: string | null;
  ocr_text: string | null;
  corrections_text?: string | null;
  summary: string | null;
};

type FakeFact = {
  document_id: string;
  family_id: string;
  confirmed: boolean;
  label: string;
  value: string;
};

function makeClient(opts: {
  docs?: FakeDoc[];
  facts?: FakeFact[];
  lexical?: { document_id: string; score: number }[];
  consent?: boolean;
}) {
  const docs = opts.docs ?? [];
  const facts = opts.facts ?? [];
  const lexical = opts.lexical ?? [];
  const consent = opts.consent ?? true;

  const rpc = vi.fn(async (name: string) => {
    if (name === "wa_memory_read") {
      return consent ? { data: { revision: randomUUID() }, error: null } : { data: null, error: null };
    }
    if (name === "lexical_search") {
      return { data: lexical, error: null };
    }
    return { data: null, error: null };
  });

  const from = vi.fn((table: string) => {
    if (table === "documents") {
      const filters: Array<(d: FakeDoc) => boolean> = [];
      const chain = {
        select: () => chain,
        eq: (col: keyof FakeDoc, val: unknown) => { filters.push(d => d[col] === val); return chain; },
        neq: (col: keyof FakeDoc, val: unknown) => { filters.push(d => d[col] !== val); return chain; },
        is: (col: keyof FakeDoc, val: unknown) => { filters.push(d => d[col] === val); return chain; },
        in: (col: keyof FakeDoc, vals: unknown[]) => { filters.push(d => vals.includes(d[col])); return chain; },
        order: () => chain,
        limit: async (n: number) => ({
          data: docs.filter(d => filters.every(f => f(d))).slice(0, n),
          error: null,
        }),
      };
      return chain;
    }
    if (table === "document_facts") {
      const filters: Array<(f: FakeFact) => boolean> = [];
      const chain = {
        select: () => chain,
        eq: (col: keyof FakeFact, val: unknown) => { filters.push(f => f[col] === val); return chain; },
        in: (col: keyof FakeFact, vals: unknown[]) => { filters.push(f => vals.includes(f[col])); return chain; },
        limit: async (n: number) => ({
          data: facts.filter(f => filters.every(fn => fn(f))).slice(0, n),
          error: null,
        }),
      };
      return chain;
    }
    throw Error("Unexpected table " + table);
  });

  return { rpc, from } as unknown as ReturnType<typeof createClient>;
}

describe("selected-archive default-on family document search", () => {
  const binding = randomUUID();
  const family = randomUUID();
  const job = { id: 1, lease: "lease-1", binding };
  const owner = { actor: randomUUID(), family, scopes: ["tasks.read"] };

  it("enables full family archive by default and respects kill-switches and optional UUID allowlists", () => {
    expect(archiveEnabled(binding)).toBe(true);
    expect(archiveRestricted()).toBe(false);

    vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING", "0");
    expect(archiveEnabled(binding)).toBe(false);

    vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING", binding);
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", "not-a-uuid");
    expect(archiveEnabled(binding)).toBe(false);

    const docId = randomUUID();
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", docId);
    expect(archiveEnabled(binding)).toBe(true);
    expect(archiveRestricted()).toBe(true);
  });

  it("searches confirmed family documents and facts while strictly excluding credentials, secrets, and unconfirmed docs", async () => {
    const contractId = randomUUID();
    const credId = randomUUID();
    const secretId = randomUUID();
    const draftId = randomUUID();

    const client = makeClient({
      lexical: [
        { document_id: contractId, score: 0.9 },
        { document_id: credId, score: 0.99 },
        { document_id: secretId, score: 0.98 },
      ],
      docs: [
        {
          id: contractId,
          family_id: family,
          status: "confirmed",
          document_type: "contract",
          secret: null,
          title: "Stromvertrag Vattenfall",
          summary: "Ökostromtarif mit 4 Wochen Kündigungsfrist.",
          ocr_text: "Vertragslaufzeit bis 31.12.2027. Die Kündigungsfrist beträgt 4 Wochen zum Monatsende.\nPasswort: superSecret123",
        },
        {
          id: credId,
          family_id: family,
          status: "confirmed",
          document_type: "credentials",
          secret: null,
          title: "Stromvertrag Login",
          summary: "Zugangsdaten",
          ocr_text: "Kündigungsfrist Login geheim",
        },
        {
          id: secretId,
          family_id: family,
          status: "confirmed",
          document_type: "note",
          secret: "enc:v1:ciphertext",
          title: "Geheime Notiz Stromvertrag",
          summary: "Geheim",
          ocr_text: "Kündigungsfrist geheim",
        },
        {
          id: draftId,
          family_id: family,
          status: "uploaded",
          document_type: "contract",
          secret: null,
          title: "Unbestätigter Stromvertrag",
          summary: "Entwurf",
          ocr_text: "Kündigungsfrist 2 Wochen",
        },
      ],
      facts: [
        { document_id: contractId, family_id: family, confirmed: true, label: "Kundennummer", value: "VF-884422" },
        { document_id: contractId, family_id: family, confirmed: true, label: "Passwort", value: "hunter2" },
        { document_id: credId, family_id: family, confirmed: true, label: "Kundennummer", value: "LEAK-CRED" },
      ],
    });

    const result = await searchFamilyArchive(client, job, owner, "Wie ist die Kündigungsfrist beim Stromvertrag?");
    expect(result.totalMatches).toBe(1);
    expect(result.documents).toHaveLength(1);
    expect(result.documents[0].title).toBe("Stromvertrag Vattenfall");
    expect(result.documents[0].facts).toEqual([{ label: "Kundennummer", value: "VF-884422" }]);
    expect(result.documents[0].passages.join(" ")).toContain("4 Wochen zum Monatsende");
    expect(JSON.stringify(result)).not.toContain("superSecret123");
    expect(JSON.stringify(result)).not.toContain("hunter2");
    expect(JSON.stringify(result)).not.toContain("LEAK-CRED");
    expect(JSON.stringify(result)).not.toContain("Unbestätigter");
  });

  it("supports explicit archiveSearch and archiveAllowed across full family archive without env allowlist", async () => {
    const docId = randomUUID();
    const client = makeClient({
      docs: [{
        id: docId,
        family_id: family,
        status: "confirmed",
        document_type: "letter",
        secret: null,
        title: "Kita-Brief",
        summary: null,
        ocr_text: "Das Sommerfest der Kita beginnt am Freitag um 15 Uhr.",
      }],
    });

    const res = await archiveSearch(client, job, owner, "Suche in unserem Archiv nach Sommerfest Kita");
    expect(res?.archiveDoc).toBe(docId);
    expect(res?.text).toBe("„Das Sommerfest der Kita beginnt am Freitag um 15 Uhr.“");

    const allowed = await archiveAllowed(client, job, owner, docId, res!.text);
    expect(allowed).toBe(true);
  });

  it("returns empty results when AI consent is revoked", async () => {
    const docId = randomUUID();
    const client = makeClient({
      consent: false,
      docs: [{
        id: docId,
        family_id: family,
        status: "confirmed",
        document_type: "contract",
        secret: null,
        title: "Mietvertrag",
        summary: "Miete",
        ocr_text: "Die Miete beträgt 1200 Euro.",
      }],
    });

    const result = await searchFamilyArchive(client, job, owner, "Mietvertrag");
    expect(result).toEqual({ documents: [], totalMatches: 0 });
  });
});
