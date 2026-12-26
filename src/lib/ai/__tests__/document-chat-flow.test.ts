import { beforeEach, describe, expect, it, vi } from "vitest";
const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ withScope: vi.fn(), captureException: vi.fn() }));
vi.mock("openai", () => ({ default: class { responses = { create }; } }));
vi.mock("@/lib/ai/search", async (load) => {
  const actual = await load<typeof import("../search")>();
  return { ...actual, hybridSearch: vi.fn(async () => [{ document_id: "10000000-0000-4000-8000-000000000001", title: "Abo-Bestätigung Hannah", chunk_text: "Kundennummer: TEST-123", score: 0.9, source: "fact" }]), graphSearch: vi.fn(async () => []) };
});
vi.mock("@/lib/ai/web-search", () => ({ searchPublicWeb: vi.fn(async () => ({query:"Ticket aktueller Preis",summary:"Der Beispieltarif kostet 63 Euro.",sources:[{document_id:"web-price",title:"Tarifauskunft",excerpt:"Der Beispieltarif kostet 63 Euro.",url:"https://example.org/tarif",origin:"web",score:1}]})) }));
vi.mock("@/lib/ai/reranking", () => ({ RERANK_TOP_K: 10, rerankResults: vi.fn(async (_query, results) => results) }));
import { streamAgenticAnswer } from "../chat";
import { lastCitedDocument, loadConversationMessages, rowsToHistory } from "../chat-history";
import { hybridSearch } from "../search";
import { rerankResults } from "../reranking";
import type { ToolContext } from "../tools";

const id = "10000000-0000-4000-8000-000000000001";
const quote = "Hannahs Deutschlandticket ist gültig bis 31.08.2027.";
const claim = { text: "Hannahs Ticket gilt bis zum 31. August 2027.", document_id: id, page_number: 2, quote, highlight: "31.08.2027" };
function finalAnswer(text: string) {
  return (async function* () {
    yield { type: "response.output_text.delta", delta: text };
    yield { type: "response.completed", response: { output: [] } };
  })();
}
function batch(calls: Array<{name:string;args:unknown}>) {
  return (async function* () {
    yield {type:"response.completed",response:{output:calls.map(({name,args}) => ({type:"function_call",name,arguments:JSON.stringify(args),call_id:crypto.randomUUID(),id:crypto.randomUUID(),status:"completed"}))}};
  })();
}
function round(name: string, args: unknown) {
  return (async function* () {
    yield { type: "response.completed", response: { output: [{ type: "function_call", name, arguments: JSON.stringify(args), call_id: crypto.randomUUID(), id: "fc_test", status: "completed" }] } };
  })();
}
function context(otherDocuments: Array<{ id: string; title: string }> = [], readable = true, document: { title: string; text: string; summary?: string } = { title: "Abo-Bestätigung Hannah", text: quote }, emptyDocumentLists = false): ToolContext {
  const from = vi.fn((table: string) => {
    const rows = table === "chat_feedback_events" ? [] : table === "documents" ? [{ id, title: document.title, document_type: "contract", summary: document.summary ?? "Ticket", category: "Mobilität", created_at: "2026-10-01T12:00:00Z" },
      ...otherDocuments.map(document => ({ ...document, document_type: "contract", summary: "", category: "Mobilität", created_at: "2026-10-01T12:00:00Z" }))] :
      table === "document_pages" && readable ? [{ page_number: 2, ocr_markdown: "Bedingungen. ".repeat(80) + "\n\n" + document.text }] : [];
    const chain = {
      lte: vi.fn(() => chain), or: vi.fn(() => chain),
      select: vi.fn(() => chain), eq: vi.fn(() => chain), in: vi.fn(() => chain), order: vi.fn(() => chain), range: vi.fn(() => chain), limit: vi.fn(() => chain),
      maybeSingle: vi.fn(async () => ({ data: rows[0] ?? null, error: null })),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: table === "documents" && emptyDocumentLists ? [] : rows, error: null, count: rows.length }).then(resolve),
    };
    return chain;
  });
  return { client: { from } as unknown as ToolContext["client"], familyId: "family-a", sources: [], speakerName: "Christian",
    preloadedFamilyMembers: [{ name: "Hannah", role: "Tochter" }, { name: "Emma", role: "Tochter" }], preloadedFamilyMembersPrivacyReady: true };
}
async function events(ctx: ToolContext, question = "das bahndings von Hannah wie lang geht das noch?") {
  const stream = await streamAgenticAnswer(question, [], ctx);
  const text = await new Response(stream).text();
  return text.trim().split("\n").map((line) => JSON.parse(line));
}
beforeEach(() => { vi.stubEnv("OPENAI_API_KEY", "test-key"); create.mockReset(); });

describe("real document tools through the chat orchestration", () => {
  it("returns the actual Masterzeugnis and excludes an unrelated Steuer-ID on the first search", async () => {
    const title = "Masterzeugnis Big Data & Business Analytics – Mira Beispiel";
    const passage = "FOM Hochschule. Mira Beispiel. Master of Science in Big Data & Business Analytics.";
    const statement = "Mira Beispiels Masterzeugnis für Big Data & Business Analytics von der FOM Hochschule liegt vor.";
    const degree = { document_id: id, title, chunk_text: passage, score: 0.6, source: "semantic" };
    vi.mocked(hybridSearch).mockResolvedValueOnce([
      { document_id: '10000000-0000-4000-8000-000000000002', title: 'Steuer-ID', chunk_text: 'Steuerliche Identifikationsnummer', score: 1, source: 'semantic' }, degree,
    ]);
    vi.mocked(rerankResults).mockResolvedValueOnce([{...degree, score:1}]);
    create.mockResolvedValueOnce(round('answer_from_documents', {claims:[{text:statement, document_id:id, page_number:2, quote:passage}], state:'answered'}))
      .mockResolvedValueOnce(finalAnswer(statement));
    const result = await events(context([], true, {title, text:passage}), 'Bitte suche meine Master Zeignisse vom Master an der FOM');
    expect(result).toContainEqual({type:'text', content:statement});
    const sources = result.find(event => event.type === 'sources').sources;
    expect(sources).toHaveLength(1);
    expect(sources[0]).toMatchObject({document_id:id, title, quote:passage, cited:true});
  });

  it("reports no verified match without showing rejected retrieval candidates", async () => {
    vi.mocked(rerankResults).mockResolvedValueOnce([]);
    const gap = "Ich konnte dein Masterzeugnis der FOM in den Unterlagen nicht finden.";
    create.mockResolvedValueOnce(round('answer_from_documents', {claims:[], state:'not_found', gap}))
      .mockResolvedValueOnce(finalAnswer(gap));
    const result = await events(context(), 'Suche mein Masterzeugnis der FOM');
    expect(result).toContainEqual({type:'text', content:gap});
    expect(result).toContainEqual({type:'sources', sources:[]});
    expect(result).toContainEqual({type:'response_state', state:'not_found'});
  });

  it("does not claim a Masterzeugnis was found when retrieval has no readable evidence", async () => {
    const fabricated = 'Ich habe dein Masterzeugnis „Big Data & Business Analytics“ von der FOM gefunden. Auch eine Steuer-ID ist abgelegt.';
    const ctx = context([], false);
    ctx.sources = [{ document_id: id, title: "Steuer-ID", excerpt: "", score: 1, origin: "graph" }];
    // A model draft naming an unrelated retrieval hit used to pass the citation check.
    create.mockImplementation(async () => finalAnswer(fabricated));
    const result = await events(ctx, 'Bitte suche meine Master Zeignisse vom Master an der FOM');
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).not.toContain('Ich habe dein Masterzeugnis');
    expect(answer).toContain('nicht');
    expect(result).toContainEqual({type:'sources', sources:[]});
    expect(result).toContainEqual({type:'response_state', state:'not_found'});
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it("rejects a fabricated degree claim backed only by a readable Steuer-ID when relevance checking fails", async () => {
    const taxQuote = "Steuerliche Identifikationsnummer";
    const fabricated = "Dein Masterzeugnis der FOM ist vorhanden.";
    const ctx = context([], true, {title:"Steuer-ID", text:taxQuote});
    ctx.documentEvidence = [{documentId:id, title:"Steuer-ID", page:2, text:taxQuote}];
    ctx.sources = [{document_id:id, title:"Steuer-ID", excerpt:taxQuote, score:1}];
    vi.mocked(rerankResults).mockRejectedValueOnce(new Error("relevance unavailable"));
    create.mockResolvedValueOnce(round('answer_from_documents', {claims:[{text:fabricated, document_id:id, page_number:2, quote:taxQuote}], state:'answered'}))
      .mockImplementation(async () => finalAnswer(fabricated));
    const result = await events(ctx, 'Suche mein Masterzeugnis der FOM');
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).not.toContain(fabricated);
    expect(result).toContainEqual({type:'sources', sources:[]});
    expect(result).toContainEqual({type:'response_state', state:'not_found'});
  });

  it("lists confirmed invoices without OCR or model calls", async () => {
    const ctx = context([], false, {title:"Rechnung Waschmaschine", text:""});
    const result = await events(ctx, 'Zeig mir alle Rechnungen');
    expect(create).not.toHaveBeenCalled();
    expect(result.find(event => event.type === 'text').content).toContain('Rechnung Waschmaschine');
    expect(result.find(event => event.type === 'sources').sources).toEqual([expect.objectContaining({document_id:id})]);
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('answers the calendar without demanding an unrelated document answer', async () => {
    const answer = 'In deinem Kalender sind für diese Woche keine passenden Termine eingetragen.';
    create.mockResolvedValueOnce(round('query_calendar_events', {}))
      .mockImplementation(async () => finalAnswer(answer));
    const ctx = context([], false);
    const result = await events(ctx, 'Welche Termine stehen diese Woche an?');
    expect(result).toContainEqual({type:'tool', tool:'query_calendar_events', state:'done'});
    expect(result).toContainEqual({type:'text', content:answer});
    expect(result).toContainEqual({type:'sources', sources:[]});
    expect(create).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['Zeig mir alle Rechnungen', 'Rechnungen'],
    ['Zeig mir alle Verträge', 'Verträge'],
  ])('keeps the filter in an empty inventory response: %s', async (question, type) => {
    // The head count still reports an existing document, but the filtered list is empty.
    const result = await events(context([], false, {title:'Andere Unterlage', text:''}, true), question);
    expect(result.find(event => event.type === 'text').content).toBe(`Ich habe noch keine bestätigten ${type} gefunden.`);
    expect(result).toContainEqual({type:'sources', sources:[]});
    expect(create).not.toHaveBeenCalled();
  });

  it("reads past the old excerpt cutoff and returns the verified passage after synthesis", async () => {
    create.mockResolvedValueOnce(round("answer_from_documents", { claims: [claim], state: "answered" })).mockResolvedValueOnce(finalAnswer(claim.text));
    const result = await events(context());
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1][0].tool_choice).toBe("auto");
    expect(create.mock.calls[0][0].tool_choice).toBe("required");
    expect(create.mock.calls[0][0].tools).not.toContainEqual(expect.objectContaining({name:"present_answer_card"}));
    expect(create.mock.calls[0][0].tools).not.toContainEqual(expect.objectContaining({name:"set_response_state"}));
    const input = create.mock.calls[0][0].input as Array<{ output?: string }>;
    expect(input.some((item) => item.output?.includes(quote))).toBe(true);
    expect(result).toContainEqual({ type: "text", content: claim.text });
    expect(result.find((event) => event.type === "sources").sources[0]).toMatchObject({ quote, page_number: 2, cited: true });
    expect(result.at(-1)).toEqual({ type: "done" });
  });
  it("returns a rejected claim to the model and accepts the corrected evidence without exposing the wrong year", async () => {
    create.mockResolvedValueOnce(round("answer_from_documents", { claims: [{ ...claim, text: "Hannahs Ticket gilt bis 31.08.2099." }], state: "answered" }))
      .mockResolvedValueOnce(round("answer_from_documents", { claims: [claim], state: "answered" })).mockResolvedValueOnce(finalAnswer(claim.text));
    const result = await events(context());
    expect(create).toHaveBeenCalledTimes(3);
    expect(result.filter((event) => event.type === "text")).toEqual([{ type: "text", content: claim.text }]);
  });
  it.each(['document-first','web-first'])('keeps both knowledge spaces from the same batch (%s)', async order => {
    const document = {name:"answer_from_documents",args:{claims:[claim],state:"answered"}};
    const web = {name:"search_web",args:{query:"Ticket aktueller Preis"}};
    const complete = `${claim.text}\n\nLaut Tarifauskunft kostet der Beispieltarif 63 Euro.`;
    create.mockResolvedValueOnce(batch(order === 'document-first' ? [document,web] : [web,document])).mockResolvedValueOnce(finalAnswer(complete));
    const ctx = context();
    const result = await events(ctx,"Wie lange gilt Hannahs Ticket und was kostet aktuell ein neues?");
    expect(ctx.sources).toEqual(expect.arrayContaining([expect.objectContaining({excerpt:"Kundennummer: TEST-123"})]));
    expect(create).toHaveBeenCalledTimes(2);
    expect(result.filter(event => event.type === 'text')).toEqual([{type:'text',content:complete}]);
    const sources = result.find(event => event.type === 'sources').sources;
    expect(sources).toEqual(expect.arrayContaining([expect.objectContaining({document_id:id,quote,cited:true}),expect.objectContaining({document_id:'web-price',origin:'web'})]));
    expect(JSON.stringify(create.mock.calls[1][0].input)).toContain('Beispieltarif');
    expect(result.filter(event => event.type === 'done')).toHaveLength(1);
  });
  it('allows another lookup after the document fact has already validated', async () => {
    const complete = `${claim.text}\n\nEs sind keine offenen Aufgaben vorhanden.`;
    create.mockResolvedValueOnce(round('answer_from_documents',{claims:[claim],state:'answered'}))
      .mockResolvedValueOnce(round('list_tasks',{status:'open'})).mockResolvedValueOnce(finalAnswer(complete));
    const result = await events(context(),'Wie lange gilt Hannahs Ticket und welche Aufgaben sind noch offen?');
    expect(create).toHaveBeenCalledTimes(3);
    expect(result).toContainEqual({type:'tool',tool:'list_tasks',state:'done'});
    expect(result.filter(event => event.type === 'text')).toEqual([{type:'text',content:complete}]);
    expect(JSON.stringify(create.mock.calls[2][0].input)).toContain('Keine Aufgaben gefunden');
  });
  it('keeps documents listed for another part of the question openable', async () => {
    const other = { id: '10000000-0000-4000-8000-000000000002', title: 'Handyvertrag' };
    const complete = `${claim.text}\n\nAls Verträge habt ihr außerdem den Handyvertrag.`;
    create.mockResolvedValueOnce(round('answer_from_documents',{claims:[claim],state:'answered'}))
      .mockResolvedValueOnce(round('list_documents',{document_type:'contract'}))
      .mockResolvedValueOnce(finalAnswer(complete));
    const result = await events(context([other]),'Wie lange gilt Hannahs Ticket und welche Verträge habt ihr sonst?');
    const sources = result.find(event => event.type === 'sources').sources;
    expect(sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ document_id: id, quote, cited: true }),
      expect.objectContaining({ document_id: other.id, title: other.title }),
    ]));
    // The quoted document keeps its passage instead of gaining a second,
    // quoteless entry from the listing that also found it.
    expect(sources.filter((source: { document_id: string }) => source.document_id === id)).toHaveLength(1);
  });

  it('does not attach an unrelated broad listing to a specific verified document answer', async () => {
    const other = { id: '10000000-0000-4000-8000-000000000002', title: 'Steuer-ID' };
    create.mockResolvedValueOnce(round('list_documents', {}))
      .mockResolvedValueOnce(round('answer_from_documents', {claims:[claim], state:'answered'}))
      .mockResolvedValueOnce(finalAnswer(claim.text));
    const result = await events(context([other]), 'Wie lange gilt Hannahs Ticket?');
    const sources = result.find(event => event.type === 'sources').sources;
    expect(sources.map((source: {document_id: string}) => source.document_id)).toEqual([id]);
  });

  it('does not let final synthesis overwrite the verified document date', async () => {
    const wrong = 'Hannahs Ticket gilt bis zum 31. August 2099.';
    create.mockResolvedValueOnce(round('answer_from_documents',{claims:[claim],state:'answered'}))
      .mockResolvedValueOnce(finalAnswer(wrong)).mockResolvedValueOnce({output_text:wrong});
    const result = await events(context());
    const answer = result.filter(event => event.type === 'text').map(event => event.content).join('');
    expect(answer).toContain(claim.text);
    expect(answer).not.toContain('2099');
    // A single-part question is fully answered by the verified claim alone.
    expect(answer).not.toContain('weiteren Teil');
    expect(result).toContainEqual({type:'response_state',state:'answered'});
  });

  it('does not let final synthesis add a sum the model computed itself', async () => {
    const computed = `${claim.text}\n\nBeide Tickets zusammen kosten 62,34 € im Monat.`;
    create.mockResolvedValueOnce(round('answer_from_documents',{claims:[claim],state:'answered'}))
      .mockResolvedValueOnce(finalAnswer(computed)).mockResolvedValueOnce({output_text:computed});
    const result = await events(context());
    const answer = result.filter(event => event.type === 'text').map(event => event.content).join('');
    expect(answer).toContain(claim.text);
    expect(answer).not.toContain('62,34');
    expect(result).toContainEqual({type:'response_state',state:'answered'});
  });

  it('shows the gap the model named instead of the generic partial tail', async () => {
    const gap = 'Eine Gesamtsumme für beide Anmeldungen steht nicht in der Unterlage.';
    const computed = `${claim.text}\n\nBeide Tickets zusammen kosten 62,34 € im Monat.`;
    create.mockResolvedValueOnce(round('answer_from_documents',{claims:[claim],state:'partial',gap}))
      .mockResolvedValueOnce(finalAnswer(computed)).mockResolvedValueOnce({output_text:computed});
    const result = await events(context(),'Wie lange gilt Hannahs Ticket und was kostet die Verlängerung zusammen?');
    const answer = result.filter(event => event.type === 'text').map(event => event.content).join('');
    expect(answer).toContain(claim.text);
    expect(answer).toContain(gap);
    expect(answer).not.toContain('Den weiteren Teil deiner Frage konnte ich noch nicht verlässlich beantworten');
    expect(result).toContainEqual({type:'response_state',state:'partial'});
  });

  it('accepts a final answer that joins the verified fact to its closing beat with a dash', async () => {
    const voiced = 'Hannahs Ticket gilt bis zum **31. August 2027** — das steht so auf der Abo-Bestätigung. Bis dahin hast du also noch Zeit.';
    create.mockResolvedValueOnce(round('answer_from_documents',{claims:[claim],state:'answered'})).mockResolvedValueOnce(finalAnswer(voiced));
    const result = await events(context());
    expect(create).toHaveBeenCalledTimes(2);
    expect(result.filter(event => event.type === 'text')).toEqual([{type:'text',content:voiced}]);
    expect(result).toContainEqual({type:'response_state',state:'answered'});
  });

  it('keeps a claim verified in the last forced round as a full answer', async () => {
    const wrongQuote = { ...claim, quote: 'Hannahs Ticket ist unbegrenzt gültig.' };
    create.mockResolvedValueOnce(round('answer_from_documents',{claims:[wrongQuote],state:'answered'}))
      .mockResolvedValueOnce(round('answer_from_documents',{claims:[wrongQuote],state:'answered'}))
      .mockResolvedValueOnce(round('answer_from_documents',{claims:[wrongQuote],state:'answered'}))
      .mockResolvedValueOnce(round('answer_from_documents',{claims:[claim],state:'answered'}));
    const result = await events(context());
    expect(create).toHaveBeenCalledTimes(4);
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).toBe(claim.text);
    expect(result).toContainEqual({type:'response_state',state:'answered'});
    expect(result.find(event => event.type === 'sources').sources[0]).toMatchObject({ cited: true, highlight: '31.08.2027' });
  });

  it('marks the fallback partial when the question asks for more than the document claim', async () => {
    const wrong = 'Hannahs Ticket gilt bis zum 31. August 2099.';
    create.mockResolvedValueOnce(round('answer_from_documents',{claims:[claim],state:'answered'}))
      .mockResolvedValueOnce(finalAnswer(wrong)).mockResolvedValueOnce({output_text:wrong});
    const result = await events(context(),'Wie lange gilt Hannahs Ticket und warum gibt es das überhaupt?');
    const answer = result.filter(event => event.type === 'text').map(event => event.content).join('');
    expect(answer).toContain(claim.text);
    expect(answer).toContain('Den Rest deiner Frage');
    expect(result).toContainEqual({type:'response_state',state:'partial'});
  });

  it('keeps a partial state the model set after verifying the claim', async () => {
    const wrong = 'Hannahs Ticket gilt bis zum 31. August 2099.';
    create.mockResolvedValueOnce(batch([{name:'answer_from_documents',args:{claims:[claim],state:'answered'}},{name:'set_response_state',args:{state:'partial'}}]))
      .mockResolvedValueOnce(finalAnswer(wrong)).mockResolvedValueOnce({output_text:wrong});
    const result = await events(context());
    const answer = result.filter(event => event.type === 'text').map(event => event.content).join('');
    expect(answer).toContain(claim.text);
    expect(result).toContainEqual({type:'response_state',state:'partial'});
  });

  it('keeps the document fact but rejects an uncited public addition', async () => {
    const uncited = `${claim.text}\n\nEin neues Ticket kostet 63 Euro.`;
    create.mockResolvedValueOnce(batch([{name:'answer_from_documents',args:{claims:[claim],state:'answered'}},{name:'search_web',args:{query:'Ticket aktueller Preis'}}]))
      .mockResolvedValueOnce(finalAnswer(uncited)).mockResolvedValueOnce({output_text:uncited});
    const result = await events(context(),'Wie lange gilt Hannahs Ticket und was kostet aktuell ein neues?');
    const answer = result.filter(event => event.type === 'text').map(event => event.content).join('');
    expect(answer).toContain(claim.text);
    expect(answer).not.toContain('63 Euro');
    expect(result).toContainEqual({type:'response_state',state:'partial'});
    expect(result.find(event => event.type === 'sources').sources).toEqual(expect.arrayContaining([expect.objectContaining({document_id:'web-price'})]));
  });

  it('ends an action turn with the card ask instead of a document fallback', async () => {
    const cardAsk = "Bitte bestätige: Soll ich die Aufgabe 'Fahrradkette ölen' anlegen?";
    create.mockResolvedValueOnce(round('add_task',{title:'Fahrradkette ölen',confirmed:false}))
      .mockImplementation(async () => finalAnswer('Ich sehe in euren Unterlagen nach.'));
    const result = await events(context(),'Richte eine Erinnerung ein: Fahrradkette ölen.');
    // A pure action ask does not prefetch the documents — any search on
    // the way to the card is the model's own lookup, so no round is forced
    // into tool calls and once the write card is pending, forcing another
    // tool call would only make the model circle a verification its answer
    // does not need.
    expect(create.mock.calls[0][0].tool_choice).toBe('auto');
    expect(create.mock.calls[1][0].tool_choice).toBe('auto');
    expect(result.find(event => event.type === 'confirmation_request')).toMatchObject({
      tool_name:'add_task',
      needs_confirmation:true,
      task_title:'Fahrradkette ölen',
      message:cardAsk,
    });
    expect(result.find(event => event.type === 'confirmation_request').action_args).toMatchObject({ title:'Fahrradkette ölen', confirmed:false });
    expect(result).toContainEqual({type:'text',content:cardAsk});
    expect(result.filter(event => event.type === 'text').map(event => event.content).join('')).not.toContain('eindeutig zuordnen');
    expect(result).toContainEqual({type:'sources',sources:[]});
    expect(result).toContainEqual({type:'response_state',state:'answered'});
    expect(result.some(event => event.type === 'error')).toBe(false);
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('closes a degenerated action ask with a warm retry note instead of an error code', async () => {
    create.mockResolvedValueOnce((async function* () {
      yield { type:'response.incomplete', response:{ incomplete_details:{ reason:'max_messages' }, usage:{}, output:[] } };
    })());
    const result = await events(context(),'Verschieb Hannahs Elternabend auf nächsten Montag.');
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).toContain('gleich noch einmal');
    expect(result.some(event => event.type === 'error')).toBe(false);
    expect(result).toContainEqual({type:'response_state',state:'partial'});
    expect(result).toContainEqual({type:'sources',sources:[]});
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('keeps a pending write card usable when the next model round degenerates', async () => {
    create.mockResolvedValueOnce(round('add_task',{title:'Fahrradkette ölen',confirmed:false}))
      .mockResolvedValueOnce((async function* () {
        yield { type:'response.incomplete', response:{ incomplete_details:{ reason:'max_messages' }, usage:{}, output:[] } };
      })());
    const result = await events(context(),'Richte eine Erinnerung ein: Fahrradkette ölen.');
    expect(result).toContainEqual({type:'text',content:"Bitte bestätige: Soll ich die Aufgabe 'Fahrradkette ölen' anlegen?"});
    expect(result).toContainEqual({type:'response_state',state:'answered'});
    expect(result.some(event => event.type === 'error')).toBe(false);
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('keeps a verified document answer next to the pending card when the round degenerates', async () => {
    const cardAsk = "Bitte bestätige: Soll ich die Aufgabe 'Fahrradkette ölen' anlegen?";
    create.mockResolvedValueOnce(round('answer_from_documents',{claims:[claim],state:'answered'}))
      .mockResolvedValueOnce(round('add_task',{title:'Fahrradkette ölen',confirmed:false}))
      .mockResolvedValueOnce((async function* () {
        yield { type:'response.incomplete', response:{ incomplete_details:{ reason:'max_messages' }, usage:{}, output:[] } };
      })());
    const result = await events(context(),'Wie lange gilt Hannahs Ticket und richt eine Erinnerung ein: Fahrradkette ölen.');
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).toContain(claim.text);
    expect(answer).toContain(cardAsk);
    expect(result).toContainEqual({type:'response_state',state:'answered'});
    expect(result.find(event => event.type === 'sources').sources).toEqual(expect.arrayContaining([expect.objectContaining({document_id:id,quote,cited:true})]));
    expect(result.some(event => event.type === 'error')).toBe(false);
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('keeps the honest document fallback next to a card when the lookup never finished', async () => {
    create.mockResolvedValueOnce(round('read_document',{document_id:id,question:'Fahrradkette'}))
      .mockResolvedValueOnce(round('add_task',{title:'Fahrradkette ölen',confirmed:false}))
      .mockResolvedValueOnce((async function* () {
        yield { type:'response.incomplete', response:{ incomplete_details:{ reason:'max_messages' }, usage:{}, output:[] } };
      })());
    const result = await events(context(),'Was steht auf dem Abholschein? Und richte eine Erinnerung ein: Fahrradkette ölen.');
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).toContain('nicht klar genug');
    expect(answer).toContain("Fahrradkette ölen");
    expect(result).toContainEqual({type:'response_state',state:'partial'});
    expect(result.find(event => event.type === 'sources').sources.length).toBeGreaterThan(0);
    expect(result.some(event => event.type === 'error')).toBe(false);
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('closes a pure action ask with the card ask only — no document fallback noise', async () => {
    // The search only resolved the document_id for the tag action; nothing
    // was asked, so an unfinished-lookup fallback must not appear.
    create.mockResolvedValueOnce(round('search_documents',{query:'Klassenfahrt Emma'}))
      .mockResolvedValueOnce(round('add_document_tags',{document_id:id,tags:['Schule'],confirmed:false}))
      .mockResolvedValueOnce((async function* () {
        yield { type:'response.incomplete', response:{ incomplete_details:{ reason:'max_messages' }, usage:{}, output:[] } };
      })());
    const result = await events(context(),'Verschlagworte das Dokument zur Klassenfahrt von Emma mit dem Tag Schule.');
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).not.toContain('Unterlagen dazu gefunden');
    expect(answer).toContain('Schule');
    expect(result.some(event => event.type === 'confirmation_request')).toBe(true);
    expect(result).toContainEqual({type:'response_state',state:'answered'});
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('closes a hung model round with the honest document fallback instead of dying', async () => {
    create.mockRejectedValueOnce(new DOMException('The operation timed out', 'TimeoutError'));
    const result = await events(context());
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).toContain('nicht klar genug');
    expect(result).toContainEqual({type:'response_state',state:'partial'});
    expect(result.some(event => event.type === 'error')).toBe(false);
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('treats the SDK client timeout ("Request timed out.") as a hung round, not a hard failure', async () => {
    create.mockRejectedValueOnce(new Error('Request timed out.'));
    const result = await events(context());
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).toContain('nicht klar genug');
    expect(result.some(event => event.type === 'error')).toBe(false);
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('keeps the card ask when a model round hangs with a pending card', async () => {
    create.mockResolvedValueOnce(round('add_task',{title:'Fahrradkette ölen',confirmed:false}))
      .mockRejectedValueOnce(new DOMException('The operation timed out', 'TimeoutError'));
    const result = await events(context(),'Richte eine Erinnerung ein: Fahrradkette ölen.');
    const answer = result.filter(event => event.type === 'text' || event.type === 'replace').map(event => event.content).join('');
    expect(answer).toContain('Fahrradkette ölen');
    expect(result.some(event => event.type === 'confirmation_request')).toBe(true);
    expect(result.some(event => event.type === 'error')).toBe(false);
    expect(result.at(-1)).toEqual({type:'done'});
  });

  it('answers a bare hung round with an honest timeout note', async () => {
    create.mockRejectedValueOnce(new DOMException('The operation timed out', 'TimeoutError'));
    const result = await events(context(),'Hallo!');
    expect(result).toContainEqual(expect.objectContaining({type:'error',code:'CHAT_TIMEOUT'}));
    expect(result.filter(event => event.type === 'done')).toHaveLength(0);
  });

});

describe("verified document answer that already carries the final wording", () => {
  const natural = "Hannahs Deutschlandticket gilt noch bis zum 31. August 2027, so steht es in der Abo-Bestätigung. Bis dahin ist sie gut unterwegs.";

  it("ends the turn with the model's own wording, without a synthesis round", async () => {
    create.mockResolvedValueOnce(round("answer_from_documents", { claims: [claim], state: "answered", answer: natural }));
    const result = await events(context());
    expect(create).toHaveBeenCalledTimes(1);
    expect(result).toContainEqual({ type: "text", content: natural });
    const sources = result.find(event => event.type === "sources").sources;
    expect(sources[0]).toMatchObject({ document_id: id, quote, cited: true });
    expect(result).toContainEqual({ type: "response_state", state: "answered" });
    expect(result.at(-1)).toEqual({ type: "done" });
  });

  it.each([
    ["names an institution no page mentions", "Hannahs Deutschlandticket bei der AOK gilt noch bis zum 31. August 2027."],
    ["drops the verified date", "Hannahs Deutschlandticket gilt noch eine ganze Weile, so steht es in der Abo-Bestätigung."],
    ["adds a number nobody read", "Hannahs Deutschlandticket gilt bis zum 31. August 2027 und kostet 58 Euro."],
    ["leaves the answer empty", ""],
  ])("falls back to the regular final round when the wording %s", async (_name, wording) => {
    create.mockResolvedValueOnce(round("answer_from_documents", { claims: [claim], state: "answered", answer: wording }))
      .mockResolvedValueOnce(finalAnswer(`${claim.text} Bis dahin ist alles geregelt.`));
    const result = await events(context());
    expect(create).toHaveBeenCalledTimes(2);
    expect(result).toContainEqual({ type: "text", content: `${claim.text} Bis dahin ist alles geregelt.` });
  });

  it("keeps the synthesis round when the question asks a second thing", async () => {
    create.mockResolvedValueOnce(round("answer_from_documents", { claims: [claim], state: "answered", answer: natural }))
      .mockResolvedValueOnce(finalAnswer(`${claim.text} Den Preis habe ich nicht gefunden.`));
    await events(context(), "Wie lang geht Hannahs Bahnding noch und was kostet es?");
    expect(create).toHaveBeenCalledTimes(2);
  });
});

describe("forced document rounds that would stall", () => {
  it("offers no final-wording field when the question lists several papers", async () => {
    create.mockResolvedValueOnce(round("answer_from_documents", { claims: [claim], state: "answered" }))
      .mockResolvedValueOnce(finalAnswer(`${claim.text} Damit ist das Ticket geklärt.`));
    await events(context(), "Welche Unterlagen zu Hannahs Bahnding sind noch gültig?");
    const offered = create.mock.calls[0][0].tools.find((tool: { name: string }) => tool.name === "answer_from_documents");
    expect(offered.parameters.properties).not.toHaveProperty("answer");
    expect(offered.parameters.properties).toHaveProperty("claims");
  });

  it("keeps the final-wording field for a question about one paper", async () => {
    create.mockResolvedValueOnce(round("answer_from_documents", { claims: [claim], state: "answered" }))
      .mockResolvedValueOnce(finalAnswer(`${claim.text} Damit ist das Ticket geklärt.`));
    await events(context());
    const offered = create.mock.calls[0][0].tools.find((tool: { name: string }) => tool.name === "answer_from_documents");
    expect(offered.parameters.properties).toHaveProperty("answer");
  });

  it("cuts a round that circles in reasoning instead of waiting for its timeout", async () => {
    let drained = 0;
    const stuck = (async function* () {
      for (let i = 0; i < 40; i++) {
        drained++;
        yield { type: "response.output_item.added", item: { type: "reasoning", id: `rs_${i}` } };
      }
      yield { type: "response.completed", response: { output: [] } };
    })();
    create.mockResolvedValueOnce(stuck)
      .mockResolvedValueOnce(round("answer_from_documents", { claims: [claim], state: "answered" }))
      .mockResolvedValueOnce(finalAnswer(`${claim.text} Damit ist das Ticket geklärt.`));
    const ctx = context();
    const result = await events(ctx);
    expect(drained).toBeLessThan(12);
    expect(ctx.timings?.some((timing) => timing.phase === "stuck_round_cut")).toBe(true);
    expect(result).toContainEqual({ type: "text", content: `${claim.text} Damit ist das Ticket geklärt.` });
  });
});

describe("topic document lists", () => {
  const second = "10000000-0000-4000-8000-000000000002";
  const third = "10000000-0000-4000-8000-000000000003";
  const hit = (document_id: string, title: string, score: number) =>
    ({ document_id, title, chunk_text: title, score, source: "semantic" });

  it("names the relevance-checked papers without a model round", async () => {
    vi.mocked(rerankResults).mockResolvedValueOnce([
      hit(id, "Einladung zur Eingewöhnung", 0.9),
      hit(second, "Kita-Gutschein Hanna", 0.8),
      hit(third, "GBS-Betreuung Schuljahr", 0.5),
    ]);
    const result = await events(context(), "Welche Dokumente habe ich vom Kindergarten?");
    expect(create).not.toHaveBeenCalled();
    expect(result).toContainEqual({
      type: "text",
      content: "Dazu habe ich 2 Dokumente gefunden: „Einladung zur Eingewöhnung“ und „Kita-Gutschein Hanna“. Du kannst sie unten öffnen.",
    });
    const sources = result.find(event => event.type === "sources").sources;
    expect(sources.map((source: { document_id: string }) => source.document_id)).toEqual([id, second]);
    expect(result.at(-1)).toEqual({ type: "done" });
  });

  it("names a title shared by two papers once, with its count", async () => {
    vi.mocked(rerankResults).mockResolvedValueOnce([
      hit(id, "Zugangscode Schulfotos", 0.9),
      hit(second, "Zugangscode Schulfotos", 0.9),
      hit(third, "Schulmanager", 0.8),
    ]);
    const result = await events(context(), "Zeig mir alle Dokumente zur Schule");
    expect(result).toContainEqual({
      type: "text",
      content: "Dazu habe ich 3 Dokumente gefunden: „Zugangscode Schulfotos“ (2×) und „Schulmanager“. Du kannst sie unten öffnen.",
    });
  });

  it("keeps a list question with a second part in the agent flow", async () => {
    create.mockResolvedValueOnce(finalAnswer("Die Unterlagen laufen unterschiedlich lange."));
    const result = await events(context(), "Welche Unterlagen haben wir zur Krankenversicherung und wann laufen sie ab?");
    expect(create).toHaveBeenCalled();
    expect(result.some(event => event.type === "text" && /^(?:Dazu habe ich|Hier sind die)/u.test(event.content))).toBe(false);
  });

  it("calls a full page of hits a selection, not the complete count", async () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      hit(`10000000-0000-4000-8000-0000000000${String(10 + i)}`, `Schulbrief ${i + 1}`, 0.9));
    vi.mocked(hybridSearch).mockResolvedValueOnce(many);
    vi.mocked(rerankResults).mockResolvedValueOnce(many);
    const result = await events(context(), "Zeig mir alle Dokumente zur Schule");
    const text = result.find(event => event.type === "text").content as string;
    expect(text).toMatch(/^Hier sind die 10 passendsten Dokumente dazu: /u);
    expect(text).toContain("Es kann noch weitere geben");
  });

  it.each([
    ["nothing fits clearly", () => vi.mocked(rerankResults).mockResolvedValueOnce([hit(id, "GBS-Betreuung", 0.4)])],
    ["the relevance check fails", () => vi.mocked(rerankResults).mockRejectedValueOnce(new Error("timeout"))],
  ])("hands the question to the agent when %s", async (_name, arrange) => {
    arrange();
    create.mockResolvedValueOnce(finalAnswer("Dazu habe ich keine passende Unterlage gefunden."));
    const result = await events(context(), "Was haben wir alles zum Auto?");
    expect(create).toHaveBeenCalled();
    expect(result.find(event => event.type === "text")).toBeDefined();
  });
});

it("streams search progress before the topic list has been ranked", async () => {
  let finish!: () => void;
  vi.mocked(rerankResults).mockImplementationOnce(async (_, hits) => {
    await new Promise<void>(resolve => { finish = resolve; });
    return hits;
  });
  const result = streamAgenticAnswer("Welche Dokumente haben wir zur Schule?", [], context());
  await vi.waitFor(() => expect(finish).toBeDefined());
  try {
    const reader = (await result).getReader();
    const first = await reader.read();
    expect(JSON.parse(new TextDecoder().decode(first.value))).toMatchObject({
      type: "tool", tool: "search_documents", state: "start",
    });
  } finally {
    finish();
  }
}, 1500);

it("rejects a sibling's valid quote after the user switches to Emma", async () => {
  create.mockResolvedValueOnce(round("answer_from_documents", {
    claims: [claim], state: "answered", answer: claim.text,
  })).mockResolvedValueOnce(finalAnswer("Für Emma fehlt der Beleg."));
  const ctx = context();
  const stream = await streamAgenticAnswer("Und ab wann gilt es?", [
    { role: "user", content: "Wann läuft Hannahs Ticket ab?" },
    { role: "assistant", content: claim.text },
    { role: "user", content: "Und von Emma?" },
  ], ctx);
  const output = await new Response(stream).text();
  expect(ctx.documentSubject).toContain("Emma");
  expect(output).not.toContain(claim.text);
  expect(ctx.documentAnswer).toBeUndefined();
  expect(output).toContain('"document_count":1');
});

it("keeps an invented appointment out of the follow-up wording", async () => {
  const quote = "Abholung um 18:30 Uhr.";
  const text = "Die Abholung war für 18:30 Uhr vereinbart.";
  create.mockResolvedValueOnce(round("answer_from_documents", { state: "answered", claims: [
    { text, document_id: id, page_number: 2, quote },
  ] })).mockResolvedValueOnce(finalAnswer(text + " Dann seid ihr für heute Abend verabredet."));
  const result = await events(context([], true, { title: "Abholung Tisch", text: quote }), "Wann sollten wir den Tisch abholen?");
  expect(result).toContainEqual({ type: "text", content: text });
  expect(JSON.stringify(result)).not.toContain("heute Abend");
});

it("uses an already loaded document count and skips a redundant synthesis for unsafe wording", async () => {
  const ctx = context([], true, { title: "Abholung", text: "Abholung um 18:30 Uhr." });
  ctx.preloadedDocumentCount = 1;
  const text = "Die Abholung war für 18:30 Uhr vereinbart.";
  create.mockResolvedValueOnce(round("answer_from_documents", {
    state: "answered", answer: text + " Ihr seid heute Abend verabredet.",
    claims: [{ text, document_id: id, page_number: 2, quote: "Abholung um 18:30 Uhr." }],
  }));
  const result = await events(ctx, "Wann sollten wir den Tisch abholen?");
  expect(result).toContainEqual({ type: "text", content: text });
  expect(create).toHaveBeenCalledTimes(1);
  // One evidence read and one metadata read. No third request to count documents.
  expect(vi.mocked(ctx.client.from).mock.calls.filter(([table]: [string]) => table === "documents")).toHaveLength(2);
});

it("asks about the alternative diploma without echoing a false personal attribution", async () => {
  const quote = "Emma hat ihren Master an der Beispielhochschule gemacht.";
  const draft = "Du hast deinen Master an der Beispielhochschule gemacht.";
  const ctx = context([], true, { title: "Masterzeugnis Emma", text: quote });
  create.mockResolvedValueOnce(round("answer_from_documents", {
    state: "answered", answer: draft,
    claims: [{ text: quote, document_id: id, page_number: 2, quote }],
  }));
  const result = await events(ctx, "Wo habe ich meinen Master gemacht?");
  expect(result).toContainEqual({ type: "response_state", state: "partial" });
  expect(result.find(event => event.type === "text").content).toMatch(/Emma.*\?/s);
  expect(JSON.stringify(result)).not.toContain(draft);
  expect(create).toHaveBeenCalledTimes(1);
});

it("retains a scan discrepancy despite a definitive model answer", async () => {
  const quote = "Rückgabe 22. Sep. 2020";
  const ctx = context([], true, { title: "Rückgabe", text: quote, summary: "Rückgabe am 22.09.2026" });
  const draft = "Die Rückgabe war am 22. Sep. 2020.";
  create.mockResolvedValueOnce(round("answer_from_documents", {
    state: "answered", answer: draft,
    claims: [{ text: draft, document_id: id, page_number: 2, quote }],
  }));
  const result = await events(ctx, "Wann sollten wir die Schulbücher zurückgeben?");
  expect(result).toContainEqual({ type: "response_state", state: "conflict" });
  expect(result.find(event => event.type === "text").content).toMatch(/2020.*2026.*Original/s);
  expect(JSON.stringify(result)).not.toContain(draft);
  expect(create).toHaveBeenCalledTimes(1);
});

describe("follow-ups to the last cited document", () => {
  const question = "Stimmen das Jahr auf dem Stempel und das in der Zusammenfassung überein?";
  const scan = { title: "Rückgabe", text: "Rückgabe 12. Okt. 2025", summary: "Rückgabe 12.10.2026" };
  beforeEach(() => vi.mocked(hybridSearch).mockClear());

  it("compares the freshly read dates without retrieval or model rounds", async () => {
    const ctx = context([], true, scan);
    ctx.previousCitation = { documentId: id, messageId: "last" };
    const result = await events(ctx, question);
    expect(result.find(event => event.type === "text").content).toMatch(/2025.*2026.*Original/s);
    expect(result).toContainEqual({ type: "response_state", state: "conflict" });
    expect(result.find(event => event.type === "sources").sources).toMatchObject([
      { cited: true, document_id: id, page_number: 2, quote: "12. Okt. 2025" },
    ]);
    expect(hybridSearch).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it.each(["10115 Berlin", "Belegnummer 894315", "PLZ 12025", "Referenz 8934"])(
    "keeps the warning despite an unrelated number in %s", async prefix => {
      const ctx = context([], true, { ...scan, text: prefix + "\n" + scan.text });
      ctx.previousCitation = { documentId: id, messageId: "last" };
      const result = await events(ctx, question);
      expect(result).toContainEqual({ type: "response_state", state: "conflict" });
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("confirms agreement only when a matching summary is present", async () => {
    const ctx = context([], true, { ...scan, text: "Stempel: 12. Okt. 2025", summary: "Rückgabe am 12.10.2025" });
    ctx.previousCitation = { documentId: id, messageId: "last" };
    const result = await events(ctx, question);
    expect(result.find(event => event.type === "text").content).toMatch(/^Ja,.*12.10.2025/);
    expect(result).toContainEqual({ type: "response_state", state: "answered" });
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ["Stempel 2025. Ausgestellt am 12.10.2026.", "Stempel 2024. Ausgestellt am 12.10.2026."],
    ["Ausgestellt am 12.10.2025. Stempel: 2026", "Ausgestellt am 12.10.2025."],
    ["Ausgestellt am 12.10.2025.", "Ausgestellt am 12.10.2025. Stempel: 2027"],
  ])("does not treat an issue date as the only year in %s", async (text, summary) => {
    const ctx = context([], true, { ...scan, text, summary });
    ctx.previousCitation = { documentId: id, messageId: "last" };
    create.mockImplementation(async () => finalAnswer("Kein Nachweis."));
    const result = await events(ctx, question);
    expect(create).toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("Ja, im erkannten Text");
  });

  it.each(["Ausgestellt am 12.10.2025. Stempel unleserlich.", "Ausgestellt am 12.10.2025.", "Stempel: 12.10.2025 (Jahr unleserlich)"])(
    "does not confirm stamp dates from unrelated fields in %s", async text => {
      const ctx = context([], true, { ...scan, text, summary: "Ausgestellt am 12.10.2025." });
      ctx.previousCitation = { documentId: id, messageId: "last" };
      const draft = "Ja, das Datum auf dem Stempel und in der Zusammenfassung stimmt überein.";
      create.mockResolvedValueOnce(round("answer_from_documents", { state: "answered", answer: draft,
        claims: [{ text: draft, document_id: id, page_number: 2, quote: text }] }))
        .mockImplementation(async () => finalAnswer(draft));
      const result = await events(ctx, question);
      expect(result).toContainEqual({ type: "response_state", state: "partial" });
      expect(JSON.stringify(result)).not.toContain(draft);
      expect(create).toHaveBeenCalled();
    },
  );

  it("does not confirm agreement when the summary is missing", async () => {
    const ctx = context([], true, { ...scan, summary: "" });
    ctx.previousCitation = { documentId: id, messageId: "last" };
    create.mockImplementation(async () => finalAnswer("Kein Nachweis."));
    const result = await events(ctx, question);
    expect(create).toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("Ja, im erkannten Text");
  });

  it.each(["negative", "unavailable", "message-only"])("does a fresh search when feedback is %s", async status => {
    const ctx = context([], true, scan);
    const from = ctx.client.from.bind(ctx.client);
    const history = [
      { id: "last", family_id: ctx.familyId, role: "assistant", content: "Rückgabe",
        feedback: status === "message-only" ? "negative" : null, response_state: "conflict",
        sources: [{ document_id: id, title: scan.title, cited: true, quote: scan.text, excerpt: scan.text }] },
      { id: "first", family_id: ctx.familyId, role: "user", content: "Wann müssen wir die Schulbücher zurückgeben?" },
    ];
    const feedback = status === "message-only" ? { data: [] } : status === "negative" ? { data: [{ rating: "negative" }] } : { data: null, error: new Error() };
    const eq = vi.fn().mockReturnThis();
    Object.assign(ctx.client, { from: (table: string) => {
      if (table !== "chat_messages" && table !== "chat_feedback_events") return from(table as "documents");
      return { select: vi.fn().mockReturnThis(), eq, order: vi.fn().mockReturnThis(),
        limit: async () => table === "chat_messages" ? { data: history } : feedback };
    } });
    const rows = await loadConversationMessages(ctx.client, "conversation");
    ctx.previousCitation = lastCitedDocument(rows.at(-1), ctx.familyId);
    create.mockImplementation(async () => finalAnswer("Kein Nachweis."));
    const stream = await streamAgenticAnswer(question, rowsToHistory(rows), ctx);
    await new Response(stream).text();
    if (status === "message-only") {
      expect(ctx.previousCitation).toBeUndefined();
    } else {
      expect(eq).toHaveBeenCalledWith("message_id", "last");
      expect(eq).toHaveBeenCalledWith("family_id", ctx.familyId);
      expect(eq).toHaveBeenCalledWith("rating", "negative");
    }
    expect(hybridSearch).toHaveBeenCalled();
    expect(create).toHaveBeenCalled();
  });

  it("uses the current original for a short payment question", async () => {
    const text = "Die Zahlung erfolgt bar.";
    const ctx = context([], true, { title: "Abholung", text });
    ctx.previousCitation = { documentId: id, messageId: "last" };
    create.mockResolvedValueOnce(round("answer_from_documents", { state: "answered", answer: text,
      claims: [{ text, document_id: id, page_number: 2, quote: text }] }));
    const result = await events(ctx, "Und wie sollten wir bezahlen?");
    expect(result).toContainEqual({ type: "text", content: text });
    expect(hybridSearch).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("keeps a person switch on the normal search path", async () => {
    const ctx = context([], true, scan);
    ctx.previousCitation = { documentId: id, messageId: "last" };
    create.mockImplementation(async () => finalAnswer("Kein Nachweis."));
    await events(ctx, "Welches Datum steht auf Emmas Zeugnis?");
    expect(hybridSearch).toHaveBeenCalled();
  });

  it("falls back to normal verification if the cited page is unreadable", async () => {
    const ctx = context([], false, scan);
    ctx.previousCitation = { documentId: id, messageId: "last" };
    create.mockImplementation(async () => finalAnswer("Kein Nachweis."));
    const result = await events(ctx, question);
    expect(create).toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("2025");
  });
});

it("answers a direct day query without a model round or a document search", async () => {
  const ctx = context();
  ctx.responseMode = "voice";
  const result = await events(ctx, "Was steht morgen an?");
  expect(create).not.toHaveBeenCalled();
  expect(result).toContainEqual({ type: "text", content: "Morgen stehen keine Termine oder offenen Aufgaben mit Frist im Plan." });
  expect(result.at(-1)).toEqual({type:"done"});
});
