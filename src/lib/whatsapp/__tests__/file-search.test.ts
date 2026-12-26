// @vitest-environment node
import { expect, it, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { storeContext } from "../context";
import { fileSearchTerm, refineFiles, refineQuery, searchFiles, yearClue } from "../file-search";

it("extracts a literal search term from typed and dictated requests", () => {
  expect(fileSearchTerm("Suche in meinen Dateien nach Elternabend.")).toBe("Elternabend");
  expect(fileSearchTerm("Finde Dokumente mit „Schulausflug“")).toBe("Schulausflug");
  expect(fileSearchTerm("Was steht im Brief?")).toBeUndefined();
});

it("cancels a stalled database call without logging the search term", async () => {
  const slow = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(slow.signal);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const query = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      abortSignal: (signal: AbortSignal) => ({
        maybeSingle: () => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
      }),
    };
    const pending = searchFiles({ from: () => query } as never, { id: 1, binding: "test", lease: "test" },
      { actor: "actor", family: "family" }, "Elternabend");
    slow.abort();
    expect((await pending).text).toContain("nicht alle Dateien");
    expect(timeout).toHaveBeenCalledWith(15000);
    expect(warn).toHaveBeenCalledExactlyOnceWith("whatsapp.search_failed", { timeout: true });
  } finally { vi.restoreAllMocks(); }
});

vi.mock("@/lib/ai/embeddings", () => ({
  generateQueryEmbedding: vi.fn(async () => [0.2, 0.8]),
  embeddingToVectorString: (vector: number[]) => JSON.stringify(vector),
}));

const job = { id: 8, binding: "binding", lease: "claim" };
const owner = { actor: "actor", family: "family", scopes: ["tasks.read"] };
const excerpt = "Die Überweisung für die Schulfahrt ist bis 12. Mai fällig.";

function fixture(authorized = true, uploads = ["old-upload"], title = "Brief zur Schulfahrt") {
  const from = vi.fn((table: string) => {
    expect(table).toBe("user_consents");
    return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), abortSignal: vi.fn().mockReturnThis(),
      maybeSingle: async () => ({ data: { ai_data_sharing: "granted" } }) };
  });
  const rpc = vi.fn((name: string, args: Record<string, unknown>) => ({
    abortSignal: async () => {
      if (name === "wa_upload_year") return { data: uploads };
      if (name === "wa_upload_matches") {
        expect(args).toMatchObject({ seen: expect.any(Array), job: job.id, claim: job.lease });
        const source = { source_title: title, uploaded_at: "2019-03-30T23:30:00Z", document_id: "old-upload" };
        if (args.needle === title) return { data: [{ ...source, excerpt: null, score: 1 }] };
        return { data: args.query_vector || args.needle === "Schulfahrt"
          ? [{ ...source, excerpt, score: 0.82, page_no: 7 }] : [] };
      }
      return { data: name === "wa_open_upload" ? authorized : true };
    },
  }));
  return { client: { from, rpc } as unknown as Parameters<typeof searchFiles>[0], rpc };
}

it("searches the durable upload index and opens an answerable reference", async () => {
  const { client, rpc } = fixture();
  const result = await searchFiles(client, job, owner, "Klassenfahrt bezahlen");
  expect(result.fileRef).toBe("old-upload");
  expect(result.text).toContain(excerpt);
  expect(result.text).toContain("Seite 7");
  expect(result.text).toContain("Brief zur Schulfahrt · abgelegt am 31.03.2019");
  expect(result.text).toContain("https://ordilo.de/dokumente?doc=old-upload");
  expect(rpc).toHaveBeenLastCalledWith("wa_open_upload", { job: 8, claim: "claim", doc: "old-upload" });
});

it("uses exact results without a provider call and withholds quotes on revocation", async () => {
  const { client, rpc } = fixture(false);
  const result = await searchFiles(client, job, owner, "Schulfahrt");
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(result.text).not.toContain(excerpt);
  expect(result.text).not.toContain("ordilo.de");
  expect(result.fileRef).toBeUndefined();
});

it("keeps literal search available during an embedding outage", async () => {
  const { generateQueryEmbedding } = await import("@/lib/ai/embeddings");
  vi.mocked(generateQueryEmbedding).mockRejectedValueOnce(Error("offline"));
  const { client } = fixture();
  expect((await searchFiles(client, job, owner, "Klassenfahrt")).fileRef).toBeUndefined();
  expect((await searchFiles(client, job, owner, "Schulfahrt")).text).toContain(excerpt);
});

it("understands natural requests and resolves relative years at Berlin midnight", () => {
  const now = new Date("2026-12-31T23:10:00Z");
  const input = fileSearchTerm("Zeig mir nochmal den Vertrag von vor drei Jahren.");
  expect(yearClue(input!, now)).toEqual({ term: "Vertrag", year: 2024, sentOnly: false });
  expect(yearClue("Brief aus dem Jahr 2016", now)?.year).toBe(2016);
  expect(yearClue("Bescheid vom letzten Jahr", now)?.year).toBe(2026);
  expect(yearClue("Rechnung vom vorletzten Jahr", now)?.year).toBe(2025);
  expect(yearClue("Elternabend")).toBeUndefined();
  expect(fileSearchTerm("Kannst du mir die Rechnung, die ich dir 2021 geschickt habe, zeigen?"))
    .toBe("Rechnung, die ich dir 2021 geschickt habe");
  expect(fileSearchTerm("Schick die Rechnung an Paul")).toBeUndefined();
});

it("applies the same explicit period before lexical and semantic ranking", async () => {
  const { client, rpc } = fixture();
  const result = await searchFiles(client, job, owner, "Brief, den ich dir 2022 geschickt habe");
  expect(result.fileRef).toBe("old-upload");
  expect(rpc.mock.calls[0]).toEqual(["wa_upload_year", { job: 8, claim: "claim", target_year: 2022, sent_only: true }]);
  const lookups = rpc.mock.calls.filter(([name]) => name === "wa_upload_matches");
  expect(lookups).toHaveLength(2);
  expect(lookups.every(([, args]) => JSON.stringify(args.allowed) === '["old-upload"]')).toBe(true);
});

it("does not silently widen a missing year", async () => {
  const { client, rpc } = fixture(true, []);
  const answer = await searchFiles(client, job, owner, "Schulfahrt von 2023");
  expect(answer.fileRef).toBeUndefined();
  expect(answer.text).toContain("2023");
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("refines short messages while preserving the original year until corrected", () => {
  const prior = { term:"Rechnung von 2023",seen:[randomUUID()] };
  const detail = refineQuery(prior,"Vom Zahnarzt.");
  expect(detail).toEqual({ term:"Rechnung Zahnarzt von 2023",seen:[] });
  expect(refineQuery(detail!,"Nein, die von 2021")?.term).toBe("Rechnung Zahnarzt von 2021");
  expect(refineQuery(prior,"Nächster Treffer")).toEqual(prior);
  expect(refineQuery(prior,"Was steht morgen an?")).toBeUndefined();
  expect(refineQuery(prior,"Privat: Geschenke")).toBeUndefined();
});

it("does not repeat seen matches when switching from literal to semantic lookup",async () => {
  const { client,rpc } = fixture();
  const result = await searchFiles(client,job,owner,"Schulfahrt",["old-upload"]);
  expect(result.text).toContain("keinen weiteren");
  expect(rpc.mock.calls.map(([name]) => name)).not.toContain("wa_open_upload");
});

it("binds the encrypted search to the same actor, family, channel and direct follow-up",async () => {
  const config = { number:"49123456789",phoneId:"123",access:"",key:randomBytes(32).toString("hex"),secret:"",verify:"",version:"v27.0" };
  const hidden = randomUUID();
  const sealed = storeContext(config,job.binding,"query",owner,{
    visible:[], filter:{ from:null, through:null, match:null }, more:false, fileQuery:{ term:"Schulfahrt",seen:[hidden] },
  });
  const { client,rpc } = fixture();
  const stub = { ...client, rpc:vi.fn((name:string,args:Record<string,unknown>) =>
    name === "wa_agent_context" ? { data:{ source:"query",sealed } } : rpc(name,args)) };
  const api = stub as unknown as typeof client;
  const msg = { command:"text" as const, to:config.number, text:"Nächster Treffer" };
  for (const extra of [{ forwarded:true },{ context:"quote" }])
    expect(await refineFiles(api,config,job,owner,{ ...msg,...extra })).toBeUndefined();
  expect(stub.rpc).not.toHaveBeenCalled();
  expect(await refineFiles(api,config,job,{ ...owner,family:"other" },msg)).toBeUndefined();
  expect(await refineFiles(api,config,job,{ ...owner,actor:"other" },msg)).toBeUndefined();
  expect(await refineFiles(api,config,{ ...job,binding:"other" },owner,msg)).toBeUndefined();
  const next = await refineFiles(api,config,job,owner,msg);
  expect(next?.refs?.fileQuery?.seen).toEqual([hidden,"old-upload"]);
  expect(sealed).not.toContain("Schulfahrt");
});

it("labels a title-only hit without fabricating a quote or using a model", async () => {
  const { client, rpc } = fixture();
  const result = await searchFiles(client, job, owner, "Brief zur Schulfahrt");
  expect(result.text).toContain("Gefunden – Brief zur Schulfahrt");
  expect(result.text).not.toContain(excerpt);
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(["wa_upload_matches", "wa_open_upload"]);
});

it("keeps unsafe titles out of results and skips seen files before ranking", async () => {
  const { client, rpc } = fixture(true, [], "Login https://untrusted.invalid Passwort: Secret");
  const result = await searchFiles(client, job, owner, "Fahrt", ["seen"]);
  expect(result.text).toContain(excerpt);
  expect(result.text).not.toMatch(/untrusted|Secret/);
  const hits = rpc.mock.calls.filter(([name]) => name === "wa_upload_matches");
  expect(hits).toHaveLength(2);
  for (const [, args] of hits) expect(args.seen).toEqual(["seen"]);
});

it.each([
  ["Hast du noch den alten Mietvertrag von 2016?", "Mietvertrag von 2016"],
  ["Wo finde ich nochmal unsere Rechnung vom Zahnarzt?", "Rechnung vom Zahnarzt"],
  ["Ich suche das PDF von vor zehn Jahren", "PDF von vor zehn Jahren"],
  ["Kannst du mir mal das Foto von der Schulfahrt raussuchen?", "Foto von der Schulfahrt"],
  ["Ich brauche noch mal den Steuerbescheid aus dem Jahr 2019.", "Steuerbescheid aus dem Jahr 2019"],
  ["Weißt du noch, wo der Kaufvertrag von 2020 liegt?", "Kaufvertrag von 2020"],
])("recognizes a casual request for an old upload: %s", (text, term) => {
  expect(fileSearchTerm(text)).toBe(term);
});

it.each([
  "Hast du die Rechnung bezahlt?", "Hast du noch die Rechnung überwiesen?",
  "Kannst du mir den Vertrag kündigen?", "Wo ist mein Kind?", "Schick mir den Mietvertrag",
  "Ich brauche deine Hilfe", "Ist mein Steuerbescheid da?", "Lösch die Datei",
])("does not mistake an action or unrelated question for a search: %s", text => {
  expect(fileSearchTerm(text)).toBeUndefined();
});

it("resolves long relative periods and distinguishes an upload year from a date in the document", () => {
  const now = new Date("2026-03-01T10:00:00Z");
  expect(yearClue("Brief von vor einem Jahr", now)?.year).toBe(2025);
  expect(yearClue("Foto von vor zehn Jahren", now)?.year).toBe(2016);
  const query = fileSearchTerm("Hast du noch das Foto, das ich dir vor sechs Jahren weitergeleitet hab?");
  expect(yearClue(query!, now)).toEqual({ term: "Foto", year: 2020, sentOnly: true });
  const corrected = refineQuery({ term: "Brief von 2019", seen: [] }, "Nein, von vor einem Jahr");
  expect(yearClue(corrected!.term, now)?.year).toBe(2025);
  expect(refineQuery({ term: "Brief", seen: [] }, "Der Urlaub 2024")).toBeUndefined();
});
