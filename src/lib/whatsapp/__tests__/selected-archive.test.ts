// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateQueryEmbedding } from "@/lib/ai/embeddings";
import type { createClient } from "@/lib/supabase/admin";
import {
  archiveAllowed,
  archiveEnabled,
  archiveRestricted,
  archiveSearch,
  searchFamilyArchive,
  latestFamilyDocument,
  memberSearch,
} from "../selected-archive";

vi.mock("@/lib/ai/embeddings", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/ai/embeddings")>(),
  generateQueryEmbedding: vi.fn(async () => [0, 1]),
}));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

type FakeDoc = {
  created_at?: string;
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
  consent?: boolean | "error";
  period?: string[];
  corrected?: string;
  vectors?: { document_id: string; score: number; excerpt: string }[];
}) {
  const docs = opts.docs ?? [];
  const facts = opts.facts ?? [];
  const lexical = opts.lexical ?? [];
  const consent = opts.consent ?? true;

  const rpc = vi.fn((name: string) => {
    const read = async () => {
      if (name === "wa_corrected_body") return { data: opts.corrected ?? null, error: null };
      if (name === "wa_archive_year") return { data: opts.period ?? [], error: null };
      if (name === "wa_document_matches") return { data: opts.vectors ?? [], error: null };
      if (name === "wa_memory_read") {
        if (consent === "error") return { data: null, error: { message: "offline" } };
        return consent ? { data: { revision: randomUUID() }, error: null } : { data: null, error: null };
      }
      if (name === "lexical_search") {
        return { data: lexical, error: null };
      }
      return { data: null, error: null };
    };
    return Object.assign(read(), { abortSignal: read });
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
        order: (col: keyof FakeDoc, options: { ascending: boolean }) => {
          if (col === "created_at") docs.sort((a, b) =>
            (options.ascending ? 1 : -1) * (a.created_at ?? "").localeCompare(b.created_at ?? ""));
          return chain;
        },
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
    expect(generateQueryEmbedding).not.toHaveBeenCalled();
  });

  it("limits the latest upload to authorized metadata, even without query terms", async () => {
    const newest = { id: randomUUID(), family_id: family, status: "confirmed", document_type: "letter",
      title: "Ferienpost", summary: "Private details", secret: null, ocr_text: "Unrelated body", created_at: "2026-03-03T08:00:00Z" };
    const docs = [{ ...newest, title: "Private", family_id: randomUUID() },
      { ...newest, title: "Protected", secret: "sealed" }, { ...newest, id: randomUUID(), title: newest.title, summary: "Old deadline", corrections_text: "Familienkorrektur", created_at: "2025-01-01" }, newest];
    const client = makeClient({ docs });
    expect(await latestFamilyDocument(client, job, owner)).toEqual({
      document: { uploadedAt: newest.created_at, title: newest.title },
    });
    expect(await latestFamilyDocument(client, job, owner, true)).toEqual({
      document: { uploadedAt: newest.created_at, title: newest.title, summary: newest.summary },
    });
    expect(client.rpc).not.toHaveBeenCalledWith("wa_corrected_body", expect.anything());
    const numeric = makeClient({docs:[{...newest,title:"Gerät 7654",summary:"Wert 98765"}]});
    expect(await latestFamilyDocument(numeric, job, owner, true)).toMatchObject({
      document: { title:"Gerät [Zahl]", summary:"Wert [Zahl]" },
    });
    expect(await latestFamilyDocument(makeClient({ docs, consent: false }), job, owner)).toEqual({ document: null });
  });

  it("never reports a failed consent check as a missing document", async () => {
    const doc = { id: randomUUID(), family_id: family, status: "confirmed", document_type: "letter",
      title: "Schulpost", summary: null, secret: null, ocr_text: "Der Elternabend ist Dienstag.", created_at: "2026-03-03" };
    const client = makeClient({ docs: [doc], consent: "error" });
    await expect(latestFamilyDocument(client, job, owner)).rejects.toThrow();
    await expect(searchFamilyArchive(client, job, owner, "Elternabend")).rejects.toThrow();
    // The outbox retries a failed check instead of dropping the answer.
    await expect(archiveAllowed(client, job, owner, doc.id, "„" + doc.ocr_text + "“")).rejects.toThrow();
    const found = await archiveSearch(client, job, owner, "Archiv, Elternabend");
    expect(found?.text).toContain("gerade nicht prüfen");
    expect(found?.archiveDoc).toBeUndefined();
    vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "1");
    const config = {} as Parameters<typeof memberSearch>[1];
    const linked = await memberSearch(client, config, job, owner, "", "Wann ist Mias Elternabend?",
      { anchor: "Mia", steps: [], terms: ["Elternabend"] });
    expect(linked.text).toContain("gerade nicht prüfen");
    expect(client.from).not.toHaveBeenCalled();
  });

  it.each([
    ["Steuerbescheid 2026", "Steuerbescheid 2026"],
    ["Bescheid für 2025, Seite 1", "Bescheid für 2025, Seite 1"],
    ["Ausweis gültig bis 12.05.2031", "Ausweis gültig bis 12.05.2031"],
    ["Elternbrief Mai 2026", "Elternbrief Mai 2026"],
    ["Beitrag im Jahr 2027. Gerät 2024.", "Beitrag im Jahr 2027. Gerät [Zahl]."],
    ["Karte gültig bis Ende 2029", "Karte gültig bis Ende 2029"],
    ["Code 1998", "Code [Zahl]"],
    ["Schließfach 2024", "Schließfach [Zahl]"],
    ["Rechnung 2024-0815", "Rechnung [Zahl]-[Zahl]"],
    ["Rechnung 2024 0815", "Rechnung [Zahl] [Zahl]"],
    ["Rechnung Nr. 2024", "Rechnung Nr. [Zahl]"],
    ["Rechnungsnummer 2024", "Rechnungsnummer [Zahl]"],
    ["Zugangscode zum Vertrag 2024", "Zugangscode zum Vertrag [Zahl]"],
    ["Vertrag 2024 ist der Code", "Vertrag [Zahl] ist der Code"],
    ["Vertrag 7654", "Vertrag [Zahl]"],
    ["Kind geb. 12.05.2015", "Kind geb. 12.05.[Zahl]"],
    ["Konto 112.05.2031", "Konto 112.05.[Zahl]"],
  ])("keeps only labelled years readable in %s", async (title, expected) => {
    const client = makeClient({ docs: [{ id: randomUUID(), family_id: family, status: "confirmed",
      document_type: "letter", title, summary: title, secret: null, ocr_text: null, created_at: "2026-03-03" }] });
    expect((await latestFamilyDocument(client, job, owner, true)).document).toMatchObject({ title: expected, summary: expected });
  });

  it("keeps a bare PIN masked even if it looks like a year", async () => {
    const client = makeClient({ docs: [{ id: randomUUID(), family_id: family, status: "confirmed",
      document_type: "letter", title: "PIN 2024", summary: null, secret: null, ocr_text: null, created_at: "2026-03-03" }] });
    expect(JSON.stringify(await latestFamilyDocument(client, job, owner))).not.toContain("2024");
  });

  it("keeps relevant sentences beyond the introduction and preserves their source order", async () => {
    const id = randomUUID();
    const lines = [
      "Liebe Familien,", "wir freuen uns auf den Ausflug.", "Wir treffen uns vor der Halle.",
      "Es gibt eine Pause.", "Bitte bringt eine Trinkflasche mit.", "Sie muss beschriftet sein.",
      "Die Trinkflasche muss aus Kunststoff sein.", "Passwort: versteckterWert",
    ];
    const doc = { id, family_id: family, status: "confirmed", document_type: "letter",
      title: "Gruppenfahrt", summary: null, secret: null, ocr_text: lines.join("\n") };
    const client = makeClient({ docs: [doc] });
    const result = await searchFamilyArchive(client, job, owner, "Trinkflasche Kunststoff");
    const excerpts = result.documents[0].passages;
    expect(excerpts).toHaveLength(4);
    expect(excerpts.slice(-3)).toEqual(lines.slice(4, 7));
    expect(excerpts.join(" ")).not.toContain("versteckterWert");
  });

  it("retains the answer following the strongest match despite repeated topic words", async () => {
    const lines = ["Anmeldung zum Zeltlager", "Sie endet am 12. Mai.",
      "Das Zeltlager findet im Wald statt.", "Das Zeltlager dauert drei Tage.", "Zeltlager mit Verpflegung."];
    const client = makeClient({ docs: [{ id: randomUUID(), family_id: family, status: "confirmed",
      document_type: "letter", title: "Ferien", summary: null, secret: null, ocr_text: lines.join("\n") }] });
    const result = await searchFamilyArchive(client, job, owner, "Anmeldung Zeltlager");
    expect(result.documents[0].passages).toEqual(lines.slice(0, 4));
  });

  it("finds a missing qualifier outside a semantic hit without relying on the summary", async () => {
    const id = randomUUID();
    const excerpt = "Der Fahrradkurs beginnt heute.";
    const detail = "Helmpflicht gilt auf dem gesamten Platz.";
    const doc = { id, family_id: family, status: "confirmed", document_type: "letter",
      title: "Rundschreiben", summary: "Geänderter Ablauf", secret: null,
      ocr_text: [excerpt, "Passwort: versteckterWert", detail].join("\n") };
    const client = makeClient({ docs: [doc], vectors: [{ document_id: id, score: 0.9, excerpt }] });
    const result = await searchFamilyArchive(client, job, owner, "Fahrradkurs Helmpflicht Passwort");
    expect(result.documents[0].passages).toEqual([excerpt, detail]);
  });

  it("recovers a trailing sentence despite a distant leading boundary", async () => {
    const id = randomUUID();
    const tail = "Wer schwimmen möchte, braucht ein Handtuch.";
    const excerpt = "Angebote für Groß und Klein. " + tail.slice(0, -6);
    const doc = { id, family_id: family, status: "confirmed", document_type: "letter",
      title: "Freizeit", summary: null, secret: null,
      ocr_text: "Verschiedene ".repeat(20) + excerpt + tail.slice(-6) + " Danke euch." };
    const client = makeClient({ docs: [doc], vectors: [{document_id:id, score:0.9, excerpt}] });
    expect((await searchFamilyArchive(client, job, owner, "schwimmen")).documents[0].passages).toContain(tail);
  });

  it.each([[8,39],[-1,39],[8,62]])("restores clipped semantic evidence at %i to %i", async (start, end) => {
    const id = randomUUID();
    const line = "Für den Ausflug am Freitag bitte eine Trinkflasche mitbringen.";
    const doc = { id, family_id: family, status: "confirmed", document_type: "letter",
      title: "Gruppenpost", summary: null, secret: null, ocr_text: "Anmeldung bis Dienstag. " + line + " Beitrag bis Montag." };
    const client = makeClient({ docs: [doc], vectors: [{ document_id: id, score: 0.9, excerpt: (" " + line + " ").slice(start + 1, end + 1) }] });
    const result = await searchFamilyArchive(client, job, owner, "Ausflug Freitag");
    expect(result.documents[0].passages).toEqual([line]);
  });

  it("finds synonyms beyond the latest fifty documents with a live, quotable source", async () => {
    const id = randomUUID();
    const excerpt = "Die Überweisung für die Schulfahrt ist bis 12. Mai fällig.";
    const doc = { id, family_id: family, status: "confirmed", document_type: "letter",
      title: "Schulpost", summary: null, secret: null, ocr_text: excerpt + "\n![Logo](logo.png)\n\nSchulpost." };
    const recent = Array.from({ length: 60 }, () => ({ ...doc, id: randomUUID(), ocr_text: "Unrelated" }));
    const client = makeClient({ docs: [...recent, doc], vectors: [{ document_id: id, score: 0.8, excerpt: excerpt + "\n\nSchulpost." }] });
    const result = await searchFamilyArchive(client, job, owner, "Klassenfahrt bezahlen");
    expect(result.documents).toHaveLength(1);
    expect(result.documents[0].passages).toContain(excerpt);
    const reply = await archiveSearch(client, job, owner, "Archiv, Klassenfahrt bezahlen");
    expect(reply).toMatchObject({ archiveDoc: id, text: "„" + excerpt + "“" });
    expect(await archiveAllowed(client, job, owner, id, reply!.text)).toBe(true);
    expect(generateQueryEmbedding).toHaveBeenCalled();
  });

  it("ignores stale, low-score, disallowed, secret and foreign vector matches", async () => {
    const excerpt = "Die Überweisung ist bis 12. Mai fällig.";
    const base = { family_id: family, status: "confirmed", document_type: "letter",
      title: "Schulpost", summary: null, secret: null, ocr_text: excerpt };
    const docs = [{ corrections_text: "Frist verlängert" }, { secret: "sealed" }, { document_type: "credentials" },
      { family_id: randomUUID() }, { status: "analyzed" }, {}, {}].map(extra => ({ ...base, ...extra, id: randomUUID() }));
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", docs.slice(0, -1).map(d => d.id).join(","));
    const vectors = docs.map((doc, i) => ({ document_id: doc.id, score: i === 5 ? 0.1 : 0.8, excerpt }));
    const client = makeClient({ docs, vectors });
    expect((await searchFamilyArchive(client, job, owner, "Klassenfahrt")).documents).toEqual([]);
    expect((await archiveSearch(client, job, owner, "Archiv, Klassenfahrt"))?.archiveDoc).toBeUndefined();
  });

  it("applies an explicit family year before both lexical and semantic search", async () => {
    const base = { family_id: family, status: "confirmed", document_type: "letter",
      title: "Schulpost", summary: null, secret: null };
    const recent = { ...base, id: randomUUID(), ocr_text: "Neue Rechnung für die Klassenfahrt" };
    const old = { ...base, id: randomUUID(), ocr_text: "Alte Überweisung für die Schulfahrt" };
    const client = makeClient({ docs: [recent, old], period: [old.id],
      lexical: [{ document_id: recent.id, score: 1 }],
      vectors: [recent, old].map(d => ({ document_id: d.id, score: 0.9, excerpt: d.ocr_text })) });
    const answer = await archiveSearch(client, job, owner, "Haben wir noch die Rechnung für die Klassenfahrt von 2019?");
    expect(answer?.archiveDoc).toBe(old.id);
    expect(answer?.text).toContain("Alte Überweisung");
    expect(answer?.fileRef).toBeUndefined();
    expect(client.rpc).toHaveBeenCalledWith("wa_document_matches", expect.objectContaining({ allowed: [old.id] }));
    expect(await archiveSearch(client, job, owner, "Haben wir die Rechnung bezahlt?")).toBeUndefined();
    expect(await archiveSearch(client, job, owner, "Zeig mir meine Rechnung")).toBeUndefined();
    const missing = makeClient({ docs: [recent], period: [] });
    expect((await archiveSearch(missing, job, owner, "Suche im Archiv nach Rechnung von 2016"))?.text).toContain("2016");
    expect(missing.from).not.toHaveBeenCalled();
  });

  it("checks a saved quote against current corrections before sending it", async () => {
    const doc = { id: randomUUID(), family_id: family, status: "confirmed", document_type: "letter",
      title: "Schulpost", summary: null, secret: null, ocr_text: "Der Elternabend ist Dienstag.",
      corrections_text: "Der Elternabend ist Mittwoch." };
    const marker = { ...doc, corrections_text: "Familienkorrektur" };
    const corrected = makeClient({ docs: [marker], corrected: doc.corrections_text });
    expect((await archiveSearch(corrected, job, owner, "Archiv, Elternabend"))?.text).toContain("Mittwoch");
    expect(await archiveAllowed(makeClient({ docs: [marker] }), job, owner, doc.id, "„Der Elternabend ist Dienstag.“")).toBe(false);
    const client = makeClient({ docs: [doc] });
    expect(await archiveAllowed(client, job, owner, doc.id, "„Der Elternabend ist Dienstag.“")).toBe(false);
    expect((await archiveSearch(client, job, owner, "Archiv, Elternabend"))?.text).toContain("Mittwoch");
  });
});
