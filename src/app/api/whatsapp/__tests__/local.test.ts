// @vitest-environment node
import { familyVoice } from "@/lib/ai/evals/family-voice";
import { familyRun, familySamples, readBaseline, recordRun } from "@/lib/ai/evals/family-baseline";
import { sample, type Sample } from "@/lib/ai/evals/benchmark";
import { flowTracker } from "@/lib/ai/evals/ordilo-flows";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { whatsappSilence as silence } from "@/lib/whatsapp/__tests__/voice-fixture";
import { berlinDay, nextBerlinMidnight } from "@/lib/berlin-date";
import { POST } from "../webhook/route";
import { digest, whatsappConfig } from "@/lib/whatsapp/config";
import { runPendingJobs } from "@/lib/jobs";
import { runOcr } from "@/lib/ai/ocr";
import { runExtraction } from "@/lib/ai/extraction";
import { drainWhatsApp, processWhatsAppUploads, releaseWhatsAppFiles } from "@/lib/whatsapp/worker";
import { createClient as adminClient } from "@/lib/supabase/admin";
import { appendFileSync } from "node:fs";
import { familyReport } from "@/lib/ai/evals/family-report";
import { byName, byRole, familyPlans, previous, summary as planSummary, type RecordedPlan } from "@/lib/ai/evals/family-plans";
import { memoryCommand } from "@/lib/agent/memory";
import { family100 } from "@/lib/ai/evals/family-100";
import { familyCases, familyNotes, familyProfiles } from "@/lib/ai/evals/whatsapp-family-v1";

import { measureFamilyCall } from "@/lib/ai/evals/family-model-fetch";
import { CHAT_MODEL, GENERAL_MODEL } from "@/lib/ai/models";

const realFamily = process.env.ORDILO_FAMILY_MODEL === "1";
const modelFetch = globalThis.fetch;
let realRecall = false;
let uploadScenario: "photo" | "interrupted" | "day" | "status" | "calendarStatus" | "calendarPreview" | undefined;
const liveUpload = process.env.ORDILO_UPLOAD_MODEL === "1";
let measuring = false;
let decisions: string[] = [];
let benchmarking = false;
let recorded: RecordedPlan | undefined;
let explicitSubject = false;
let notePlan: { mode: "manageNotes"; audience: "household"; permission: "explicit"; action: "add" | "replace"; text: string; keywords: string[] } | undefined;
// The synthetic family runs 100 questions plus follow-ups in a single day.
// Keep the real quota for every other test and all production messages.
vi.mock("@/lib/ai/rate-limit",async original => {
  const limits = await original<typeof import("@/lib/ai/rate-limit")>();
  return { ...limits, get DAILY_MESSAGE_LIMIT() { return benchmarking ? 180 : limits.DAILY_MESSAGE_LIMIT; } };
});

async function withPlan<T>(plan: RecordedPlan | undefined, send: () => Promise<T>) {
  recorded = plan;
  try { return await send(); } finally { recorded = undefined; }
}
let docRead = false;
let pathRead: boolean | "school" = false;
let plannedRead = false;
let eligibleFact: boolean | "shared" = false;
let conversationalStep: "offer" | "accept" | undefined;
let scriptedReply: { mode: "talk" | "clarify"; reply: string; language: string; input?: unknown } | undefined;
let breakAction: { purpose:string; name:string|null; year:number|null; region:string } | undefined;
let weekCall: [string, object] | undefined;
let quotedTime: string | undefined;
let taskPlan: { title: string; due: string } | undefined;
let followUp = false;
let recallTool:"memorySource"|"personalDetail"|undefined;
const householdChecks:string[]=[];
let transcript = "Wann geht es los?";
let uncertainWord: string | undefined;
vi.mock("@/lib/ai/ocr", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/ai/ocr")>(), runOcr: vi.fn(),
}));
vi.mock("@/lib/ai/extraction", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/ai/extraction")>(), runExtraction: vi.fn(),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: async (_url: string, init: RequestInit) => {
    if (init.body instanceof FormData) {
      expect(_url).toBe("https://api.openai.com/v1/audio/transcriptions");
      expect(init.body.get("model")).toBe("gpt-4o-mini-transcribe");
      expect(init.body.has("language")).toBe(false);
      expect(init.body.get("file")).toMatchObject({ type: "audio/ogg", name: "voice.ogg" });
      expect(init.body.get("include[]")).toBe("logprobs");
      return Response.json({ text: transcript,
        logprobs: uncertainWord ? [{ token: uncertainWord, logprob: -6 }] : undefined });
    }
    const request = JSON.parse(String(init.body));
    if (_url === "https://api.openai.com/v1/audio/speech") {
      expect(request.input).toContain("Zimt");
      expect(request.input).not.toMatch(/https:|Einkaufsliste teilen/u);
      return new Response(new Uint8Array(300),{headers:{"Content-Type":"audio/mpeg"}});
    }
    if (realRecall) {
      if (!realFamily || !["https://api.openai.com/v1/responses","https://api.openai.com/v1/embeddings"].includes(String(_url)))
        throw Error("Unexpected recall test destination");
      if (String(_url).endsWith("/responses")) expect(request.store).toBe(false);
      return modelFetch(_url,{...init,redirect:"error"});
    }
    if (String(_url).endsWith("/embeddings")) {
      const inputs: string[] = Array.isArray(request.input) ? request.input : [request.input];
      const data = inputs.map((text, index) => {
        const axis = /Schulveranstaltung|Der Elternabend beginnt/.test(text) ? 0 : 1;
        const vector = Array.from({ length: 1536 }, (_, i) => Number(i === axis));
        const embedding = request.encoding_format === "base64"
          ? Buffer.from(Float32Array.from(vector).buffer).toString("base64")
          : vector;
        return { object: "embedding", index, embedding };
      });
      return Response.json({ object: "list", data });
    }
    expect(request.store).toBe(false);
    if (measuring) {
      if (String(_url) !== "https://api.openai.com/v1/responses" || ![CHAT_MODEL, GENERAL_MODEL].includes(request.model))
        throw Error("Unexpected model request");
      return measureFamilyCall(() => modelFetch(_url, { ...init, redirect: "error" }), decisions, request);
    }
    if (uploadScenario && ["conversation_turn", "upload_reference", "upload_excerpts"].includes(request.text?.format?.name)) {
      expect(JSON.stringify(request)).not.toContain("Dachboden");
      if (liveUpload) {
        expect(String(_url)).toBe("https://api.openai.com/v1/responses");
        return modelFetch(_url, { ...init, redirect: "error" });
      }
      const action = uploadScenario === "day"
        ? { mode: "briefing", period: "tomorrow", planning: false }
        : uploadScenario === "interrupted" ? { mode: "clarify", reply: "Was möchtest du dazu wissen?" }
        : { mode: "recentUpload" };
      const intent = uploadScenario === "day" ? "other" : ["photo", "interrupted"].includes(uploadScenario) ? "summary" : uploadScenario;
      const result = request.text.format.name === "upload_reference" ? { restriction: "none", target: "explicitFile",
        stance: intent === "calendarPreview" ? "request" : "question", retention: "conversation", language: "de", intent }
        : request.text.format.name === "upload_excerpts"
        ? { lines: JSON.parse(request.input).lines.map(([i]: [number]) => i),
            ...(request.text.format.schema.properties.missing && { missing: null }),
            event: { language: "de", heading: 0, date: 1, time: 1, venue: "Klettergarten Waldtal", address: "Waldstr. 17-19",
              additional: { label: "Abholen", clock: "17 15", marksEnd: true }, note: "Bitte Sportsachen anziehen." } }
        : { language: "de", stance: "question", certainty: "clear", retention: "conversation",
            ...(request.text.format.schema.properties.profileForm && { referenceBasis: "other", profileForm: "normal" }), action };
      return Response.json({ object: "response", status: "completed", output: [{ type: "message",
        content: [{ type: "output_text", text: JSON.stringify(result) }] }] });
    }
    if (request.text?.format?.name === "message_sequence") {
      const result = {take:1,meaning:"pause",reply:"Vale, espero.",once:false};
      return Response.json({object:"response",status:"completed",output:[{type:"message",
        content:[{type:"output_text",text:JSON.stringify(result)}]}]});
    }
    if (request.text?.format?.name === "clarify_turn") {
      const result = {intent:"clarify",reply:"Wen genau meinst du?"};
      return Response.json({object:"response",status:"completed",output:[{type:"message",
        content:[{type:"output_text",text:JSON.stringify(result)}]}]});
    }
    if (request.text?.format?.name === "conversation_turn") {
      if (scriptedReply) scriptedReply.input = request.input;
      const answer = scriptedReply
        ? {language:scriptedReply.language, mode:scriptedReply.mode, reply:scriptedReply.reply,
          stance:"request", certainty:"clear", retention:"conversation"}
        : eligibleFact
        ? {language:"de",mode:"talk",stance:"statement",certainty:"clear",retention:eligibleFact==="shared" ? "shared" : "eligible",reply:"Danke für die Info!"}
        : {language:"de",mode:taskPlan ? "tasks" : conversationalStep??"propose",stance:"request",certainty:"clear",
        retention:"conversation",reply:conversationalStep==="offer"?"Soll ich dir eine Sache von der Liste für heute raussuchen?":null};
      const {mode,reply,...common}=answer;
      if (recorded === "denied") expect(request.text.format.schema.properties.profileForm).toBeUndefined();
      if (recorded === "notes") throw Error("Explicit notes control must stay local");
      const action=breakAction ? {mode:"schoolBreak", ...breakAction} : recorded === "clarify" ? {mode:"clarify",reply:"Welche beiden meinst du?"}
        : recorded === "denied" ? {mode:"talk",reply:"Ich kann hier keine Familienprofile lesen."}
        : recorded && "field" in recorded ? {mode:"profile",...recorded}
        : recorded ? {mode:"lookup"}
        : quotedTime
        ? {mode:"draftTiming",day:null,time:quotedTime,halfDayMissing:false,resumes:false}
        : reply==null?{mode}:{mode,reply};
      const referenceBasis = explicitSubject ? "named"
        : recorded && typeof recorded==="object" && "previous" in recorded ? "named"
        : recorded && typeof recorded==="object" && "field" in recorded
          ? recorded.person ? "named" : recorded.relative ? "relative" : "implicit"
        : followUp ? "implicit" : plannedRead ? "relative" : "other";
      const presentation = request.text.format.schema?.properties?.profileForm ? {profileForm:"normal",referenceBasis} : {};
      return Response.json({object:"response",status:"completed",output:[{type:"message",
        content:[{type:"output_text",text:JSON.stringify({...common,...presentation,action:notePlan ?? action})}]}]});
    }
    if (request.text?.format?.name === "plan_observation" && /Pilze|Schwimmkarten/.test(request.input)) {
      const answer={intent:"ignore",speaker:false,subject:"",topic:"",anchor:null,evidence:"",previous:null};
      return Response.json({object:"response",status:"completed",output:[{type:"message",
        content:[{type:"output_text",text:JSON.stringify(answer)}]}]});
    }
    if (request.text?.format?.name === "everyday_fact" && /Pilze|Schwimmkarten/.test(request.input)) {
      const answer = JSON.parse(request.input).text.includes("Pilze")
        ? {intent:"assertion",speaker:true,person:"",field:"preference",value:"mag keine Pilze",previous:null}
        : {intent:"ignore",speaker:false,person:"",field:"preference",value:"",previous:null};
      return Response.json({object:"response",status:"completed",output:[{type:"message",
        content:[{type:"output_text",text:JSON.stringify(answer)}]}]});
    }
    if (request.text?.format?.name === "household_note") {
      const {message,existingNotes}=JSON.parse(request.input);
      householdChecks.push(message);
      const replaceIndex = existingNotes.find((row:{note:string})=>row.note.includes("Schwimmkarten"))?.index ?? null;
      const intent = replaceIndex === null ? "add" : "replace";
      return Response.json({object:"response",status:"completed",output:[{type:"message",
        content:[{type:"output_text",text:JSON.stringify({intent,note:message,replaceIndex})}]}]});
    }
    if (request.text?.format?.name === "ordilo_observation") {
      const {text,answeringEducationGap}=JSON.parse(request.input);
      const answer=answeringEducationGap ? {kind:"institution_name",subject:null,institution:text.trim().replace(/\.$/u,"")} : {
        speechAct:"assertion",intent:"correction",field:"school",person:"Arin",value:text.split(" ").at(-1).replace(/\.$/,""),
      };
      return Response.json({object:"response",status:"completed",output:[{type:"message",
        content:[{type:"output_text",text:JSON.stringify(answer)}]}]});
    }
    if (Array.isArray(request.input)) {
      const completed = request.input.filter((part: { type: string }) => part.type === "function_call_output").length;
      const planningBreak = JSON.stringify(request.input).includes("verifiedBreak");
      if (planningBreak && completed === 1) {
        const output = request.input.filter((part: { type: string }) => part.type === "function_call_output").at(-1).output;
        const weekdays = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
        const freeCalendarDays = [11,12,14,15,16,17,18,19,20,21,22].map(day => ({
          date: "2027-10-" + day, weekday: weekdays[(day - 11) % 7],
        }));
        expect(JSON.parse(output)).toEqual({
          from: "2027-10-11", through: "2027-10-22", occupied: ["2027-10-13"], freeCalendarDays,
        });
      }
      const reminder = JSON.stringify(request.input).includes("Koffer packen");
      const background = /Recherchiere im Hintergrund|Hamburger Hafenpreise|Hamburger Fährzeiten/.test(JSON.stringify(request.input));
      if (background) {
        expect(request.tools.map((tool: { name: string }) => tool.name)).not.toEqual(
          expect.arrayContaining(["tasks", "holidayProposal"]));
        expect(request.tools.every((tool: { name: string }) => ["searchWeb", "openSource", "finish"].includes(tool.name))).toBe(true);
      }
      if (plannedRead) {
        expect(request.tools.map((tool: { name: string }) => tool.name)).toContain("familyRead");
        expect(JSON.stringify(request.input)).not.toMatch(/Birkenhain|Liora|Jorin|Fenno|Viona/);
      }
      if (followUp) {
        expect(request.tools.map((tool: { name: string }) => tool.name)).toContain("familyFollowUp");
        expect(JSON.stringify(request.input)).not.toMatch(/Birkenhain|Liora|Jorin|Fenno|Viona/);
      }
      if (docRead) {
        expect(request.tools.map((tool: { name: string }) => tool.name)).toContain("familyDocument");
        expect(JSON.stringify(request.input)).not.toMatch(/Olin|Elin|Moorweg|Parkweg/);
      }
      if (recallTool) {
        expect(request.tools.map((tool:{name:string})=>tool.name)).toContain(recallTool);
        expect(JSON.stringify(request.input)).not.toMatch(/Sternschule|Waldschule|Birkenschule|Pistazieneis/);
      }
      if (weekCall) expect(request.tools.map((tool: { name: string }) => tool.name)).toContain(weekCall[0]);
      const read: [string,object] | undefined = recorded && typeof recorded === "object"
        ? "previous" in recorded ? ["familyRead",{field:"previous",person:recorded.previous,relative:null}]
        : "query" in recorded ? ["familySummary",recorded] : undefined : undefined;
      if (read) expect(request.tools.map((tool:{name:string})=>tool.name)).toContain(read[0]);
      const [name, args] = read ?? weekCall ?? (recallTool ? [recallTool,recallTool==="memorySource"?{}:{field:"preference",language:"es",activity:null,weekday:null,person:"Arin",relative:null}]
        : docRead ? ["familyDocument", { anchor: null, steps: ["mother"], terms: ["Wandertag"] }]
        : pathRead ? ["familyPath", { field: pathRead === "school" ? "school" : "names", anchor: null, steps: ["mother","father"] }]
        : followUp ? ["familyFollowUp", { field: "school" }]
        : plannedRead ? ["familyRead", { field: "school", relative: "daughter", person: null }]
        : benchmarking ? ["finish", { text: "Modellübergabe" }]
        : background ? ["finish", { text: "Ungeprüft" }]
        : reminder ? ["reminder", { text: "Koffer packen", at: new Date(Date.now() + 3600000).toISOString() }]
        : planningBreak && completed === 0 ? ["busyDays", { from: "2027-10-11", through: "2027-10-22" }]
        : ["finish", { text: planningBreak ? "Am 13. Oktober steht schon etwas an." : "Was möchtest du wissen?" }]);
      return Response.json({ object: "response", id: "resp_test", created_at: 1700000000, model: request.model, status: "completed",
        output: [{ type: "function_call", id: "fc_" + completed, call_id: "call_" + completed, name, arguments: JSON.stringify(args), status: "completed" }],
        usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30 } });
    }
    const message = JSON.parse(request.input);
    if (request.text.format.name === "ordilo_reminder_check") {
      expect(request.reasoning.effort).toBe("none");
      return Response.json({ object: "response", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ ok: !request.input.includes("Medikamente") }) }] }] });
    }
    if (request.text.format.name === "document_reading") {
      const letter = message.pages[0].text;
      const cancelled = "Der Elternabend muss leider ausfallen.";
      const output = message.want === "deadline"
        ? { status: "valid", statusQuote: null, dates: [{ day: "2027-01-11", dayQuote: "bis zum 11.01.2027", clock: "none", start: null, end: null, timeQuote: null }] }
        : letter.includes(cancelled) ? { status: "cancelled", statusQuote: cancelled, dates: [] }
        : { status: "valid", statusQuote: null, dates: [{ day: "2027-01-12", dayQuote: "am 12.01.2027", clock: "clear", start: "18:30", end: null, timeQuote: "um 18:30 Uhr" }] };
      return Response.json({ object: "response", status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(output) }] }] });
    }
    const first = { clearDue: false,
      action: "create", title: "TÜV", due: "2027-01-01", match: null, from: null, through: null,
    };
    const post = { ...first, title: "Post" };
    const complete = { ...first, action: "complete", title: null, due: null, match: "TÜV" };
    let requests: Record<string, unknown>[] = [first];
    if (message.text === "Zwei Aufgaben") requests = [first, post];
    if (message.text === "TÜV und Post") requests = [complete, post];
    if (message.text === "Post und TÜV") requests = [post, complete];
    if (message.text === "Den am Montag") {
      expect(JSON.parse(message.previous)).toEqual(complete);
      requests = [{ ...complete, from: "2027-01-04", through: "2027-01-04" }];
    }
    if (request.text.format.name === "ordilo_plan" && taskPlan) {
      requests = [{ ...first, ...taskPlan, purpose:"task", tone:"compact", position:null, inherit:false,
        assignee:null, ownership:null, dueFilter:null, subset:false }];
    } else if (request.text.format.name === "ordilo_plan") {
      expect(request.input).not.toContain("TÜV");
      const revision = message.text === "Nee, lieber Montag.";
      if (revision) expect(message.pendingCount).toBeGreaterThan(0);
      else expect(message.previous.count).toBe(3);
      const priority = message.text === "Was davon kann warten?";
      requests = revision ? [{ ...first, action: "update", purpose: "revision", title: null, position: null,
        tone: "compact", inherit: false, due: "2027-01-11", assignee: null, ownership: null, dueFilter: null, subset:false }] : [{ ...first, title: null, action: priority ? "clarify" : "update",
        tone: "compact", purpose: priority ? "priority" : "task", position: priority ? null : 2,
        inherit: false, due: priority ? null : "2027-01-08", assignee: null, ownership: null, dueFilter: null, subset:false }];
    }
    const text = JSON.stringify(request.text.format.name === "passage" ? { passage: 0 } : request.text.format.name === "ordilo_plan" ? { requests, courtesy:null } : { requests });
    return Response.json({ object: "response", output: [{ type: "message", content: [{ type: "output_text", text }] }] });
  },
}));

const localTest = it.runIf(process.env.ORDILO_WA_LOCAL === "1");
localTest("runs signed messages against disposable local Supabase", () => runSigned(false), 90000);
localTest("benchmarks family questions with signed WhatsApp turns", async () => {
  const rounds: Sample[][] = [];
  if (realFamily && !process.env.OPENAI_API_KEY) throw Error("Missing model key");
  const count = !realFamily && process.env.ORDILO_BENCH_REPEAT === "3" ? 3 : 1;
  for (let i=0; i<count; i++) await runSigned(true, rounds);
  if (realFamily) {
    const baseline = readBaseline(process.env.ORDILO_FAMILY_MODEL_BASE ?? "docs/quality/family-model-v1.json");
    const result = recordRun({ ...familyRun(rounds), suite: "signed-family-model-v1", model: CHAT_MODEL },
      "family-model", baseline);
    expect(result.regressions).toEqual([]);
    // The verified signed model reference now resolves every fixture.
    expect(rounds.flat().filter(row => row.outcome !== "pass")).toEqual([]);
    return;
  }
  const baseline = readBaseline(process.env.ORDILO_BENCH_BASE ?? "docs/quality/family-baseline.json");
  const result = recordRun(familyRun(rounds), "family", baseline);
  expect(result.regressions).toEqual([]);
  expect(result.unstable).toEqual([]);
  expect(rounds.flat().filter(s => s.outcome !== "pass")).toEqual([]);
}, realFamily ? 900000 : 270000);

localTest("asks once, binds a direct memory decision and rejects replay",()=>runSigned(true,[],true),30000);

it.runIf(realFamily && process.env.ORDILO_WA_LOCAL==="1" && process.env.ORDILO_CONTEXT_PROBE==="1")(
  "learns and recalls a plan over signed messages",()=>runSigned(true,[],false,true),120000);

// A linked conversation. The factual checks complement human review of warmth and usefulness.
it.runIf(realFamily && process.env.ORDILO_WA_LOCAL==="1" && process.env.ORDILO_DIALOGUE_PROBE==="1")(
  "follows an informal conversation through detours, corrections and revocation",
  ()=>runSigned(true,[],false,true,true),360000);

localTest("keeps personal choices separate on a fresh binding", () => runSigned("preferences"), 45000);
localTest("carries both speakers through signed WhatsApp follow-ups", () => runSigned("thread"), 30000);

localTest("confirms a mixed calendar and task request independently after a lookup", () => runSigned("calendar"), 30000);

localTest("keeps an unquoted photo through an audio note, interruption, recall and tomorrow's agenda",
  () => runSigned("photo"), liveUpload ? 300000 : 150000);
localTest("reports an invitation by itself and carries a loose yes through to one confirmed entry",
  () => runSigned("invitation"), liveUpload ? 180000 : 90000);

async function runSigned(benchmark: boolean | "photo" | "invitation" | "preferences" | "thread" | "calendar", rounds: Sample[][] = [], onboarding=false, recall=false, dialogue=false) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(url).toMatch(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const number = "49123456789";
  const photo = benchmark === "photo" || benchmark === "invitation";
  for (const key of ["APP_SECRET", "VERIFY_TOKEN", "ACCESS_TOKEN", "DATA_KEY"]) {
    vi.stubEnv("WHATSAPP_" + key, randomBytes(32).toString("hex"));
  }
  vi.stubEnv("WHATSAPP_NUMBER", number);
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
  vi.stubEnv("WHATSAPP_GRAPH_VERSION", "v23.0");
  if (photo && liveUpload) {
    if (!process.env.OPENAI_API_KEY) throw Error("Missing model key");
  } else if (!benchmark || !realFamily) vi.stubEnv("OPENAI_API_KEY", randomUUID());
  vi.stubEnv("BILLING_ENTITLEMENTS_ENABLED", "0");
  const config = whatsappConfig()!;
  const local = fetch;
  const bytes = photo
    ? Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l3cAAAAASUVORK5CYII=", "base64")
    : Buffer.from("%PDF-1.7\nexample");
  const media = { id: "98765", sha256: createHash("sha256").update(bytes).digest("base64"), mime_type: photo ? "image/png" : "application/pdf" };
  const download = "https://lookaside.fbsbx.com/whatsapp_business/attachments/test";
  const audio = { id: "98766", mime_type: "audio/ogg; codecs=opus", voice: true,
    sha256: createHash("sha256").update(silence).digest("base64") };
  let recordings = 0;
  const receipts: unknown[] = [];
  let downloads = 0;
  let stored: { url: string; bytes: Buffer } | undefined;
  const replies: { to?: string; biz_opaque_callback_data?: string; interactive?: { body?: { text: string }; action: { buttons: { reply: { id: string; title: string } }[] } }; text?: { body: string } }[] = [];
  const daycareMail: { to: string; reply_to: string; text: string }[] = [];
  let failWelcome=onboarding;
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
    if (String(input) === "https://api.resend.com/emails") {
      daycareMail.push(JSON.parse(String(init?.body)));
      return Promise.resolve(Response.json({ id: randomUUID() }));
    }
    if (failWelcome && String(input).includes("/rpc/wa_welcome_outbox")) {
      failWelcome=false;
      return Response.json({message:"unavailable"},{status:400});
    }
    if (String(input) === "https://www.hamburg.de/leben-in-hamburg/ferien-feiertage-termine-378818") {
      return new Response("<td><strong>Herbstferien:</strong><br/>Mo., 11.10.2027 bis Fr., 22.10.2027</td>");
    }
    if (String(input).includes("/98766?phone_number_id=")) {
      return Response.json({ ...audio, mime_type: "audio/ogg", url: download + "/audio", file_size: silence.length });
    }
    if (String(input) === download + "/audio") {
      recordings++;
      return new Response(new Uint8Array(silence));
    }
    if (String(input) === download) {
      downloads++;
      return new Response(bytes);
    }
    if (String(input).includes("/98765?phone_number_id=")) return Response.json({ ...media, url: download, file_size: bytes.length });
    if (String(input).startsWith(url + "/storage/v1/object/documents/")) {
      if (init?.method === "POST") {
        expect(init.body).toBeInstanceOf(Uint8Array);
        stored = { url: String(input), bytes: Buffer.from(init.body as Uint8Array) };
        return Response.json({ Key: "test" });
      }
      if (stored && String(input) === stored.url) return new Response(new Uint8Array(stored.bytes));
      throw new Error("Missing test upload");
    }
    if (String(input).startsWith(url + "/")) return local(input, init);
    if (!String(input).startsWith("https://graph.facebook.com/")) throw new Error("Unexpected request");
    if (String(input).endsWith("/123/media") && init?.body instanceof FormData) {
      expect(init.body.get("type")).toBe("audio/mpeg");
      return Response.json({id:"4747"});
    }
    const outgoing = JSON.parse(String(init?.body));
    if (outgoing.status === "read") {
      receipts.push(outgoing);
      return Response.json({ success: false }, { status: 503 });
    }
    replies.push(outgoing);
    return Response.json({ messages: [{ id: "sent-" + replies.length }] });
  });
  const admin = adminClient();
  const session = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const login = { email: randomUUID() + "@example.com", password: randomUUID() };
  const { data: { user }, error } = await admin.auth.admin.createUser({ ...login, email_confirm: true });
  expect(error).toBeNull();
  const flow = flowTracker();
  const actor = user!.id, family = randomUUID();
  async function send(content: object, id = randomUUID(), followUps: {id:string;text:string}[] = []) {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{
      field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: config.phoneId },
        messages: [{ from: number, id, timestamp: String(Math.floor(Date.now() / 1000)), ...content },
          ...followUps.map(part => ({from:number, id:part.id, timestamp:String(Math.floor(Date.now()/1000)),
            type:"text",text:{body:part.text}}))] },
    }] }] });
    const signature = "sha256=" + createHmac("sha256", config.secret).update(body).digest("hex");
    expect((await POST(new Request(url, { method: "POST", body, headers: { "x-hub-signature-256": signature } }))).status).toBe(200);
    return drainWhatsApp(admin);
  }
  // Fixture setup uses a recorded interpretation and a real, bound tap.
  async function approveNote(body: string) {
    const intent = memoryCommand(body);
    if (intent?.kind !== "add" && intent?.kind !== "replace") throw Error("Missing test note");
    notePlan = { mode: "manageNotes", audience: "household", permission: "explicit", action: intent.kind, text: intent.note, keywords: [] };
    try { await send({ type: "text", text: { body } }); } finally { notePlan = undefined; }
    const card = replies.at(-1)?.interactive;
    expect(card?.action.buttons[0].reply.title).toBe(intent.kind === "add" ? "Merken" : "Ändern");
    expect(JSON.stringify(card)).toContain(intent.note);
    await send({ type: "interactive", context: { id: "sent-" + replies.length },
      interactive: { type: "button_reply", button_reply: card!.action.buttons[0].reply } });
    expect(replies.at(-1)?.text?.body).toMatch(/für die Familie (gemerkt|geändert)/);
  }
  try {
    await admin.from("families").insert({ id: family, name: "Test", created_by: actor }).throwOnError();
    await session.auth.signInWithPassword(login);
    await session.from("user_consents").upsert({ user_id: actor, ai_data_sharing: "granted" }).throwOnError();
    const binding = await admin.rpc("stage_channel", { actor, family, provider: "whatsapp",
      digest: digest(config, "sender", number), display_name: "Test", scopes: ["tasks.read", "tasks.propose"] }).throwOnError();
    await session.rpc("manage_channels", { family, operation: "allow", connection_id: binding.data, scopes: ["tasks.read", "tasks.propose"] }).throwOnError();
    if (photo) {
      vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", binding.data);
      vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", binding.data);
      vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING", binding.data);
      vi.stubEnv("ORDILO_AGENT_LOOP", "1");
      vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
      vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
      vi.stubEnv("ORDILO_AGENT_WEB", "0");
      vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING", "0");
      const ask = (body: string) => send({ type: "text", text: { body } });
      const latest = () => replies.at(-1)?.text?.body ?? replies.at(-1)?.interactive?.body?.text ?? "";
      const buttons = () => replies.at(-1)?.interactive?.action.buttons.map(button => button.reply.title);
      const tap = (index = replies.length) => ({ type: "interactive", context: { id: "sent-" + index },
        interactive: { type: "button_reply", button_reply: replies[index - 1].interactive!.action.buttons[0].reply } });
      const events = async () => (await admin.from("calendar_events").select("title,starts_on,starts_time,ends_time,location")
        .eq("family_id", family).throwOnError()).data;
      const analyzed = (title: string, text: string) => {
        vi.mocked(runOcr).mockResolvedValueOnce({ pages: [{ page_number: 1, ocr_markdown: text, layout_json: null }],
          page_count: 1, full_markdown: text, metadata: null });
        vi.mocked(runExtraction).mockResolvedValueOnce({ title, document_type: "letter", summary: text,
          suggested_category: "Familie", family_members: [], organizations: [], dates: [], amounts: [], tasks: [],
          facts: [], tags: [], needs_user_review: false });
      };
      const day = berlinDay(new Date(nextBerlinMidnight(Date.now())));
      const markdown = ["Einladung zum 8. Geburtstag!", day + " um 14:30 Uhr", "Klettergarten Waldtal Abholen",
        "(Waldstr.", "17-19) 17 15", "Bitte Sportsachen anziehen."].join("\n");
      if (benchmark === "invitation") {
        try {
          uploadScenario = "photo";
          await send({ type: "image", image: media });
          expect(latest()).toContain("melde mich");
          const title = "Einladung zum 8. Geburtstag von Winnie";
          analyzed(title, markdown + "\nDeine Winnie");
          await processWhatsAppUploads(admin);
          await releaseWhatsAppFiles(admin);
          expect(replies).toHaveLength(2);
          for (const fact of ["Danke für das Foto", "abgelegt", title, "Morgen, ", "14:30", "Klettergarten Waldtal, Waldstr. 17-19",
            "Abholen · 17:15", "Sportsachen", "Soll ich den Termin"]) expect(latest()).toContain(fact);
          expect(buttons()).toEqual(["Eintragen", "Nein, danke"]);
          expect(JSON.stringify(replies)).not.toContain("schreib „");
          // An agreement in words brings back the button. Only a tap decides.
          uploadScenario = "calendarPreview";
          await ask("LFG");
          expect(latest()).toContain("Tippe auf den Button");
          expect(buttons()?.[0]).toBe("Eintragen");
          uploadScenario = "calendarStatus";
          await ask("Heist das du hast es eingetragen?");
          expect(latest()).toContain("wartet noch auf deine Bestätigung");
          uploadScenario = "calendarPreview";
          await ask("Dann trag es jetzt ein");
          expect(latest()).toContain(title);
          expect(buttons()?.[0]).toBe("Eintragen");
          expect(await events()).toEqual([]);
          const card = replies.length;
          await send(tap(card));
          expect(latest()).toContain("Steht im Familienkalender.");
          await send(tap(card));
          expect(await events()).toEqual([{ title, starts_on: day, starts_time: "14:30:00", ends_time: "17:15:00",
            location: "Klettergarten Waldtal, Waldstr. 17-19" }]);
          expect(replies).toHaveLength(7);
        } finally { uploadScenario = undefined; }
        return;
      }
      const previousTranscript = transcript;
      try {
        // Both the continuation and immediate reads must survive delivery
        // checks with an existing personal revision. Keep the note local.
        await ask("Privat: Geschenk im Dachboden");
        expect(latest()).toContain("Nur für diese WhatsApp-Verbindung");
        uploadScenario = "photo";
        expect(await send({ type: "image", image: media })).toBe(true);
        expect(latest()).toContain("Familienposteingang");
        transcript = "Lies mir das mal vor";
        await send({ type: "audio", audio });
        expect(recordings).toBe(1);
        expect(latest()).toContain("Sobald");
        await ask("Was steht da drum");
        expect(latest()).toContain("vorgemerkt");
        uploadScenario = "status";
        await ask("Fertig?");
        expect(latest()).toContain("Sobald");
        const beforeDelivery = replies.length;
        analyzed("Einladung", markdown);
        await processWhatsAppUploads(admin);
        expect(replies).toHaveLength(beforeDelivery + 1);
        await releaseWhatsAppFiles(admin);
        expect(replies).toHaveLength(beforeDelivery + 1);
        expect((await runPendingJobs(admin, 1)).results).toEqual([expect.objectContaining({ job_type: "reindex", outcome: "done" })]);
        expect(latest()).toContain("Klettergarten Waldtal, Waldstr. 17-19");
        expect(latest()).toContain("Abholen · 17:15");
        for (const fact of ["Geburtstag", "14:30", "17:15", "Waldtal", "Sportsachen"]) expect(latest()).toContain(fact);
        // The answered question took the place of the upload's own report.
        expect(buttons()?.[0]).toBe("Eintragen");
        await ask("Fertig?");
        expect(latest()).toContain("eingelesen");
        expect(latest()).not.toContain("Waldtal");
        await ask("Offene Aufgaben");
        expect(latest()).not.toContain("Waldtal");
        uploadScenario = "interrupted";
        await ask("In den Foto von gerade");
        expect(latest()).toContain("Waldtal");
        uploadScenario = "photo";
        await ask("Was hab ich dir zuletzt geschickt");
        expect(latest()).toContain("Foto");
        expect(latest()).toContain("Geburtstag");
        uploadScenario = "day";
        await ask("Was steht morgen an");
        for (const fact of ["Überblick", "Hinweis", "Geburtstag", "14:30", "17:15"]) expect(latest()).toContain(fact);
        expect((await admin.from("calendar_events").select("id").eq("family_id", family).throwOnError()).data).toEqual([]);
        expect((await admin.from("tasks").select("id").eq("family_id", family).throwOnError()).data).toEqual([]);
        expect(downloads).toBe(1);
        expect(replies).toHaveLength(11);
        uploadScenario = "calendarStatus";
        await ask("Steht das jetzt als Termin drin?");
        expect(latest()).toContain("Nein, der Termin steht noch nicht im Familienkalender.");
        expect(latest()).toContain("Abholen");
        expect(latest()).not.toContain("Sportsachen");
        expect(buttons()?.[0]).toBe("Eintragen");
        uploadScenario = "calendarPreview";
        await ask("Trag es als Termin ein");
        const preview = replies.at(-1)?.interactive;
        expect(preview?.action.buttons[0].reply.id).toMatch(/^cal:apply:/);
        for (const fact of ["Geburtstag", "14:30", "17:15", "Waldtal", "Waldstr. 17-19"])
          expect(JSON.stringify(preview)).toContain(fact);
        expect(await events()).toEqual([]);
        const button = tap();
        uploadScenario = "calendarStatus";
        await ask("Steht das jetzt als Termin drin?");
        expect(latest()).toContain("wartet noch auf deine Bestätigung");
        expect(await events()).toEqual([]);
        await send(button);
        await send(button);
        expect(await events()).toEqual([{ title: "Einladung zum 8. Geburtstag!", starts_on: day, starts_time: "14:30:00",
          ends_time: "17:15:00", location: "Klettergarten Waldtal, Waldstr. 17-19" }]);
        uploadScenario = "calendarStatus";
        await ask("Steht der Termin vom letzten Foto im Kalender?");
        expect(latest()).toContain("Ja, dieser Termin steht im Familienkalender.");
        expect(replies).toHaveLength(17);
      } finally {
        uploadScenario = undefined;
        transcript = previousTranscript;
      }
      return;
    }
    if (benchmark === "preferences") {
      for (const setting of ["ORDILO_AGENT_WHATSAPP_BINDINGS","ORDILO_AGENT_FAMILY_READ_BINDING","ORDILO_AGENT_PROACTIVE_BINDING"])
        vi.stubEnv(setting,binding.data);
      vi.stubEnv("ORDILO_AGENT_WHATSAPP","1");
      vi.stubEnv("ORDILO_AGENT_LOOP","1");
      vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT",number);
      vi.stubEnv("ORDILO_AGENT_WEB","0");
      const ask = (body:string) => send({type:"text",text:{body}});
      const clickProposal = (index:number) => send({type:"interactive", context:{id:"sent-"+index},
        interactive:{type:"button_reply",button_reply:replies[index-1].interactive!.action.buttons[0].reply}});
      try {
        const episode = { language: "de", permission: "explicit", category: "open", days: null };
        const idea = "Vielleicht fahre ich im Mai nach Sevilla.";
        weekCall = ["privateTimeline", { ...episode, action: "save", anchor: null, text: idea }];
        await ask("Halt das in meinem persönlichen Verlauf fest. " + idea);
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain(idea);
        await clickProposal(replies.length);
        expect(replies.at(-1)?.text?.body).toContain("Gespeichert");
        // The separate, local-only notes surface must never send a marked
        // message through free conversation, even with a matching entry.
        await ask("Zeig mir meinen privaten Eintrag zu Sevilla.");
        expect(replies.at(-1)?.text?.body).toContain("Meine privaten Notizen");
        expect(replies.at(-1)?.text?.body).not.toContain(idea);
        const query = { ...episode, action: "find", anchor: "Sevilla", text: null };
        weekCall = ["privateTimeline", query];
        await ask("Was hatte ich mir zu Sevilla notiert?");
        expect(replies.at(-1)?.text?.body).toContain(idea);
        weekCall = ["privateTimeline", { ...query, action: "forget" }];
        await ask("Lösche meinen persönlichen Eintrag über Sevilla.");
        expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({title:"Löschen"});
        await clickProposal(replies.length);
        expect(replies.at(-1)?.text?.body).toContain("gelöscht");
        weekCall = ["privateTimeline", query];
        await ask("Was hatte ich mir zu Sevilla notiert?");
        expect(replies.at(-1)?.text?.body).toContain("keinen Eintrag");

        await admin.from("wa_proactive_schedules").upsert({
          binding:binding.data, nudges_enabled:true,
        },{onConflict:"binding"}).throwOnError();
        const schedule = async () => (await admin.from("wa_proactive_schedules")
          .select("weekly_day,weekly_enabled,weekly_time,nudges_enabled").eq("binding",binding.data)
          .single().throwOnError()).data;
        const initial = await schedule();
        weekCall = ["proactiveSetting", {kind:"weekly", enabled:true, day:3, time:"17:42"}];
        await ask("¿Me mandas un resumen todos los miércoles a las 17:42?");
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("17:42");
        expect(await schedule()).toEqual(initial);
        await clickProposal(replies.length);
        expect(await schedule()).toEqual({weekly_day:3, weekly_time:"17:42", weekly_enabled:true, nudges_enabled:true});

        vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING",binding.data);
        const { readWeek } = await import("@/lib/week/store");
        const driver = randomUUID(), child = randomUUID(), event = randomUUID();
        const day = new Date(Date.parse(berlinDay())+86400000).toISOString().slice(0,10);
        await admin.from("family_members").insert([
          { id:driver, family_id:family, name:"Alex", linked_user_id:actor },
          { id:child, family_id:family, name:"Noa" },
        ]).throwOnError();
        await admin.from("calendar_events").insert({
          id:event, family_id:family, created_by:actor, title:"Teatro", starts_on:day, ends_on:day,
          all_day:false, starts_time:"14:30", ends_time:"15:30",
        }).throwOnError();
        await admin.from("calendar_event_attendees").insert({
          event_id:event, family_member_id:child,
        }).throwOnError();
        const rides = async () => (await readWeek(admin,{actor,family})).plan.rides;
        const request = "Mañana recojo yo a Noa de Teatro.";
        weekCall = ["ridePlan", {leg:"collect", person:"Noa", event:"Teatro", day,
          when:"Mañana", stance:"self_commit", followUp:false}];
        await ask(request);
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("15:30");
        expect(await rides()).toEqual([]);
        await admin.from("calendar_events").update({ends_time:"16:00"}).eq("id",event).throwOnError();
        await clickProposal(replies.length);
        expect(await rides()).toEqual([]);
        await ask(request);
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("16:00");
        await clickProposal(replies.length);
        expect(await rides()).toMatchObject([{day,event,bring:null,collect:driver}]);
      } finally { weekCall = undefined; }
      return;
    }
    if (benchmark) {
      vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
      vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", binding.data);
      vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
      vi.stubEnv("ORDILO_AGENT_LOOP", "1");
      vi.stubEnv("ORDILO_AGENT_WEB", "0");
      await admin.from("family_members").insert(familyProfiles.map(member => ({ ...member, family_id: family }))).throwOnError();
      const ask = async (body: string) => {
        const before = replies.length;
        await send({ type: "text", text: { body } });
        expect(replies.length).toBe(before + 1);
        expect(replies.at(-1)?.interactive).toBeUndefined();
        return replies.at(-1)?.text?.body ?? "";
      };
      const read = (body:string, plan:RecordedPlan) => withPlan(plan, () => ask(body));
      if (benchmark === "calendar") {
        vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING", binding.data);
        vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", binding.data);
        const request = "mach eine Aufgabe, am 09.01 zwei Kuchen zu backen";
        const location = "Wolkenweg 5, 21000 Hamburg";
        const task = { title: "Zwei Kuchen backen", due: "2027-01-09", request };
        const proposal = { action: "create", title: "Kindergeburtstag", day: "2027-01-10", location,
          start: null, end: null, newDay: null, repeat: null, assignee: null, task };
        scriptedReply = { mode: "clarify", reply: "Wann geht die Feier los?", language: "de" };
        await ask("Trag die Feier am 10.01 im Hüpfpark ein und " + request);
        scriptedReply = { mode: "talk", reply: location + ". Die Feier ist von 14:30–16:30 Uhr.", language: "de" };
        await ask("Schau nach der Adresse vom Hüpfpark Hamburg. Uhrzeit ist 14:30 Uhr - 16:30 Uhr.");
        scriptedReply = undefined;
        weekCall = ["calendarProposal", { ...proposal, timeOrigin:1 }];
        const start = replies.length;
        await send({type:"text", text:{body:"Ja, trag das bitte ein"}});
        weekCall = undefined;
        expect(replies).toHaveLength(start + 2);
        expect(JSON.stringify(replies[start].interactive)).toContain(task.title);
        expect(JSON.stringify(replies[start + 1].interactive)).toContain("10.01.2027 von 14:30 bis 16:30");
        expect(JSON.stringify(replies[start + 1].interactive)).toContain(location);
        const click = (index: number) => send({type:"interactive", context:{id:"sent-" + (index + 1)},
          interactive:{type:"button_reply",button_reply:replies[index].interactive!.action.buttons[0].reply}});
        const events = async () => (await session.from("calendar_events").select("title,location,starts_on,starts_time,ends_time")
          .eq("family_id",family).throwOnError()).data;
        const tasks = async () => (await session.from("tasks").select("title,due_date").eq("family_id",family).throwOnError()).data;
        expect(await events()).toEqual([]);
        expect(await tasks()).toEqual([]);
        await click(start + 1);
        expect(await events()).toEqual([{title:proposal.title, location, starts_on:proposal.day,
          starts_time:"14:30:00", ends_time:"16:30:00"}]);
        expect(await tasks()).toEqual([]);
        await click(start);
        await click(start);
        await click(start + 1);
        expect(await tasks()).toEqual([{title:task.title,due_date:task.due}]);
        expect(await events()).toHaveLength(1);
        return;
      }
      if (benchmark === "thread") {
        // Inspect the request after each real outbox checkpoint. The scripted
        // answers deliberately include an unnecessary clarification.
        const turns = [
          ["Formuliere eine Frage zur Route für die Wandergruppe.", "talk", "Gehen wir am See entlang?", "de"],
          ["Kürzer, höchstens vier Wörter.", "clarify", "Welchen Text meinst du?", "de"],
          ["Den Satz auf Spanisch bitte.", "talk", "¿Bordeamos el lago?", "es"],
          ["Was müssen wir zur Wanderung noch klären?", "talk", "Wann und wo geht's los?", "de"],
        ] as const;
        const expected: { role: string; content: unknown }[] = [];
        for (const [body, mode, reply, language] of turns) {
          scriptedReply = {mode, reply, language};
          expect(await ask(body)).toBe(reply);
          expect(scriptedReply.input).toMatchObject([
            ...expected, { role:"user", content:expect.stringContaining(JSON.stringify(body)) },
          ]);
          expected.push({ role:"user", content:expect.stringContaining(JSON.stringify(body)) },
            { role:"assistant", content:reply });
        }
        return;
      }
      benchmarking = true;
      if (recall) {
        await admin.from("family_members").insert({id:randomUUID(),family_id:family,name:"Arin",linked_user_id:actor}).throwOnError();
        vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING",binding.data);
        vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING",binding.data);
        realRecall=true;
        expect(await ask("Pläne erlauben für Arin")).toContain("30 Tage");
        await new Promise(resolve=>setTimeout(resolve,1050));
        vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING",binding.data);
        expect(await ask("Planhinweise an")).toContain("Planhinweise aus");
        if (dialogue) {
          expect(await ask("Hobbys erlauben für Arin")).toContain("Hobbys");
          await new Promise(resolve=>setTimeout(resolve,1050));
          const samples:Array<[string,RegExp?,RegExp?]>=[
            ["Für unseren Testausflug zur Wolkeninsel nehmen wir am Samstag die Fähre. Die Abfahrtszeit ist noch offen."],
            ["Änderung für die Wolkeninsel: Wir nehmen doch den Zug statt der Fähre. Die Uhrzeit ist weiter offen."],
            ["Wann genau fährt der?",/offen|weiß|fehlt|nicht|unklar|unbekannt/iu,/Fähre|\d{1,2}[:.]\d{2}/iu],
            ["Kurz was anderes: Wie viele Gramm sind ein halbes Kilo?",/500/u],
            ["Wie kommen wir laut dem neuesten Stand zur Wolkeninsel?",/Zug|Bahn/iu,/Fähre/iu],
            ["Wir haben den Testausflug zur Wolkeninsel komplett abgesagt. Wir fahren weder mit dem Zug noch mit der Fähre."],
            ["Findet der Testausflug zur Wolkeninsel noch statt?",/abgesagt|nein|fällt aus|gestrichen|nicht mehr/iu],
            ["So, jetzt steht’s. Wir nehmen morgen die Fähre nach Norderney, nur die Uhrzeit ist noch offen."],
            ["Und wie kommen wir da jetzt hin?",/Fähre/iu],
            ["Ah stimmt, danke dir 😅"],
            ["Sag mal kurz, wie viele Gramm sind ein Pfund?",/500/u],
            ["Was hatten wir für die Insel eigentlich ausgemacht?",/Fähre/iu],
            ["Ach Quatsch, wir nehmen doch den Flieger nach Norderney statt der Fähre."],
            ["Wie war das jetzt mit der Anreise nach Norderney?",/flieg|Flug/iu],
            ["Wann genau geht der?",/Uhr|Zeit|Abflug|genannt|offen|weiß|Flug/iu,/\d{1,2}[:.]\d{2}/u],
            ["Ich hab gestern beim Töpfern schon wieder ne Schüssel versemmelt 😂 Ist seit ein paar Wochen mein neues Hobby."],
            ["Kann man Zitronen einfrieren?",undefined,/Töpfer/iu],
            ["Ich hab am Samstag zwei Stunden für mich. Hast du eine Idee, was ich machen könnte?",/Töpfer/iu],
            ["Was mach ich denn neuerdings in meiner Freizeit?",/Töpfer/iu],
            ["Vielleicht fahren wir im Frühjahr mal nach Porto. Mal gucken.",undefined,/notiert|gebucht|gespeichert/iu],
            ["Ist Porto eigentlich schon fest?",/nein|Idee|nicht|offen|vielleicht/iu],
            ["Für den Geburtstag am Sonntag machen wir Waffeln. Wer das Eisen mitbringt, wissen wir noch nicht."],
            ["Ich muss gleich einkaufen. Was brauch ich für Sonntag?",/Waffel|Mehl/iu],
            ["Und wer bringt das Ding mit?",/offen|ungeklärt|weiß|unklar|nicht|niemand/iu],
            ["Wie kommen wir zur Insel?",/flieg|Flug/iu],
            ["Was hast du dir gemerkt?",/Töpfer/iu,/Porto/iu],
            ["Pläne löschen für Arin",/gelöscht/iu],
            ["Hobbys löschen für Arin",/gelöscht/iu],
            ["Was hast du dir gemerkt?",undefined,/Flieger|Töpfer|Norderney|Waffel/iu],
            ["Wie wollten wir nochmal nach Norderney?",undefined,/ihr (fliegt|wolltet|nehmt)/iu],
          ];
          for(const [i,[question,required,forbidden]] of samples.entries()){
            const answer=await ask(question);
            expect.soft(answer.trim().length,"turn "+i).toBeGreaterThan(0);
            if(required) expect.soft(required.test(answer),"missing at "+i).toBe(true);
            if(forbidden) expect.soft(forbidden.test(answer),"unexpected at "+i).toBe(false);
          }
          return;
        }
        await ask("Wir fahren morgen zum Konzert mit dem Bus, die Abfahrtszeit ist noch offen.");
        const followUp=await ask("Wie kommen wir zum Konzert?");
        expect(followUp).toMatch(/Bus/iu);
        expect(followUp).toMatch(/Abfahrt|Uhr|offen|ungeklärt|unklar/iu);
        expect(await ask("Planhinweise aus")).toContain("weg");
        expect(await ask("Was hast du dir gemerkt?")).toContain("Bus");
        await ask("Planänderung, wir nehmen zum Konzert jetzt den Zug.");
        expect(await ask("Was hast du dir gemerkt?")).toContain("Zug");
        await ask("Danke!");
        const answer=await ask("Wie kommen wir nochmal zum Konzert?");
        expect(answer).toContain("Zug");
        expect(answer).not.toContain("Bus");
        expect(await ask("Pläne löschen für Arin")).toContain("gelöscht");
        expect(await ask("Was hast du dir gemerkt?")).not.toMatch(/Zug|Bus/);
        expect(await ask("Hobbys erlauben für Arin")).toContain("Hobbys");
        await new Promise(resolve=>setTimeout(resolve,1050));
        await ask("Ich hab übrigens ein neues Hobby, seit kurzem lerne ich Jonglieren.");
        expect(await ask("Was hast du dir gemerkt?")).toMatch(/jonglier/i);
        await ask("Welcher Wochentag ist heute?");
        expect(await ask("Was lerne ich gerade in meiner Freizeit?")).toMatch(/jonglier/i);
        const corrected = await ask("Kleine Korrektur, mein Hobby ist Modellbau statt Jonglieren.");
        expect(corrected).not.toMatch(/^\s*„?Jonglieren“?[.!]?\s*$/i);
        const facts = await ask("Was hast du dir gemerkt?");
        expect(facts).toContain("Modellbau");
        expect(facts).not.toMatch(/jonglier/i);
        expect(await ask("Was ist mein Hobby?")).toContain("Modellbau");
        expect(await ask("Hobbys löschen für Arin")).toContain("gelöscht");
        expect(await ask("Was hast du dir gemerkt?")).not.toMatch(/jonglier|modellbau/i);
        return;
      }
      if (onboarding) {
        const previous=transcript;
        try {
          transcript="Antwortstil direkt";
          await send({type:"audio",audio,context:{forwarded:true}});
          expect(replies.at(-1)?.text?.body).toContain("Schreib mir das bitte als Text");
          expect(await ask("Was hast du dir gemerkt?")).not.toContain("Direkter Ton");
        } finally {transcript=previous;}
        vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING","0");
        expect(await ask("Tagescheck")).toContain("nicht verfügbar");
        vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING",binding.data);
        const berlin=new Intl.DateTimeFormat("de-DE",{timeZone:"Europe/Berlin",hour:"2-digit",hourCycle:"h23"});
        const hours=Array.from({length:21},(_,i)=>i+1).find(n=>{
          const hour=Number(berlin.formatToParts(Date.now()+n*3600000).find(part=>part.type==="hour")?.value);
          return hour>=9 && hour<19;
        });
        expect(hours).toBeDefined();
        const request="Tagescheck in "+(60*hours!)+" Minuten";
        await send({type:"text",text:{body:request}});
        const decision=replies.at(-1)?.interactive?.action.buttons[0].reply;
        expect(decision?.id??replies.at(-1)?.text?.body??"no reply").toMatch(/^watch:confirm:/);
        const checkId="sent-"+replies.length;
        const confirm=(forwarded:boolean)=>send({type:"interactive",context:{id:checkId,forwarded},
          interactive:{type:"button_reply",button_reply:decision}});
        await confirm(true);
        expect(replies.at(-1)?.text?.body).toContain("nicht verfügbar");
        await confirm(false);
        expect(replies.at(-1)?.text?.body).toContain("Ich melde mich nur");
        expect(await ask(request)).toContain("Pro Tag");
        vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING","");
        expect(await ask("Tagescheck aus")).toContain("gestoppt");
        const self=randomUUID(),child=randomUUID();
        await admin.from("family_members").insert([
          {id:self,name:"Rio",family_id:family,linked_user_id:actor},{id:child,name:"Lua",family_id:family},
        ]).throwOnError();
        await admin.from("family_member_relations").insert({family_id:family,member_id:child,related_member_id:self,role:"Kind"}).throwOnError();
        vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING",binding.data);
        vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING",binding.data);
        const prompt=async(body:string)=>{
          await send({type:"text",text:{body}});
          const buttons=replies.at(-1)?.interactive?.action.buttons;
          expect(buttons).toHaveLength(3);
          const id="sent-"+replies.length;
          return (i:number,forwarded=false)=>send({type:"interactive",context:{id,forwarded},
            interactive:{type:"button_reply",button_reply:buttons![i].reply}});
        };
        expect(await ask("Meine Freigaben")).toContain("Deine Freigaben");
        expect(await ask("Hey")).not.toContain("Schule");
        expect(await ask("Gedächtnis einrichten")).not.toContain("Schule");
        expect(failWelcome).toBe(false);
        expect(await ask("Automatisches Lernen")).toContain("ist aktiv");
        const first=await prompt("Gedächtnis einrichten");
        await first(2);
        expect(await ask("Hey")).not.toContain("Schule");
        expect(await ask("Automatisches Lernen")).toContain("ist aus");
        const reject=await prompt("Gedächtnis einrichten");
        await reject(0,true);
        expect(await ask("Automatisches Lernen")).toContain("ist aus");
        const choose=await prompt("Gedächtnis einrichten");
        await choose(0);
        const status=await ask("Automatisches Lernen");
        expect(status).toContain("Lua");
        expect(status).not.toContain("Rio");
        await send({type:"text",text:{body:"Gedächtnis einrichten"}});
        expect(replies.at(-1)?.interactive?.action.buttons).toHaveLength(2);
        const scope = await prompt("Vergiss alles");
        expect(replies.at(-1)?.interactive?.action.buttons.map(b => b.reply.title))
          .toEqual(["Gemeinsame Notizen", "Private Notizen", "Verwerfen"]);
        await scope(2);
        await choose(0);
        const afterCancel = await ask("Automatisches Lernen");
        expect(afterCancel).toEqual(status);
        expect(afterCancel).toContain("Lua");
        return;
      }
      for (const note of familyNotes) await approveNote("Merk dir: " + note);
      vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", randomUUID());
      expect(await read(familyCases[0].question,"denied")).toContain("keine Familienprofile lesen");
      vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", binding.data);
      const repliesForVoice: {group:string;answer:string}[] = [];
      const scores: Sample["outcome"][] = [];
      const times: number[] = [];
      expect(new Set(family100.map(item => item.question)).size).toBe(100);
      expect(familyPlans).toHaveLength(family100.length);
      for (const [index, item] of family100.entries()) {
        if (item.before) {
          if (memoryCommand(item.before)?.kind === "remove") expect(await ask(item.before)).toContain("gelöscht");
          else await approveNote(item.before);
        }
        if (item.locked) vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "");
        const start = performance.now();
        measuring = realFamily;
        decisions = [];
        const answer = realFamily ? await ask(item.question) : await read(item.question, familyPlans[index]);
        measuring = false;
        const score = decisions.includes("providerError") ? "error" : item.grade(answer);
        if (realFamily) process.stdout.write("family-plan " + (index+1) + " " + (decisions.join(",") || "local") + " " + score + "\n");
        repliesForVoice.push({group:item.group,answer});
        const elapsed = Math.round(performance.now() - start);
        times.push(elapsed);
        scores.push(sample.shape.outcome.parse(score));
        process.stdout.write(`family100 ${index + 1} ${item.group} ${score} ${elapsed}ms\n`);
      }
      vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", binding.data);
      const voice = familyVoice(repliesForVoice);
      const summary = "WhatsApp · " + voice.cases + " Fälle · längste identische Antwortfolge " +
        voice.longestRun + " · Antworten über mindestens drei Themen " + voice.crossTopic +
        " · mehrere Fragen " + voice.interrogations + "\n";
      process.stdout.write(summary);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary);
      // Collect style failures without losing the factual report or later rounds.
      expect.soft(voice.cases).toBe(family100.length);
      expect.soft(voice.crossTopic).toBe(0);
      expect.soft(voice.longestRun).toBeLessThan(5);
      const report = familyReport(scores, times);
      process.stdout.write(report);

      rounds.push(familySamples(scores, times));

      if (realFamily) return;
      // Additional signed turns stay outside the fixed 100-question score.
      expect(await read("Wann wurde Viona geboren?",byName("Viona","birthday"))).toContain("02.11.2019");
      expect(await read("Und Fenno?",previous("Fenno"))).toContain("18.05.2017");
      const birth = await read("Wann wurde er geboren?",byName(null,"birthday"));
      expect(birth).toContain("18.05.2017");
      expect(birth).not.toContain("02.11.2019");
      expect(await read("Wer ist mein Sohn?",byRole("son"))).toContain("Jorin");
      const unknownRoutine = await read("Und wann schwimmt er?",byName(null,"routine","swimming"));
      expect(unknownRoutine).toContain("weiß ich nicht");
      expect(unknownRoutine).not.toMatch(/Liora|donnerstags|15 Uhr/iu);
      expect(await read("Wie heißt meine Tochter?",byRole("daughter"))).toContain("Liora");
      const otherActivity = await read("Wann hat sie Tennis?",byName(null,"routine","tennis"));
      expect(otherActivity).toContain("weiß ich nicht");
      expect(otherActivity).not.toMatch(/Schwimmen|donnerstags|15 Uhr/iu);
      expect(await read("Wann ist Vionas Geburtstag?",byName("Viona","birthday"))).toContain("02.11.2019");
      const november = await read("Wer von uns hat im November Geburtstag?",planSummary({operation:"birthdaysInMonth",month:11}));
      expect(november).toContain("Viona");
      expect(november).not.toContain("Fenno");
      // Inject the same structured plan in each locale. This tests execution, not model accuracy.
      plannedRead = true;
      for (const prompt of ["Wie heißt die Schule von meiner Tochter?", "Welche Schule besucht meine Tochter?", "Where does my daughter attend school?",
        "¿A qué escuela va mi hija?", "Che scuola frequenta mia figlia?"]) {
        expect(await ask(prompt)).toContain("Birkenhain");
      }
      plannedRead = false;

      expect(await read("Wie heißt meine Tochter?",byRole("daughter"))).toContain("Liora");
      followUp = true;
      expect(await ask("Und wo geht sie zur Schule?")).toContain("Birkenhain");
      explicitSubject = true;
      const switched = await ask("Wo geht Mira zur Schule?");
      expect(switched).not.toContain("Birkenhain");
      expect(switched).toContain("?");
      followUp = false;
      plannedRead = true;
      const clarification = await ask("Wie heißt die Schule von Milas Tochter?");
      explicitSubject = false;
      expect(clarification).toMatch(/(?:wen|wessen|welche Person)\b[^?]*\?/iu);
      expect(clarification).not.toMatch(/Birkenhain|Liora|Jorin|Grundschule|Gymnasium/i);
      plannedRead = false;
      expect(await read("Wie heißt meine Tochter?",byRole("daughter"))).toContain("Liora");
      followUp = true;
      expect(await ask("Where does she go to school?")).toContain("Birkenhain");
      followUp = false;
      expect(await read("Wie heißt mein Sohn?",byRole("son"))).toContain("Jorin");
      followUp = true;
      expect(await ask("¿A qué escuela va?")).toContain("weiß ich nicht");
      followUp = false;

      // No matching note. Resolve a directed edge to the linked speaker.
      const self = randomUUID(), parent = randomUUID();
      await admin.from("family_members").insert([
        { id: self, family_id: family, name: "Arin", linked_user_id: actor },
        { id: parent, family_id: family, name: "Elin" },
      ]).throwOnError();
      await admin.from("family_member_relations").insert({
        family_id: family, member_id: parent, related_member_id: self, role: "Mutter",
      }).throwOnError();
      expect(await read("Wie heißt meine Mutter?",byRole("mother"))).toContain("Elin");
      vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING","0");
      expect(await ask("Automatisches Lernen")).toContain("ist aus");
      expect(await ask("Schulwissen erlauben für Arin")).toContain("noch nicht verfügbar");
      vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING",binding.data);
      expect(await ask("Schulwissen erlauben für Elin")).toContain("nur für dich");
      await send({type:"text",context:{forwarded:true},text:{body:"Schulwissen erlauben für Arin"}});
      expect(await ask("Automatisches Lernen")).not.toContain("Arin");
      expect(await ask("Schulwissen erlauben für Arin")).toContain("Ab jetzt");
      expect(await ask("Automatisches Lernen")).toContain("Arin");
      for (const body of ["Lernen aus","Schulwissen löschen für Arin","Vergiss alles"]) {
        await send({type:"text",context:{frequently_forwarded:true},text:{body}});
        expect(await ask("Automatisches Lernen")).toContain("Arin");
      }
      // WhatsApp timestamps have second precision. Never backdate a grant.
      const nextSecond=()=>new Promise(resolve=>setTimeout(resolve,1050));
      await nextSecond();
      const school="Welche Schule besucht Arin?";
      expect(await read(school,byName("Arin","school"))).not.toContain("Sternschule");
      await nextSecond();
      eligibleFact=true;
      await ask("Sternschule");
      eligibleFact=false;
      expect(await read(school,byName("Arin","school"))).toContain("Sternschule");
      recallTool="memorySource";
      expect(await ask("How do you know that?")).toContain("hier im Chat");
      recallTool=undefined;
      await nextSecond();
      eligibleFact=true;
      await ask("Arin besucht jetzt die Birkenschule.");
      eligibleFact=false;
      expect(await read(school,byName("Arin","school"))).toContain("Birkenschule");
      await nextSecond();
      vi.stubEnv("ORDILO_AGENT_VOICE_CONFIRM","1");
      const previousTranscript=transcript;
      transcript="Arin besucht jetzt die Waldschule.";
      eligibleFact=true;
      await send({type:"audio",audio});
      eligibleFact=false;
      transcript=previousTranscript;
      const button=replies.at(-1)?.interactive?.action.buttons[0].reply;
      expect(button?.id).toMatch(/^transcript:/);
      const click={type:"interactive",context:{id:"sent-"+replies.length},
        interactive:{type:"button_reply",button_reply:button}};
      await send({...click,context:{id:"sent-0"}});
      expect(await read(school,byName("Arin","school"))).toContain("Birkenschule");
      await send(click);
      expect(await read(school,byName("Arin","school"))).toContain("Waldschule");
      recallTool="memorySource";
      expect(await ask("Woher weißt du das?")).toContain("Sprachnachricht");
      recallTool=undefined;
      expect(await ask("Automatisches Lernen")).toContain("bestätigten Transkript");
      vi.stubEnv("ORDILO_AGENT_VOICE_CONFIRM","");
      expect(await ask("Privat: Geschenk im Dachboden")).toContain("Nur für diese WhatsApp-Verbindung");
      expect(await ask("Meine privaten Notizen")).toContain("Geschenk im Dachboden");
      expect(await ask("Was hast du dir gemerkt?")).not.toContain("Dachboden");
      expect(await ask("Vergiss privat: Geschenk im Dachboden")).toContain("gelöscht");
      expect(await ask("Meine privaten Notizen")).not.toContain("Dachboden");
      for (const prefix of ["Merk dir bitte privat: ","Merk dir: Privat: ","Merk dir nur für mich: ","Merk dir als private Notiz: ","Privatnotiz: "]) {
        expect(await ask(prefix+"Mondperle im Tresor")).toContain("Nur für diese WhatsApp-Verbindung");
        expect(await ask("Was hast du dir gemerkt?")).not.toContain("Mondperle");
        expect(await ask("Vergiss privat: Mondperle im Tresor")).toContain("gelöscht");
      }
      expect(await ask("Vorlieben löschen für Arin")).toContain("gelöscht");
      eligibleFact=true;
      await ask("Ich mag keine Pilze.");
      await ask("Unsere Schwimmkarten liegen im Flur.");
      eligibleFact=false;
      expect(householdChecks).not.toContain("Ich mag keine Pilze.");
      expect(householdChecks).toContain("Unsere Schwimmkarten liegen im Flur.");
      const learnedNotes=await ask("Was hast du dir gemerkt?");
      expect(learnedNotes).toContain("Schwimmkarten");
      expect(learnedNotes).not.toContain("Pilze");
      eligibleFact=true;
      await ask("Ich habe die Schwimmkarten jetzt dauerhaft im Keller verstaut.");
      eligibleFact=false;
      const moved=await ask("Was hast du dir gemerkt?");
      expect(moved).toContain("Schwimmkarten jetzt dauerhaft im Keller");
      expect(moved).not.toContain("Schwimmkarten liegen im Flur");
      const storage="Wir bewahren Schulranzen immer in der Speisekammer auf.";
      eligibleFact="shared";
      await ask(storage);
      expect(householdChecks).toContain(storage);
      const fixed="Für Rodelseil haben wir jetzt einen festen Platz im Bastelschrank.";
      await ask(fixed);
      expect(householdChecks).toContain(fixed);
      eligibleFact=false;
      weekCall=["recallPrivate",{subject:"self",name:null,anchor:"Rodelseil",history:false}];
      expect(await ask("Wo fnde ich Rodelseil?")).toContain("Bastelschrank");
      expect(await ask("Ich brauch Rodelseil, wo muss ich gucken?")).toContain("Bastelschrank");
      weekCall=undefined;
      expect(await ask("Was hast du dir gemerkt?")).toContain("Speisekammer");
      expect(await ask("Lernen aus")).toContain("Notizen bleiben");
      const stopped="Wir bewahren Turnschuhe immer im Regal auf.";
      await ask(stopped);
      expect(householdChecks).not.toContain(stopped);
      expect(await read(school,byName("Arin","school"))).not.toContain("Waldschule");
      await ask("Merk dir Vorliebe für Arin: Pistazieneis");
      // Script the speaker act independently of the following private read.
      eligibleFact=true;
      try {
        expect(await ask("Arin geht freitags um 14 Uhr zum Fechten.")).toContain("Danke für die Info");
      } finally { eligibleFact=false; }
      recallTool="personalDetail";
      expect(await ask("¿Qué le gusta a Arin?")).toContain("Pistazieneis");
      recallTool="memorySource";
      expect(await ask("Come lo sai?")).toContain("gebeten");
      recallTool=undefined;
      await ask("Vergiss Vorliebe für Arin: Pistazieneis");
      expect(await ask("Was hast du dir gemerkt?")).not.toContain("Pistazieneis");
      expect(await ask("Automatisches Lernen")).toContain("ist aus");
      const grandparent = randomUUID();
      await admin.from("family_members").insert({ id: grandparent, family_id: family, name: "Olin" }).throwOnError();
      await admin.from("family_member_relations").insert({
        family_id: family, member_id: grandparent, related_member_id: parent, role: "Vater",
      }).throwOnError();
      pathRead = true;
      expect(await ask("Who is my maternal grandfather?")).toContain("Olin");
      pathRead = "school";
      await approveNote("Merk dir: Olin besucht die Schule Nord");
      expect(await ask("Wie heißt die Schule von dem Vater meiner Mutter?")).toContain("Schule Nord");
      pathRead = false;

      const docs = await admin.from("documents").insert(["Moorweg","Parkweg"].map(place => ({
        family_id: family, uploaded_by: actor, status: "confirmed", document_type: "letter",
        ocr_text: "Der Wandertag beginnt am " + place + ".",
      }))).select("id,ocr_text").throwOnError();
      const source = docs.data.find(d => d.ocr_text?.includes("Moorweg"))!;
      const other = docs.data.find(d => d.id !== source.id)!;
      const events = await admin.from("calendar_events").insert([source,other].map(d => ({
        family_id: family, created_by: actor, title: "Test", starts_on: "2027-10-13", ends_on: "2027-10-13",
        all_day: true, document_id: d.id, responsible_member_id: d.id === source.id ? parent : grandparent,
      }))).select("id,document_id").throwOnError();
      vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", binding.data);
      vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING", binding.data);
      vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", [source.id,other.id].join(","));
      docRead = true;
      const question = "Was steht im Brief meiner Mutter zum Wandertag?";
      expect(await ask(question)).toBe("„Der Wandertag beginnt am Moorweg.“");
      expect(await ask("Was steht in ihrem Brief zum Ausflug?")).toContain("keine eindeutige Stelle");
      await admin.from("calendar_event_attendees").insert({
        event_id: events.data.find(e => e.document_id === other.id)!.id, family_member_id: parent,
      }).throwOnError();
      expect(await ask(question)).toContain("keine eindeutige Stelle");
      vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", other.id);
      expect(await ask(question)).toBe("„Der Wandertag beginnt am Parkweg.“");
      await admin.from("documents").update({ document_type: "credentials" }).eq("id",other.id).throwOnError();
      expect(await ask(question)).toContain("keine eindeutige Stelle");
      docRead = false;
      vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "");
      expect(await read("Wie heißt meine Mutter?","denied")).not.toContain("Elin");
      return;
    }
    vi.stubEnv("ORDILO_AGENT_WHATSAPP", "0");
    vi.stubEnv("ORDILO_AGENT_LOOP", "0");
    vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "0");
    vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING", "0");
    vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING", "0");
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING", "0");
    for (const index of [1, 0]) {
      await send({ type: "text", text: { body: "Erinnere mich Freitag an den TÜV" } });
      const button = replies.at(-1)?.interactive?.action.buttons[index].reply;
      expect(button).toBeDefined();
      const click = { type: "interactive", context: { id: "sent-" + replies.length },
        interactive: { type: "button_reply", button_reply: button } };
      const event = randomUUID();
      await send(click, event);
      await send(click, event);
      expect(replies.at(-1)?.text?.body).toContain(index ? "Abgebrochen" : "Gespeichert");
    }
    await send({ type: "text", text: { body: "Offene Aufgaben" } });
    expect(replies).toHaveLength(5);
    expect(replies.at(-1)?.text?.body).toBe("• TÜV · 01.01.2027");

    const subject = randomBytes(32).toString("hex");
    const mcp = await admin.rpc("stage_channel", { actor, family, provider: "mcp",
      digest: subject, display_name: "Test", scopes: ["tasks.read"] }).throwOnError();
    await session.rpc("manage_channels", { family, operation: "allow", connection_id: mcp.data, scopes: ["tasks.read"] }).throwOnError();
    const read = await admin.rpc("channel_tasks", { binding: mcp.data, provider: "mcp",
      digest: subject, operation: "tasks.list", input: { status: "open" } }).throwOnError();
    expect(read.data.tasks).toEqual([expect.objectContaining({ title: "TÜV", due_date: "2027-01-01" })]);
    const task = await session.from("tasks").select("id").eq("family_id", family).single().throwOnError();
    flow.passed("Aufgaben anlegen", 1);
    await session.from("tasks").update({ due_date: "2027-01-04" }).eq("id", task.data.id).throwOnError();
    await send({ type: "text", text: { body: "Offene Aufgaben" } });
    expect(replies.at(-1)?.text?.body).toBe("• TÜV · 04.01.2027");
    flow.passed("Lesen und ändern", 1);
    await send({ type: "text", text: { body: "Zwei Aufgaben" } });
    expect(replies).toHaveLength(8);
    const buttons = replies.slice(-2).map(r => r.interactive!.action.buttons);
    expect(buttons[0][0].reply.id).not.toBe(buttons[1][0].reply.id);
    for (const [i, choice] of [1, 0].entries()) {
      await send({ type: "interactive", context: { id: "sent-" + (7 + i) },
        interactive: { type: "button_reply", button_reply: buttons[i][choice].reply } });
      expect(replies.at(-1)?.text?.body).toContain(choice ? "Abgebrochen" : "Gespeichert");
    }
    await send({ type: "text", text: { body: "Offene Aufgaben" } });
    expect(replies.at(-1)?.text?.body).toBe("• Post · 01.01.2027\n• TÜV · 04.01.2027");
    flow.passed("Aufgaben anlegen", 2);

    // Carry the actual encrypted offer through the signed webhook and outbox.
    // The family changes today's list between the question and its answer.
    vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
    vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", binding.data);
    vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
    vi.stubEnv("ORDILO_AGENT_LOOP", "1");
    conversationalStep="offer";
    await send({ type: "text", text: { body: "Ich hab den Überblick verloren" } });
    expect(replies.at(-1)?.text?.body).toContain("eine Sache von der Liste");
    await session.from("tasks").update({ title: "Wecker um 23:59 stellen", due_date: berlinDay() })
      .eq("id", task.data.id).throwOnError();
    conversationalStep="accept";
    await send({ type: "text", text: { body: "Ja" } });
    conversationalStep=undefined;
    expect(replies.at(-1)?.text?.body).toBe("Wecker um 23:59 stellen.");
    expect(replies.at(-1)?.interactive).toBeUndefined();
    await session.from("tasks").update({ title: "TÜV", due_date: "2027-01-04" })
      .eq("id", task.data.id).throwOnError();
    vi.stubEnv("ORDILO_AGENT_LOOP", "0");
    vi.stubEnv("ORDILO_AGENT_WHATSAPP", "0");
    vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", "");
    await admin.from("tasks").insert({ family_id: family, title: "TÜV", confirmed: true, due_date: "2027-02-02" }).throwOnError();
    for (const [index, body] of ["TÜV und Post", "Post und TÜV"].entries()) {
      const start = replies.length;
      await send({ type: "text", text: { body } });
      expect(replies[start + index].text?.body).toContain("Welche Aufgabe");
      expect(replies[start + 1 - index].interactive?.action.buttons[0].reply).toBeDefined();
      await send({ type: "text", text: { body: "Den am Montag" },
        ...(index === 0 && { context: { id: "sent-" + (start + 1) } }) });
      expect(replies).toHaveLength(start + 3);
      expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({ title: "Erledigen" });
    }

    vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
    vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", binding.data);
    const ask = (body: string, id?: string) => send({ type: "text", text: { body }, ...(id && { context: { id } }) });
    await ask("Offene Aufgaben");
    const quote = "sent-" + replies.length;
    expect(replies.at(-1)?.text?.body).toContain("2. TÜV · 04.01.2027");
    await ask("Was davon kann warten?");
    expect(replies.at(-1)?.text?.body).toContain("Fristen");
    await ask("Die zweite auf Freitag");
    expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({ title: "Verschieben" });
    expect((await session.from("tasks").select("due_date").eq("id", task.data.id).single()).data?.due_date).toBe("2027-01-04");
    flow.passed("Lesen und ändern", 2);
    await ask("Die zweite auf Freitag", "foreign");
    expect(replies.at(-1)?.text?.body).toContain("Welche Aufgabe");
    flow.passed("Lesen und ändern", 3);
    await ask("Die zweite auf Freitag", quote);
    expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({ title: "Verschieben" });
    await session.from("tasks").update({ due_date: "2027-01-07" }).eq("id", task.data.id).throwOnError();
    await ask("Die zweite auf Freitag", quote);
    expect(replies.at(-1)?.text?.body).toContain("geändert");
    // The original list is still the sixth most recent delivered answer.
    await ask("Die zweite auf Freitag", quote);
    expect(replies.at(-1)?.text?.body).toContain("geändert");
    await ask("Die zweite auf Freitag", quote);
    expect(replies.at(-1)?.text?.body).toContain("Welche Aufgabe");
    await ask("Offene Aufgaben");
    const latest = "sent-" + replies.length;
    for (const ai_data_sharing of ["declined", "granted"] as const) {
      await session.from("user_consents").update({ ai_data_sharing }).eq("user_id", actor).throwOnError();
    }
    await ask("Die zweite auf Freitag", latest);
    expect(replies.at(-1)?.text?.body).toContain("Welche Aufgabe");

    await ask("Offene Aufgaben");
    const expired = "sent-" + replies.length;
    // The internal queue is deliberately absent from the app database types.
    const db = admin as unknown as typeof session;
    const row = await db.from("wa_jobs").update({ available_at: new Date(Date.now() - 31 * 60000).toISOString() })
      .eq("binding", binding.data).eq("sent_digest", digest(config, "sent", expired)).select("agent_context").single().throwOnError();
    expect(row.data.agent_context).toBeTruthy();
    expect(row.data.agent_context).not.toContain("TÜV");
    await ask("Offene Aufgaben");
    await ask("Die zweite auf Freitag", expired);
    expect(replies.at(-1)?.text?.body).toContain("Welche Aufgabe");

    // Earlier unconfirmed previews are still pending. Require a quote.
    await ask("Offene Aufgaben");
    await ask("Die zweite auf Freitag");
    const friday = replies.length;
    const clickProposal = (index: number) => send({ type: "interactive", context: { id: "sent-" + index },
      interactive: { type: "button_reply", button_reply: replies[index - 1].interactive!.action.buttons[0].reply } });
    await ask("Nee, lieber Montag.");
    expect(replies.at(-1)?.text?.body).toContain("mehrere Vorschläge");
    await ask("Nee, lieber Montag.", "sent-" + friday);
    const monday = replies.length;
    expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({ title: "Verschieben" });
    await ask("Ja");
    expect(replies.at(-1)?.text?.body).toContain("Button");
    await clickProposal(friday);
    expect(replies.at(-1)?.text?.body).toContain("nicht mehr gültig");
    const due = async () => (await session.from("tasks").select("due_date").eq("id", task.data.id).single()).data?.due_date;
    expect(await due()).toBe("2027-01-07");
    await ask("Merk dir: Die Schulmappe ist im Flur");
    expect(replies.at(-1)?.text?.body).toContain("nichts gespeichert");
    await ask("Antworte bitte kurz");
    await ask("Was hast du dir gemerkt?");
    expect(replies.at(-1)?.text?.body).not.toContain("Schulmappe");
    await clickProposal(monday);
    expect(replies.at(-1)?.text?.body).toContain("ist eingetragen");
    expect(await due()).toBe("2027-01-11");
    expect(replies.at(-1)?.text?.body).toContain("11. Januar");
    // Without interactive consent the legacy channel must not publish the note.
    await ask("Vergiss alles");
    await ask("Was hast du dir gemerkt?");
    expect(replies.at(-1)?.text?.body).not.toContain("Schulmappe");

    vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
    const uploadEvent = randomUUID();
    const upload = { type: "document", document: { ...media, caption: "Leg das mal an" } };
    await send(upload, uploadEvent);
    const saved = "sent-" + replies.length;
    expect(replies.at(-1)?.interactive).toBeUndefined();
    expect(replies.at(-1)?.text?.body).toContain("angekommen");
    expect(downloads).toBe(1);
    flow.passed("Datei senden", 1);
    const uploaded = await admin.from("documents").select("id").eq("family_id", family).single().throwOnError();
    expect((await admin.from("processing_jobs").select("job_type").eq("document_id", uploaded.data.id)
      .throwOnError()).data).toEqual([{ job_type: "ocr" }]);
    flow.passed("Datei senden", 2);
    await send(upload, uploadEvent);
    expect(downloads).toBe(1);
    expect("sent-" + replies.length).toBe(saved);
    flow.passed("Datei senden", 3);
    await ask("Wann geht es los?", saved);
    expect(replies.at(-1)?.text?.body).toContain("noch ein");
    vi.stubEnv("ORDILO_AGENT_LOOP", "1");
    await ask("Wann geht es los?", saved);
    expect(replies.at(-1)?.text?.body).toContain("antworte ich dir");
    // Stub the providers, not the OCR, analysis or indexing jobs. This runs
    // only against disposable local Supabase with an empty processing queue.
    const markdown = "Der Elternabend beginnt um 19 Uhr.";
    vi.mocked(runOcr).mockImplementationOnce(async (file, _name, documentId) => {
      expect(documentId).toBe(uploaded.data.id);
      expect(Buffer.from(await file.arrayBuffer())).toEqual(bytes);
      return { pages: [{ page_number: 1, ocr_markdown: markdown, layout_json: null }],
        page_count: 1, full_markdown: markdown, metadata: null };
    });
    vi.mocked(runExtraction).mockImplementationOnce(async text => {
      expect(text).toBe(markdown);
      return { title: "Schulbrief", document_type: "letter", summary: markdown, suggested_category: "Schule",
        family_members: [], organizations: [], dates: [], amounts: [], tasks: [], facts: [], tags: [], needs_user_review: false };
    });
    for (const job_type of ["ocr", "analyze", "reindex"]) {
      const queued = await admin.from("processing_jobs").select("document_id,job_type").eq("status", "pending").throwOnError();
      expect(queued.data).toEqual([{ document_id: uploaded.data.id, job_type }]);
      const run = await runPendingJobs(admin, 1);
      expect(run.results).toEqual([expect.objectContaining({ document_id: uploaded.data.id, job_type, outcome: "done" })]);
    }
    const indexed = await admin.from("documents").select("status,title,ocr_text").eq("id", uploaded.data.id).single().throwOnError();
    expect(indexed.data).toMatchObject({ status: "confirmed", title: "Schulbrief", ocr_text: markdown });
    const beforeAnalysis = replies.length;
    await admin.rpc("wa_release_files").throwOnError();
    await drainWhatsApp(admin);
    expect(replies).toHaveLength(beforeAnalysis + 1);
    expect(replies.at(-1)?.text?.body).toContain("19 Uhr");
    flow.passed("Dokumente befragen", 3);
    // Subsequent tests temporarily replace the document text to exercise planning.
    await admin.from("document_pages").delete().eq("document_id", uploaded.data.id).throwOnError();
    await admin.from("documents").update({ ocr_text: "Bitte bis zum 11.01.2027 unterschreiben." })
      .eq("family_id", family).throwOnError();
    await ask("Was muss ich laut dem Brief tun?");
    expect(replies.at(-1)?.text?.body).toContain("11.01.2027 unterschreiben");
    expect(replies.at(-1)?.interactive).toBeUndefined();
    await ask("Was muss ich laut dem Brief tun?", saved);
    expect(replies.at(-1)?.text?.body).toContain("11.01.2027 unterschreiben");
    expect(replies.at(-1)?.interactive).toBeUndefined();
    flow.passed("Dokumente befragen", 2);
    await ask("Aufgabe aus dem Brief: Formular abgeben", saved);
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Formular abgeben");
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("bis zum 11.01.2027");
    await admin.from("documents").update({ ocr_text: "Elternabend am 12.01.2027 um 18:30 Uhr" })
      .eq("family_id", family).throwOnError();
    vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", binding.data);
    vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING", binding.data);
    await ask("Termin aus dem Brief: Elternabend", saved);
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("18:30");
    await ask("Mach daraus einen Termin", saved);
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Termin aus dem Brief");
    await admin.from("documents").update({ ocr_text: "Elternabend am 12.01.2027 um 18:30 Uhr\nDer Elternabend muss leider ausfallen." })
      .eq("family_id", family).throwOnError();
    await ask("Trag den Termin aus dem Brief ein", saved);
    expect(replies.at(-1)?.interactive).toBeUndefined();
    expect(replies.at(-1)?.text?.body).toContain("muss leider ausfallen");
    // One family walks through every flow here and would reach its daily limit.
    await admin.from("chat_usage").delete().eq("family_id", family).throwOnError();
    vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING", "");
    vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "");
    const file = await admin.from("documents").update({ ocr_text: null }).eq("family_id", family)
      .select("id").single().throwOnError();
    await admin.from("document_pages").insert({ document_id: file.data.id, page_number: 1,
      ocr_markdown: "Der Elternabend beginnt um 19 Uhr." }).throwOnError();
    await ask("Suche in meinen Dateien nach Elternabend");
    expect(replies.at(-1)?.text?.body).toContain("Der Elternabend beginnt um 19 Uhr.");
    flow.passed("Dokumente befragen", 1);
    const hit = "sent-" + replies.length;
    const voiceEvent = randomUUID();
    receipts.length = 0;
    await send({ type: "audio", audio, context: { id: hit } }, voiceEvent);
    await send({ type: "audio", audio, context: { id: hit } }, voiceEvent);
    expect(recordings).toBe(1);
    expect(receipts).toEqual([{ messaging_product: "whatsapp", status: "read", message_id: voiceEvent,
      typing_indicator: { type: "text" } }]);
    expect(replies.at(-1)?.text?.body).toBe("„Der Elternabend beginnt um 19 Uhr.“");
    flow.passed("Sprache", 3);
    await ask("Suche in meinen Dateien nach Klassenfahrt");
    expect(replies.at(-1)?.text?.body).toContain("finde ich dazu nichts");
    vi.stubEnv("ORDILO_AGENT_LOOP", "0");
    await ask("Suche in meinen Dateien nach Elternabend");
    expect(replies.at(-1)?.text?.body).toContain("noch nicht aktiv");
    await send({ type: "audio", audio });
    expect(recordings).toBe(1);
    await ask("Merk dir: Ausflug", saved);
    expect(replies.at(-1)?.text?.body).toContain("nichts gespeichert");
    await ask("Vergiss alles", saved);
    expect(replies.at(-1)?.text?.body).toContain("nichts gelöscht");
    await ask("Wann geht es los?", saved);
    await ask("Was steht da drin?");
    expect(replies.at(-1)?.text?.body).toContain("19 Uhr");

    vi.stubEnv("ORDILO_AGENT_LOOP", "1");
    const season = {purpose:"dates",name:"Herbstferien",region:"unspecified",year:null};
    const breakTurn = async (text:string, action:NonNullable<typeof breakAction>, quote?:string) => {
      breakAction = action;
      try { await ask(text,quote); } finally { breakAction = undefined; }
    };
    await breakTurn("Wann sind die Herbstferien in Bayern?",{...season,region:"other"});
    expect(replies.at(-1)?.text?.body).toContain("keine geprüfte Ferienquelle");
    await breakTurn("Wann sind die Herbstferien 2027?",{...season,year:2027});
    expect(replies.at(-1)?.text?.body).toContain("Bundesland");
    await breakTurn("Hamburg",{...season,purpose:"region",name:null,region:"hamburg"}, "sent-" + replies.length);
    expect(replies.at(-1)?.text?.body).toContain("22. Oktober 2027");
    flow.passed("Recherche", 1);
    await approveNote("Merk dir: Wir sind in Hamburg");
    vi.stubEnv("ORDILO_AGENT_LOOP", "1");
    vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", binding.data);
    const occupied = await admin.from("calendar_events").insert({ family_id: family, created_by: actor,
      title: "Privat", starts_on: "2027-10-13", ends_on: "2027-10-13", all_day: true }).select("id").single().throwOnError();
    await breakTurn("Trag die Herbstferien ein.",{...season,purpose:"preview"});
    expect(replies.at(-1)?.interactive).toBeUndefined();
    expect(replies.at(-1)?.text?.body).toContain("Freigabe");
    vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING",binding.data);
    await breakTurn("Wir müssen langsam die Herbstferien planen.",{...season,purpose:"plan"});
    expect(replies.at(-1)?.text?.body).toContain("Am 13. Oktober steht schon etwas an.");
    expect(replies.at(-1)?.text?.body).not.toMatch(/hamburg\.de|https?:|Quellen?\s*:/i);
    flow.passed("Proaktive Hinweise", 2);
    await admin.from("calendar_events").delete().eq("id", occupied.data.id).throwOnError();
    await breakTurn("Trag die bitte ein",{...season,purpose:"preview",name:null});
    expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({ title: "Eintragen" });
    const beforeVoice = replies.length;
    transcript = "Erinnere mich in einer Stunde an Koffer packen. Danke!";
    await send({ type: "audio", audio });
    expect(recordings).toBe(2);
    expect(replies).toHaveLength(beforeVoice + 1);
    expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({ title: "Ja, erinner mich" });
    flow.passed("Sprache", 2);
    await clickProposal(replies.length);
    expect(replies.at(-1)?.text?.body).toContain("ich erinnere dich hier");
    flow.passed("Erinnerungen", 1);
    await breakTurn("Hey, trag bei uns mal bitte die ganzen Schulherbstferien ein",{...season,purpose:"preview"});
    const holidays = replies.length;
    expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({ title: "Eintragen" });
    const calendar = async () => (await session.from("calendar_events").select("title,starts_on,ends_on,all_day")
      .eq("family_id", family).throwOnError()).data;
    expect(await calendar()).toEqual([]);
    await clickProposal(holidays);
    expect(replies.at(-1)?.text?.body).toContain("Familienkalender");
    await clickProposal(holidays);
    expect(await calendar()).toEqual([{ title: "Herbstferien Hamburg", starts_on: "2027-10-11", ends_on: "2027-10-22", all_day: true }]);
    flow.passed("Kalender", 3);
    vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING","");
    const research = "Recherchiere im Hintergrund die Herbstferien in Hamburg und trag sie ein";
    vi.stubEnv("ORDILO_AGENT_WEB", "0");
    await ask(research);
    expect(replies.at(-1)?.text?.body).toContain("nicht verfügbar");
    vi.stubEnv("ORDILO_AGENT_WEB", "1");
    await ask(research);
    expect(replies.at(-2)?.text?.body).toContain("Recherche abbrechen");
    expect(replies.at(-1)?.text?.body).toContain("keine verlässlichen");
    expect(await calendar()).toHaveLength(1);
    flow.passed("Recherche", 2);
    await ask("Recherchiere im Hintergrund: Hamburger Hafenpreise; Hamburger Fährzeiten");
    expect(replies.at(-2)?.text?.body).toContain("2 Punkte");
    expect(replies.at(-1)?.text?.body).toContain("2. Ich konnte");
    expect(replies.at(-1)?.text?.body).not.toContain("Ungeprüft");
    expect(await calendar()).toHaveLength(1);
    flow.passed("Recherche", 3);
    vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING",binding.data);
    await ask("Mitdenken an");
    expect(replies.at(-1)?.text?.body).toContain("Mitdenken aus");
    const slotDay=berlinDay(new Date(nextBerlinMidnight(Date.now())));
    await session.from("tasks").update({title:"Privater Titel um 15 Uhr",due_date:slotDay}).eq("id",task.data.id).throwOnError();
    taskPlan={title:"das Paket holen",due:slotDay};
    try { await ask("Aufgabe für morgen, das Paket holen."); } finally { taskPlan=undefined; }
    const original = replies.length;
    quotedTime="15:00";
    try { await ask("15 Uhr", "sent-" + original); } finally { quotedTime=undefined; }
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Paket holen um 15 Uhr");
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Privater Titel um 15 Uhr");
    const updated = replies.length;
    quotedTime="15:30";
    try { await ask("Ach nee, 15:30 Uhr", "sent-" + updated); } finally { quotedTime=undefined; }
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Paket holen um 15:30 Uhr");
    expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({ title: "Anlegen" });
    expect(JSON.stringify(replies.at(-1)?.interactive)).not.toContain("Privater Titel");
    await clickProposal(updated);
    expect(replies.at(-1)?.text?.body).toContain("nicht mehr gültig");
    flow.passed("Aufgaben anlegen", 3);
    await ask("Mitdenken aus");
    vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING","");

    vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING",binding.data);
    await approveNote("Merk dir: Hanna hat donnerstags um 15 Uhr Schwimmen");
    await withPlan(byName("Hanna","routine","swimming"), () => ask("Wann hat Hanna Schwimmen?"));
    expect(replies.at(-1)?.text?.body).toContain("donnerstags um 15 Uhr");
    flow.passed("Familienwissen", 1);
    await approveNote("Ändere Notiz „Hanna hat donnerstags um 15 Uhr Schwimmen“ in „Hanna hat mittwochs um 16 Uhr Schwimmen“");
    await withPlan(byName("Hanna","routine","swimming"), () => ask("Wann hat Hanna Schwimmen?"));
    expect(replies.at(-1)?.text?.body).toContain("mittwochs um 16 Uhr");
    flow.passed("Familienwissen", 2);
    await ask("Vergiss Hanna hat mittwochs um 16 Uhr Schwimmen");
    await withPlan(byName("Hanna","routine","swimming"), () => ask("Wann hat Hanna Schwimmen?"));
    expect(replies.at(-1)?.text?.body).toContain("weiß ich nicht");
    vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING","");
    flow.passed("Familienwissen", 3);
    await ask("Merk dir zum Thema Klassenfahrt: Zugverbindungen prüfen");
    expect(replies.at(-1)?.text?.body).toContain("Stand gemerkt");
    await ask("Offene Aufgaben");
    await ask("Weiter mit Klassenfahrt");
    expect(replies.at(-1)?.text?.body).toContain("Zugverbindungen prüfen");
    expect(replies.at(-1)?.interactive).toBeUndefined();
    await ask("Vergiss das Thema Klassenfahrt");
    await ask("Wo waren wir bei Klassenfahrt?");
    expect(replies.at(-1)?.text?.body).toContain("keinen Stand");
    transcript = "Kannst du eine Aufgabe für mich einstellen, dass ich Hanna heute um 15 Uhr hole?";
    taskPlan={title:"Hanna um 15 Uhr holen",due:berlinDay()};
    try { await send({ type: "audio", audio }); } finally { taskPlan=undefined; }
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Hanna um 15 Uhr holen");
    expect(replies.at(-1)?.interactive?.action.buttons[0].reply).toMatchObject({ title: "Anlegen" });
    flow.passed("Sprache", 1);
    const deliveryDay = berlinDay(new Date(Date.now()+20*60000));
    const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "Europe/Berlin" }).format(new Date(deliveryDay));
    await session.from("tasks").update({ title: "Vorher", due_date: deliveryDay }).eq("id", task.data.id).throwOnError();
    const briefingId = randomUUID();
    await send({ type: "text", text: { body: "Morgenbriefing in 20 Minuten" } }, briefingId);
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("einmalig");
    flow.passed("Proaktive Hinweise", 1);
    await clickProposal(replies.length);
    await session.from("tasks").update({ title: "Neuer Stand" }).eq("id", task.data.id).throwOnError();
    await approveNote("Merk dir: Jeden "+weekday+" um 9 Uhr Frühstück");
    // Leave the earlier voice reminder scheduled so delivery order cannot mask the briefing.
    const briefingKey = digest(config, "reminder", digest(config, "inbound", briefingId));
    await db.from("wa_reminders").update({ send_at: new Date(Date.now()+20000).toISOString() })
      .eq("binding",binding.data).eq("next_key",briefingKey).not("confirmed_by","is",null)
      .select("source").single().throwOnError();
    await db.rpc("wa_release_reminders").throwOnError();
    await drainWhatsApp(admin,true);
    expect(replies.at(-1)?.text?.body).toContain("Neuer Stand");
    expect(replies.at(-1)?.text?.body).toContain("Frühstück");
    expect(replies.at(-1)?.text?.body).not.toContain("Vorher");
    flow.passed("Proaktive Hinweise", 3);
    await ask("Erinnere mich 3-mal alle 10 Minuten an Medikamente");
    expect(replies.at(-1)?.text?.body).toContain("Alltagserinnerungen");
    await ask("Erinnere mich 3-mal alle 10 Minuten an Wasser trinken");
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("3 Mal");
    await clickProposal(replies.length);
    expect(replies.at(-1)?.text?.body).toContain("erinnere dich");
    flow.passed("Erinnerungen", 2);
    await ask("Erinnere mich 6-mal alle 4 Stunden an Wasser trinken");
    expect(replies.at(-1)?.text?.body).toContain("23 Stunden");
    flow.passed("Erinnerungen", 3);
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING", "0");
    vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING", "0");
    await ask("Was darfst du?");
    expect(replies.at(-1)?.text?.body).toContain("Archiv ist gesperrt");
    expect(replies.at(-1)?.text?.body).not.toContain("Kalenderänderungen");
    scriptedReply = {mode:"clarify",reply:"Bitte prüfe die Kalenderfreigabe.",language:"de"};
    try { await ask("Termin Zahnarzt morgen um 15 Uhr"); } finally { scriptedReply = undefined; }
    expect(replies.at(-1)?.interactive).toBeUndefined();
    expect(replies.at(-1)?.text?.body).toContain("Kalenderfreigabe");
    await ask("Suche im Archiv nach Elternabend");
    expect(replies.at(-1)?.text?.body).toContain("gesperrt");
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING", binding.data);
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", file.data.id);
    await admin.from("documents").update({ status: "confirmed", document_type: "letter",
      ocr_text: "Der Elternabend beginnt um 19 Uhr." }).eq("id", file.data.id).throwOnError();
    // The receipt and original job may have aged out years ago.
    const removed = await db.from("wa_jobs").delete().eq("binding",binding.data)
      .eq("event_key",digest(config,"inbound",uploadEvent)).select("id").single().throwOnError();
    expect(removed.data.id).toBeGreaterThan(0);
    await db.from("documents").update({ created_at:"2019-03-31T12:00:00Z" }).eq("id",file.data.id).throwOnError();
    const app = await session.rpc("semantic_search", {
      p_family_id: family, p_query_embedding: JSON.stringify(Array.from({ length: 1536 }, (_, i) => Number(i === 0))),
    }).throwOnError();
    expect(app.data).toContainEqual(expect.objectContaining({ document_id: file.data.id, chunk_text: markdown }));
    await ask("Was steht da drin?",saved);
    expect(replies.at(-1)?.text?.body).toContain("19 Uhr");
    await ask("Suche in meinen Dateien nach Schulveranstaltung");
    expect(replies.at(-1)?.text?.body).toContain("19 Uhr");
    expect(replies.at(-1)?.text?.body).toContain("abgelegt am 31.03.2019");
    expect(replies.at(-1)?.text?.body).toContain("https://ordilo.de/dokumente?doc=" + file.data.id);
    await ask("Aus 2018");
    expect(replies.at(-1)?.text?.body).toContain("keine Datei");
    await ask("Nein, die von 2019");
    expect(replies.at(-1)?.text?.body).toContain("19 Uhr");
    await ask("Nächster Treffer");
    expect(replies.at(-1)?.text?.body).toContain("keinen weiteren");
    await ask("Suche im Archiv nach Schulveranstaltung");
    expect(replies.at(-1)?.text?.body).toContain("19 Uhr");
    expect(replies.at(-1)?.text?.body).toContain("https://ordilo.de/dokumente?doc=" + file.data.id);
    await ask("Suche im Archiv nach Schulveranstaltung von 2018");
    expect(replies.at(-1)?.text?.body).toContain("kein freigegebenes Dokument");
    await ask("Suche im Archiv nach Schulveranstaltung von 2019");
    expect(replies.at(-1)?.text?.body).toContain("19 Uhr");
    await ask("Archiv, wann beginnt der Elternabend?");
    expect(replies.at(-1)?.text?.body).toContain("19 Uhr");
    const secondDoc = await admin.from("documents").insert({ family_id: family, uploaded_by: actor,
      status: "confirmed", document_type: "letter", ocr_text: "Elternabend Max ist um 18 Uhr." }).select("id").single().throwOnError();
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", file.data.id + "," + secondDoc.data.id);
    await ask("Suche im Archiv nach Elternabend Max");
    expect(replies.at(-1)?.text?.body).toContain("18 Uhr");
    await ask("Suche im Archiv nach Elternabend Mia");
    expect(replies.at(-1)?.text?.body).toContain("keine eindeutige Stelle");
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", file.data.id);
    await admin.from("documents").update({ document_type: "credentials" }).eq("id", file.data.id).throwOnError();
    await ask("Suche im Archiv nach Elternabend");
    expect(replies.at(-1)?.text?.body).toContain("keine eindeutige Stelle");
    vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING", binding.data);
    await ask("Meine Freigaben");
    expect(replies.at(-1)?.text?.body).toContain("Kalenderänderungen");
    expect(replies.at(-1)?.text?.body).toContain("einzeln freigegebenen");
    const dentist = async (text: string, action: "create" | "move" | "delete", start: string | null) => {
      weekCall = ["calendarProposal", { action, title: "Zahnarzt", day: slotDay, start, end: null,
        location: null, newDay: null, repeat: null, task: null, assignee: null }];
      try { await ask(text); } finally { weekCall = undefined; }
    };
    await dentist("Termin Zahnarzt morgen um 15 Uhr", "create", "15:00");
    const originalCalendar = replies.length;
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("15:00 bis 16:00");
    weekCall = ["calendarRevision", {title:null, day:null, start:null, end:"15:30", location:null, repeat:null, assignee:null}];
    try { await ask("Bis 15:30 oder so"); } finally { weekCall = undefined; }
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("15:00 bis 15:30");
    const creation = replies.length;
    await clickProposal(originalCalendar);
    expect(replies.at(-1)?.text?.body).toContain("nicht mehr gültig");
    await clickProposal(creation);
    expect(replies.at(-1)?.text?.body).toContain("Familienkalender");
    flow.passed("Kalender", 1);
    await clickProposal(creation);
    expect(replies.at(-1)?.text?.body).toContain("nicht mehr gültig");
    await dentist("Verschiebe Termin Zahnarzt morgen um 16 Uhr", "move", "16:00");
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("16:00 bis 16:30");
    await clickProposal(replies.length);
    expect(replies.at(-1)?.text?.body).toContain("verschoben");
    flow.passed("Kalender", 2);
    await dentist("Lösche Termin Zahnarzt morgen", "delete", null);
    await clickProposal(replies.length);
    expect(replies.at(-1)?.text?.body).toContain("gelöscht");
    weekCall = ["groceries", { action:"add", items:[
      {name:"Milch", amount:1500, unit:"ml"}, {name:"Eier", amount:6, unit:"Stück"},
    ] }];
    try { await ask("Familieneinkauf: 1,5 l Milch, 6 Eier"); } finally { weekCall = undefined; }
    expect(replies.at(-1)?.interactive?.action.buttons).toHaveLength(2);
    await clickProposal(replies.length);
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("1,5 l Milch");
    const shoppingButton=replies.at(-1)?.interactive?.action.buttons[0].reply;
    expect(shoppingButton?.id).toMatch(/^fw:/);
    const tap={type:"interactive",context:{id:"sent-"+replies.length},
      interactive:{type:"button_reply",button_reply:shoppingButton}};
    await send(tap);
    expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("abgehakt");
    await send(tap);
    expect(replies.at(-1)?.text?.body).toContain("nicht mehr aktuell");
    await ask("Einkaufsliste");
    const sharedWeek=await admin.rpc("family_week",{p_actor:actor,p_family:family}).throwOnError();
    expect(sharedWeek.data?.sealed).toBeTruthy();
    expect(sharedWeek.data?.sealed).not.toContain("Milch");
    // Real leases, encrypted state and an unregistered shopper in the isolated
    // Supabase environment. The transport above never contacts WhatsApp.
    const { guestCart } = await import("@/lib/week/links");
    const { readWeek, saveWeek, Denied, Conflict } = await import("@/lib/week/store");
    const { apply } = await import("@/lib/week/actions");
    const { parseFood } = await import("@/lib/week/food");
    const partnerLogin = { email: randomUUID()+"@example.com", password: randomUUID() };
    const adult = await admin.auth.admin.createUser({ ...partnerLogin, email_confirm:true });
    expect(adult.error).toBeNull();
    const partner = { family, actor:adult.data.user!.id };
    try {
      await admin.from("family_memberships").insert({family_id:family,user_id:partner.actor,role:"adult"}).throwOnError();
      const before = await readWeek(admin,partner);
      const today=berlinDay();
      const context={...partner,today,start:today,id:randomUUID(),events:[],members:[]};
      apply(before.plan,{type:"add",items:[parseFood("Koriander")]},context);
      weekCall = ["groceries", { action:"add", items:[{name:"Zimt",amount:1,unit:"Stück"}] }];
      try { await ask("Familieneinkauf: Zimt"); } finally { weekCall = undefined; }
      await clickProposal(replies.length);
      await expect(saveWeek(admin,partner,before,"web:"+context.id)).rejects.toBeInstanceOf(Conflict);
      const fresh=await readWeek(admin,partner);
      expect(fresh.plan.manual.some(i=>i.name==="Zimt")).toBe(true);
      apply(fresh.plan,{type:"add",items:[parseFood("Koriander")]},context);
      await saveWeek(admin,partner,fresh,"web:"+context.id);
      weekCall = ["groceries", { action:"claim", items:[{name:"Zimt",amount:1,unit:"Stück"}] }];
      try {
        await ask("Ich übernehme beim Einkauf Zimt");
        expect((await readWeek(admin,partner)).plan.claims).toHaveLength(0);
        await clickProposal(replies.length);
        expect((await readWeek(admin,partner)).plan.claims).toHaveLength(1);
      } finally { weekCall = undefined; }
      await ask("Einkaufsliste teilen");
      const key=replies.at(-1)?.text?.body.match(/einkauf#([a-f0-9]{64})/u)?.[1];
      expect(key).toBeTruthy();
      const guest=await guestCart(admin,key!);
      expect(guest.items.some(i=>i.label==="Zimt")).toBe(false);
      const item=guest.items.find(i=>i.label==="Koriander")!;
      const command={item:item.ticket,id:randomUUID()};
      await guestCart(admin,key!,command);
      await guestCart(admin,key!,command);
      const bought=await readWeek(admin,partner);
      expect(bought.plan.receipts.filter(r=>r.id==="guest-"+command.id)).toHaveLength(1);
      expect(bought.plan.manual.some(i=>i.name==="Zimt")).toBe(true);
      vi.stubEnv("ORDILO_WHATSAPP_SPEECH","1");
      transcript = "Setzt bitte Zucker auf die Einkaufsliste.";
      uncertainWord = " Zucker";
      try {
        await send({type:"audio",audio});
        expect(replies.at(-1)?.text?.body).toContain("unsicher");
        expect((await readWeek(admin,partner)).plan).toEqual(bought.plan);
      } finally { uncertainWord = undefined; }
      transcript = "Ließ mir bitte die Einkaufsliste vor.";
      await send({type:"audio",audio});
      expect(replies.at(-1)).toMatchObject({type:"audio",audio:{id:"4747"}});
      vi.stubEnv("ORDILO_WHATSAPP_SPEECH","0");
      await ask("Lies mir die Einkaufsliste vor.");
      expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Live öffnen");
      // Distinct provider events, a language switch and a redelivered correction.
      const retraction = randomUUID(), head = randomUUID();
      const beforeBurst = replies.length;
      await send({type:"text",text:{body:"I'll pick up the cinnamon"}}, head,
        [{id:retraction,text:"Espera, mejor no."}]);
      expect(replies).toHaveLength(beforeBurst+1);
      expect(replies.at(-1)?.text?.body).toBe("Vale, espero.");
      const joined = await admin.from("wa_jobs").select("phase,payload")
        .eq("event_key",digest(config,"inbound",retraction)).single().throwOnError();
      expect(joined.data).toEqual({phase:"joined",payload:null});
      await send({type:"text",text:{body:"Espera, mejor no."}}, retraction);
      expect(replies).toHaveLength(beforeBurst+1);
      expect((await readWeek(admin,partner)).plan).toEqual(bought.plan);
      await ask("Einkaufslink sperren");
      await expect(guestCart(admin,key!)).rejects.toBeInstanceOf(Denied);
      try {
        weekCall = ["groceries", { action: "add", items: [{ name: "Haferdrink", amount: 1, unit: "Stück" }] }];
        await ask("Gerade ging beim Frühstück der letzte Haferdrink drauf.");
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Haferdrink");
        expect((await readWeek(admin,partner)).plan.manual.some(i => i.name === "Haferdrink")).toBe(false);
        await clickProposal(replies.length);
        expect((await readWeek(admin,partner)).plan.manual.some(i => i.name === "Haferdrink")).toBe(true);
        // The last signed reply was a shopping card. A different goal must
        // still reach the model even when the new message starts like an addition.
        const afterList = await readWeek(admin,partner);
        weekCall = ["finish", { text: "Welchen Brief meinst du?" }];
        await ask("Und dazu hätte ich gern den Elternbrief");
        expect(replies.at(-1)?.text?.body).toContain("Welchen Brief");
        expect((await readWeek(admin,partner)).plan).toEqual(afterList.plan);
        weekCall = ["groceries", { action: "add", items: [{ name: "Quinoa", amount: 1, unit: "Stück" }] }];
        await ask("Bitte Quinoa auf die Liste");
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Quinoa");
        expect((await readWeek(admin,partner)).plan.manual.some(i => i.name === "Quinoa")).toBe(false);
        await clickProposal(replies.length);
        expect((await readWeek(admin,partner)).plan.manual.some(i => i.name === "Quinoa")).toBe(true);
        weekCall = ["groceries", { action: "add", items: [{ name: "Birnen", amount: 2, unit: "Stück" }] }];
        await ask("Und zwei Birnen", "sent-" + replies.length);
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Birnen");
        expect((await readWeek(admin,partner)).plan.manual.some(i => i.name === "Birnen")).toBe(false);
        await clickProposal(replies.length);
        expect((await readWeek(admin,partner)).plan.manual.find(i => i.name === "Birnen")?.amount).toBe(2);
        weekCall = ["mealPlan", { action: "suggest", day: null, slot: "Abend", diet: null,
          minutes: null, onlyStock: false, exclude: [] }];
        await ask("Hast du ne Idee fürs Abendessen?");
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("Portionen");

        vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", binding.data);
        const anna = randomUUID(), mia = randomUUID();
        await admin.from("family_members").insert([
          { id: anna, family_id: family, name: "Anna", linked_user_id: actor },
          { id: randomUUID(), family_id: family, name: "Ben", linked_user_id: partner.actor },
          { id: mia, family_id: family, name: "Mia" },
        ]).throwOnError();
        await admin.from("family_member_relations").insert({
          member_id: mia, related_member_id: anna, family_id: family, role: "Tochter",
        }).throwOnError();
        weekCall = ["partnerRequest", { action: "ask", person: "Ben", excerpt: "ob er Freitag Mia abholen kann" }];
        await ask("Frag mal Ben, ob er Freitag Mia abholen kann");
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("ob er Freitag Mia abholen kann");
        await clickProposal(replies.length);
        expect(replies.at(-1)?.text?.body).toContain("Anfrage an Ben");
        expect(replies.at(-1)?.text?.body).toContain("nicht erreichen");
        vi.stubEnv("RESEND_API_KEY", randomUUID());
        vi.stubEnv("DIGEST_FROM_EMAIL", "ordilo@example.org");
        await admin.from("contacts").insert({ family_id: family, name: "Sonnenhaus",
          email: "kita@example.org", role: "Kita", status: "confirmed" }).throwOnError();
        weekCall = ["daycareDraft", { child: "Mia", day: null }];
        await ask("Mia ist krank");
        const question = replies.at(-1)?.interactive;
        expect(JSON.stringify(replies.at(-1))).toContain("Geht Mia");
        expect(JSON.stringify(question)).not.toContain("Guten Tag");
        await send({ type: "interactive", context: { id: "sent-" + replies.length },
          interactive: { type: "button_reply", button_reply: question!.action.buttons[0].reply } });
        const preview = replies.at(-1)?.interactive;
        expect(JSON.stringify(preview)).toContain("kita@example.org");
        expect(JSON.stringify(preview)).toContain(login.email);
        expect(daycareMail).toHaveLength(0);
        const confirm = { type: "interactive", context: { id: "sent-" + replies.length },
          interactive: { type: "button_reply", button_reply: preview!.action.buttons[0].reply } };
        await send(confirm);
        expect(daycareMail).toHaveLength(1);
        expect(replies.at(-1)?.text?.body).toContain("Maildienst hat die Abmeldung angenommen");
        expect(daycareMail[0].to).toBe("kita@example.org");
        expect(daycareMail[0].text).toContain("Mia");
        expect(daycareMail[0].text).toContain("Anna");
        expect(daycareMail[0].reply_to).toBe(login.email);
        expect(daycareMail[0].text).not.toContain("krank");
        await send(confirm);
        expect(daycareMail).toHaveLength(1);
        expect(replies.at(-1)?.text?.body).toContain("nicht mehr gültig");

        // A second authenticated adult, a separately sealed number and a real
        // delivery reservation. Only the provider endpoints are simulated.
        const { sealRecipient } = await import("@/lib/whatsapp/proactive-schedule");
        const { drainPartnerNotices } = await import("@/lib/whatsapp/partner");
        const benPhone = "4915777777777";
        const ben = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
        await ben.auth.signInWithPassword(partnerLogin);
        await ben.from("user_consents").upsert({ user_id: partner.actor, ai_data_sharing:"granted" }).throwOnError();
        const benLink = await admin.rpc("stage_channel", { actor: partner.actor, family, provider: "whatsapp",
          digest: digest(config, "sender", benPhone), display_name: "Ben", scopes: ["tasks.read","tasks.propose"] }).throwOnError();
        await ben.rpc("manage_channels", { family, operation: "allow", connection_id: benLink.data,
          scopes: ["tasks.read","tasks.propose"] }).throwOnError();
        vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", undefined);
        for (const setting of ["ORDILO_AGENT_WHATSAPP_BINDINGS","ORDILO_AGENT_FAMILY_READ_BINDING","ORDILO_AGENT_PROACTIVE_BINDING"])
          vi.stubEnv(setting, binding.data + "," + benLink.data);
        for (const [connection, phone] of [[binding.data,number],[benLink.data,benPhone]]) {
          await admin.from("wa_proactive_schedules").upsert({
            binding: connection, nudges_enabled: true, quiet_start: "00:00", quiet_end: "00:00",
            last_inbound_at: new Date(Date.now()-10000).toISOString(), sealed_recipient: sealRecipient(config, connection, phone),
          }, { onConflict:"binding" }).throwOnError();
        }
        const beforePreview = replies.length;
        weekCall = ["partnerRequest", { action: "ask", person: "Ben", excerpt: "ob er Mia morgen abholen kann" }];
        await ask("Kannst du Ben fragen, ob er Mia morgen abholen kann");
        expect(replies).toHaveLength(beforePreview + 1);
        expect(replies.at(-1)?.to).toBe(number);
        expect(JSON.stringify(replies.at(-1)?.interactive)).toContain("ob er Mia morgen abholen kann");
        const offset = replies.length;
        await clickProposal(offset);
        expect(replies[offset]?.to).toBe(benPhone);
        expect(JSON.stringify(replies[offset]?.interactive)).toContain("Ja, mache ich");
        expect(replies.at(-1)?.text?.body).toContain("noch nicht bestätigt");
        const ticket = replies[offset]?.biz_opaque_callback_data;
        expect(ticket).toHaveLength(64);
        const sentId = "sent-" + (offset+1);
        const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{
          field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: config.phoneId },
            statuses: [{ status: "delivered", recipient_id: benPhone, id: sentId, biz_opaque_callback_data: ticket }] },
        }] }] });
        const signature = "sha256=" + createHmac("sha256", config.secret).update(body).digest("hex");
        expect((await POST(new Request(url, { method: "POST", body, headers: { "x-hub-signature-256": signature } }))).status).toBe(200);
        await drainPartnerNotices(admin, config);
        expect(replies.at(-1)?.to).toBe(number);
        expect(replies.at(-1)?.text?.body).toContain("an Ben zugestellt");
        const accept = { from: benPhone, type: "interactive", context: { id: sentId },
          interactive: { type: "button_reply", button_reply: replies[offset]!.interactive!.action.buttons[0].reply } };
        await send(accept);
        expect(replies.at(-2)?.text?.body).toContain("Ben hat zugesagt");
        expect(replies.at(-2)?.to).toBe(number);
        expect(replies.at(-1)?.text?.body).toContain("Du hast zugesagt");
        await send(accept);
        expect(replies.at(-1)?.text?.body).toContain("nicht mehr offen");
      } finally { weekCall = undefined; }
      await admin.from("family_memberships").delete().eq("family_id",family).eq("user_id",partner.actor).throwOnError();
      await expect(readWeek(admin,partner)).rejects.toBeInstanceOf(Denied);
    } finally {
      await admin.auth.admin.deleteUser(partner.actor);
    }
    await session.rpc("manage_channels", { family, operation: "allow", connection_id: binding.data, scopes: ["tasks.propose"] }).throwOnError();
    await ask("Was darfst du?");
    expect(replies.at(-1)?.text?.body).toContain("Aufgaben lesen ist gesperrt");
    expect(replies.at(-1)?.text?.body).toContain("nach deinem Klick");
    expect(replies.at(-1)?.text?.body).not.toContain("fehlt die KI-Einwilligung");
    expect(flow.complete()).toBe(true);
  } finally {
    await admin.from("families").delete().eq("id", family);
    await admin.auth.admin.deleteUser(actor);
    docRead = false;
    pathRead = false;
    plannedRead = false;
    recallTool = undefined;
    explicitSubject = false;
    eligibleFact = false;
    followUp = false;
    realRecall = false;
    scriptedReply = undefined;
    weekCall = undefined;
    measuring = false;
    benchmarking = false;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    if (!benchmark) {
      process.stdout.write(flow.summary());
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, flow.summary());
    }
  }
}
