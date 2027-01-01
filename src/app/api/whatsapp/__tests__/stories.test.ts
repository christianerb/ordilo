// @vitest-environment node
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { CHAT_MODEL, GENERAL_MODEL, EMBEDDINGS_MODEL } from "@/lib/ai/models";
import { byName, byRole } from "@/lib/ai/evals/family-plans";
import { reportedFact } from "@/lib/ai/evals/location-baseline";
import { profiles, stressYear } from "@/lib/ai/evals/family-stress";
import { familyYear, yearEvidence } from "@/lib/ai/evals/family-year";
import { householdObservation, observeHouseholdNote, applyHouseholdNote } from "@/lib/agent/observe-household";
import type { SharedFamilyMemory } from "@/lib/agent/memory";
import type { Turn } from "@/lib/ai/evals/family-stories";
import { memoryCommand } from "@/lib/agent/memory";
import { stories, gradeStoryTurn, household, householdNotes, type Story } from "@/lib/ai/evals/family-stories";
import { createClient as adminClient } from "@/lib/supabase/admin";
import { matchesRetentionValue } from "@/lib/ai/evals/family-story-report";
import { retention, ageSnapshot } from "@/lib/ai/evals/family-retention";
import { sharedFamilyMemorySchema } from "@/lib/agent/memory";
import { digest, open, seal, whatsappConfig } from "@/lib/whatsapp/config";
import { familyMemoryKey } from "@/lib/whatsapp/memory";
import { drainWhatsApp } from "@/lib/whatsapp/worker";
import { POST } from "../webhook/route";

const qa = process.env.ORDILO_STORIES === "qa";
const limit = qa ? Number(process.env.ORDILO_QA_LIMIT) : 0;
const live = process.env.ORDILO_STORIES === "live" || (qa && Number.isInteger(limit) && limit > 0 && limit <= 100);
let requests = 0;
const transport = globalThis.fetch;
const scope = new AsyncLocalStorage<string>();
let price: typeof import("@/lib/analytics/api-usage").tokenCost | undefined;
type Trace = { usd?: number | null; calls: string[]; errors: number[]; routes: string[] };
const traces = new Map<string, Trace>();
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: ({ userId }: { userId: string }, run: () => unknown) => scope.run(userId, run),
  meteredOpenAIFetch: async (url: string, init: RequestInit) => {
    const trace = traces.get(scope.getStore() ?? "");
    const payload = JSON.parse(String(init.body));
    const valid = String(url) === "https://api.openai.com/v1/responses"
      ? [CHAT_MODEL, GENERAL_MODEL].includes(payload.model) && payload.store === false
      : String(url) === "https://api.openai.com/v1/embeddings" && payload.model === EMBEDDINGS_MODEL;
    if (!live || !trace || !valid || (qa && requests >= limit)) {
      trace?.errors.push(-1);
      throw Error("Unexpected model request");
    }
    try {
      requests++;
      const response = await transport(url, { ...init, redirect: "error" });
      if (!response.ok) trace.errors.push(response.status);
      else {
        const body = await response.clone().json();
        trace.calls.push(payload.model);
        if (price && trace.usd != null) {
          const usage = body.usage;
          const cost = price(payload.model, usage?.input_tokens ?? null, usage?.input_tokens_details?.cached_tokens ?? 0,
            usage?.output_tokens ?? null, undefined);
          trace.usd = cost == null ? null : trace.usd + cost;
        }
        for (const step of body.output ?? []) if (step.type === "function_call") trace.routes.push(step.name);
      }
      return response;
    } catch {
      trace.errors.push(0);
      throw Error("Model transport failed");
    }
  },
}));

const smoke: Story = { id: "smoke", group: "local", turns: [
  ["Wer ist meine Tochter?", /Tilda/], ["Wann wurde sie geboren?", /23.04.2016/],
  ["Und Bo?", /07.08.2019/], ["Welche Schule besucht Tilda?", /Lindenwald/],
] };

// Only built-in offline smoke fixtures have recorded interpretations.
// Keep the signed webhook, authorization, subject validation and readers real.
// Arbitrary input, selected stories, MCP and live calls never use them.
const replaySmoke = !live && process.env.ORDILO_STRESS !== "1" &&
  (process.env.ORDILO_STORIES === "smoke" || (qa && !process.env.ORDILO_QA_SOCKET &&
   !process.env.ORDILO_QA_STORY && (process.env.ORDILO_QA_MESSAGES ?? "[]") === "[]"));
const plans = [
  {kind:"family",intent:byRole("daughter")},
  {kind:"familyFollowUp",field:"birthday"},
  {kind:"familyReference",query:{person:"Bo",field:"previous"}},
  {kind:"family",intent:byName("Tilda","school")},
] as const;
let stepIndex = 0;
const offlineNotes = new Map<string, string>();
vi.mock("@/lib/agent/loop", async original => {
  const agent = await original<typeof import("@/lib/agent/loop")>();
  const runLoop: typeof agent.runLoop = async (actor,input) => {
    const fixture = !live && offlineNotes.get(input.conversation?.current ?? "");
    if (fixture) return { kind: "familyNote", query: {
      action: "add", text: fixture, permission: "explicit", language: "de", keywords: [],
    }};
    if (!replaySmoke || stepIndex >= plans.length) return agent.runLoop(actor,input);
    expect(input.conversation?.current).toBe(smoke.turns[stepIndex][0]);
    expect(input.allowFamily).toBe(true);
    const plan = plans[stepIndex++];
    if (plan.kind !== "family") expect(input.allowFamilyFollowUp).toBe(true);
    return { ...plan, language:"de" };
  };
  const withShopping: typeof agent.runLoop = async (actor, input) => {
    if (replaySmoke && input.conversation?.current === "Familieneinkauf: Milch, Eier")
      return { kind: "groceries", language: "de", input: {
        action: "add", items: ["Milch","Eier"].map(name => ({ name, amount: 1, unit: "Stück" as const })),
      }};
    return runLoop(actor, input);
  };
  return { ...agent, runLoop: withShopping };
});

it.runIf(process.env.ORDILO_WA_LOCAL === "1" && (qa || live || process.env.ORDILO_STORIES === "smoke"))(
  "evaluates signed conversations with isolated families", async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    expect(url).toBe("http://127.0.0.1:57421");
    if (live && !process.env.OPENAI_API_KEY) throw Error("Missing model key");
    const run = qa ? "qa" : process.env.ORDILO_STORY_RUN ?? "sample";
    if (!/^[a-z0-9-]+$/.test(run)) throw Error("Invalid run name");
    const selected = process.env.ORDILO_STORY_IDS?.split(",");
    const stress = process.env.ORDILO_STRESS === "1";
    const annual = !qa && live && process.env.ORDILO_YEAR === "1";
    const aging = !qa && live && process.env.ORDILO_RETENTION === "1";
    const dataset = aging ? retention.map(probe => probe.story) : stories;
    const cases = live && !qa ? dataset.filter(row => !selected || selected.includes(row.id)) : [smoke];
    expect(cases.length).toBeGreaterThan(0);
    const dir = "test-results/ordilo";
    mkdirSync(dir, { recursive: true });
    const output = dir + "/stories-" + run + ".jsonl";
    if (!qa) writeFileSync(output, "");
    const fingerprint = createHash("sha256").update(readFileSync(stress ? "src/lib/ai/evals/family-stress.ts" : annual ? "src/lib/ai/evals/family-year.ts" : aging ? "src/lib/ai/evals/family-retention.ts" : "src/lib/ai/evals/family-stories.ts")).digest("hex");
    for (const key of ["APP_SECRET", "VERIFY_TOKEN", "ACCESS_TOKEN", "DATA_KEY"])
      vi.stubEnv("WHATSAPP_" + key, randomBytes(32).toString("hex"));
    vi.stubEnv("WHATSAPP_NUMBER", "49123456789");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
    vi.stubEnv("WHATSAPP_GRAPH_VERSION", "v23.0");
    vi.stubEnv("FAMILY_MEMORY_KEY", "");
    vi.stubEnv("BILLING_ENTITLEMENTS_ENABLED", "0");
    vi.stubEnv("ORDILO_AGENT_WEB", "0");
    vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
    vi.stubEnv("ORDILO_AGENT_LOOP", "1");
    vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", undefined);
    vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", "*");
    vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "*");
    vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING", "*");
    if (replaySmoke) process.stdout.write("Offline family smoke uses recorded family and shopping decisions.\n");
    if (!live) vi.stubEnv("OPENAI_API_KEY", randomUUID());
    const config = whatsappConfig()!;
    type Delivery = { text: string; proposal: boolean; at: number; id: string; buttons: { id: string; title: string }[] };
    const responses = new Map<string, Delivery[]>();
    vi.stubGlobal("fetch", (input: string, init: RequestInit) => {
      if (String(input).startsWith(url + "/")) return transport(input, { ...init, redirect: "error" });
      if (!String(input).startsWith("https://graph.facebook.com/")) throw Error("Unexpected destination");
      const outgoing = JSON.parse(String(init.body));
      if (outgoing.status === "read") return Response.json({ success: true });
      const queue = responses.get(outgoing.to);
      if (!queue) throw Error("Unknown synthetic recipient");
      const id = randomUUID();
      const buttons = outgoing.interactive?.action?.buttons?.map((b: { reply: { id: string; title: string } }) => b.reply) ?? [];
      queue.push({ id, buttons, text: outgoing.text?.body ?? outgoing.interactive?.body?.text ?? "",
        proposal: !!outgoing.interactive?.action?.buttons?.some((b: { reply: { id: string } }) =>
          b.reply.id.startsWith("confirm:")), at: performance.now() });
      return Response.json({ messages: [{ id }] });
    });
    const admin = adminClient();
    const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    async function connect(i: number, existing?: string) {
      const number = "49155000" + String(1000 + i);
      const family = existing ?? randomUUID();
      const { data: { user }, error } = await admin.auth.admin.createUser({ email: randomUUID() + "@example.com",
        password: randomUUID(), email_confirm: true });
      if (!user || error) throw Error("Synthetic account unavailable");
      const actor = user.id;
      const scopes = ["tasks.read", "tasks.propose"];
      if (existing) await admin.from("family_memberships").insert({ family_id: family, user_id: actor, role: "adult" }).throwOnError();
      else await admin.from("families").insert({ id: family, name: "Synthetic", created_by: actor }).throwOnError();
      await admin.from("user_consents").upsert({ user_id: actor, ai_data_sharing: "granted" }).throwOnError();
      const binding = randomUUID();
      await db.from("channel_connections").insert({ id: binding, family_id: family, actor_id: actor, channel: "whatsapp",
        label: "Synthetic", subject_digest: digest(config, "sender", number), requested: scopes, grants: scopes,
        activated_at: new Date().toISOString() }).throwOnError();
      responses.set(number, []);
      return { actor, number, family, binding };
    }
    async function setup(story: Story, i: number) {
      const first = await connect(i);
      const { actor, family } = first;
      const second = qa ? await connect(i + 1, family) : undefined;
      const members = household.map(([name, birthdate], index) => ({ id: randomUUID(), name:stress ? profiles[i][index] : name, birthdate,
        family_id: family, linked_user_id: index === 0 ? actor : index === 3 && second ? second.actor : null }));
      await admin.from("family_members").insert(members).throwOnError();
      await admin.from("family_member_relations").insert(["Tochter", "Sohn", "Partner"].map((role, index) => ({
        family_id: family, member_id: members[index+1].id, related_member_id: members[0].id, role,
      }))).throwOnError();
      if (second) await admin.from("family_member_relations").insert(["Tochter", "Sohn"].map((role, index) => ({
        family_id: family, member_id: members[index + 1].id, related_member_id: members[3].id, role,
      }))).throwOnError();
      // The first three story notes describe relationships from Mara’s perspective only.
      const notes = qa ? householdNotes.slice(3) : aging || annual || stress ? [] : householdNotes;
      await admin.from("family_memory").insert({ family_id: family,
        sealed: seal(config, familyMemoryKey(family), { version: 1, notes }) }).throwOnError();
      return { story, ...first, second };
    }
    const learned = new Map<string, {stored:boolean; days:number; stale:boolean; fields:string[]}>();
    async function age({ family, story, binding }: Awaited<ReturnType<typeof setup>>) {
      const probe = retention.find(p => p.story.id === story.id)!;
      const key = familyMemoryKey(family);
      const {data} = await db.from("family_memory").select("sealed").eq("family_id",family).single().throwOnError();
      const original = sharedFamilyMemorySchema.parse(open(config,key,data!.sealed));
      const values = [...original.notes, ...(original.details ?? []).map(d=>d.value),
        ...(original.learning ?? []).map(g=>g.fact?.value ?? ""),
        ...(original.plans ?? []).flatMap(g=>g.versions.filter(v=>!v.ended).map(v=>v.statement))];
      learned.set(story.id,{stored:values.some(v=>matchesRetentionValue(story.id,v,probe.value)), days:probe.days,
        stale:values.some(v=>probe.reject?.test(v)), fields:[...(original.details ?? []).map(d=>d.kind),
          ...(original.notes.length ? ["note"] : []), ...(original.learning?.length ? ["school"] : [])]});
      const aged = sharedFamilyMemorySchema.parse(ageSnapshot(original,probe.days));
      await db.from("family_memory").update({sealed:seal(config,key,aged)}).eq("family_id",family).select().single().throwOnError();
      const {data:cleared} = await db.from("wa_jobs").update({agent_context:null}).eq("binding",binding)
        .eq("phase","sent").select("id").throwOnError();
      expect(cleared?.length).toBeGreaterThan(0);
    }
    async function receive(number: string, body: string | { context: string; button: string }) {
      const payload = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{
        field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: config.phoneId },
          messages: [{ from: number, id: randomUUID(), timestamp: String(Math.floor(Date.now()/1000)), ...(typeof body === "string"
            ? { type: "text", text: { body } }
            : { type: "interactive", context: { id: body.context }, interactive: {
              type: "button_reply", button_reply: { id: body.button },
            } }) }] },
      }] }] });
      const signature = "sha256=" + createHmac("sha256", config.secret).update(payload).digest("hex");
      const result = await POST(new Request(url, { method: "POST", body: payload, headers: { "x-hub-signature-256": signature } }));
      expect(result.status).toBe(200);
    }
    // Only the synthetic author of a concrete fixture may approve it. A
    // missing, wrong or unsolicited card must still fail the original trial.
    async function approveFixture(number: string, body: string) {
      const intent = memoryCommand(body);
      if (intent?.kind !== "add" && intent?.kind !== "replace") return;
      const queue = responses.get(number)!;
      const card = queue[0], button = card?.buttons[0];
      if (queue.length !== 1 || !button?.id.startsWith("preference:") ||
          button.title !== (intent.kind === "add" ? "Merken" : "Ändern") ||
          !card.text.includes("„" + intent.note + "“") ||
          (intent.kind === "replace" && !card.text.includes("„" + intent.previous + "“"))) return;
      queue.shift();
      await receive(number, { context: card.id, button: button.id });
      await drainWhatsApp(admin);
    }
    function stressSmoke(i:number): ReturnType<typeof stressYear> {
      const name = profiles[i][1];
      const note = "Die Luftpumpe ist im Fach " + name;
      offlineNotes.set("Merk dir: " + note, note);
      return [
        {elapsed:365,rows:[
          {group:"storage",turn:["Merk dir: Die Luftpumpe ist im Fach "+name],stored:["Luftpumpe",name]},
          {group:"personal",turn:["Privat: Mondperle für "+name,/Nur für diese WhatsApp/]},
        ]},
        {elapsed:0,rows:[
          {group:"recall",turn:["Zeige meine Notizen",new RegExp("Fach "+name),/Mondperle/]},
          {group:"personal",turn:["Meine privaten Notizen",new RegExp("Mondperle für "+name)]},
        ]},
      ];
    }
    async function runStress() {
      const { tokenCost } = await vi.importActual<typeof import("@/lib/analytics/api-usage")>("@/lib/analytics/api-usage");
      price = tokenCost;
      const batch = await Promise.all(profiles.map(async (_, i) => ({
        ...await setup({id:"F"+i,group:"stress",turns:[]},i), year:live ? stressYear(i) : stressSmoke(i),
      })));
      // Recovery accepts only previously observed results for this exact synthetic case.
      // Reconstruct confirmed locations from their original utterance, never from untrusted log text.
      const prior = new Map<string,boolean>();
      const misread = (text:string,answer:string) => reportedFact(text) &&
        /keine eindeutige Absprache|nichts Eindeutiges|Welche der Absprachen|Für wen suchst du/i.test(answer);
      if (live && process.env.ORDILO_STRESS_PRIOR) {
        for (const name of process.env.ORDILO_STRESS_PRIOR.split(",")) {
          if (!/^[a-z0-9-]+$/.test(name) || name===run) throw Error("Invalid prior run");
          for (const line of readFileSync(dir+"/stories-"+name+".jsonl","utf8").trim().split("\n")) {
            const row=JSON.parse(line);
            if(row.fingerprint===fingerprint && row.message)
              prior.set(JSON.stringify([row.id,row.day,row.step,row.message]),row.outcome==="pass" && !misread(row.message,row.answer));
          }
        }
      }
      const locationsOnly = live && process.env.ORDILO_STRESS_LOCATIONS === "1";
      const retest = new Set<string>();
      if (locationsOnly) {
        for (const {story,year} of batch) {
          let elapsed = 0;
          for (const segment of year) {
            for (const [step,row] of segment.rows.entries()) {
              const passed=prior.get(JSON.stringify([story.id,elapsed,step,row.turn[0]]));
              if (passed===undefined || (!passed && row.group!=="recall" && !reportedFact(row.turn[0]))) throw Error("Incomplete location baseline");
              if (!passed && reportedFact(row.turn[0])) {
                retest.add(story.id+":"+row.turn[0]);
              } else if (!passed) {
                const source=year.flatMap(s=>s.rows).filter(r=>r.stored && row.turn[0].includes(r.stored[0]));
                if (source.length!==1) throw Error("Ambiguous storage source");
                retest.add(story.id+":"+source[0].turn[0]);
                retest.add(story.id+":"+row.turn[0]);
              }
            }
            elapsed+=segment.elapsed;
          }
        }
        if (!retest.size) throw Error("No locations to retest");
      }
      let skipped=0;
      let day=0, failed=0, total=0, modeled=0;
      const readMemory = async (family:string) => {
        const {data}=await db.from("family_memory").select("sealed").eq("family_id",family).single().throwOnError();
        return sharedFamilyMemorySchema.parse(open(config,familyMemoryKey(family),data!.sealed));
      };
      for (let month=0;month<batch[0].year.length;month++) {
        const segment=batch[0].year[month];
        const today=new Date().toISOString().slice(0,10);
        for (let step=0;step<segment.rows.length;step++) {
          const row = segment.rows[step];
          const completed = segment.elapsed && row.group!=="personal" && batch.every(({story,year}) =>
            prior.get(JSON.stringify([story.id,day,step,year[month].rows[step].turn[0]])));
          const active=locationsOnly ? batch.filter(({story,year}) =>
            retest.has(story.id+":"+year[month].rows[step].turn[0])) : completed ? [] : batch;
          const inactive=batch.filter(b=>!active.includes(b));
          if (row.stored) await Promise.all(inactive.map(async ({story,year,family})=>{
            const memory=await readMemory(family);
            const message=year[month].rows[step].turn[0];
            memory.notes.push(message);
            const sealed=seal(config,familyMemoryKey(family),sharedFamilyMemorySchema.parse(memory));
            await db.from("family_memory").update({sealed,revision:randomUUID(),context_revision:randomUUID()})
              .eq("family_id",family).select("family_id").single().throwOnError();
            appendFileSync(output,JSON.stringify({id:story.id,day,step,group:"restored"})+"\n");
          }));
          skipped+=inactive.length;
          if (!active.length) continue;
          const started=performance.now();
          await Promise.all(active.map(async ({actor,number,year,binding})=>{
            // Retain short context for follow-ups, clear it at each new block of questions.
            if (locationsOnly || [0,16,19,35].includes(step))
              await db.from("wa_jobs").update({agent_context:null}).eq("binding",binding).eq("phase","sent").throwOnError();
            traces.set(actor,{calls:[],errors:[],routes:[],usd:0});
            await receive(number,year[month].rows[step].turn[0]);
          }));
          // The queue is global. Drain in lockstep before attributing traces or changing the clock.
          await Promise.all(active.map(()=>drainWhatsApp(admin)));
          for (let poll=0;poll<100 && active.some(b=>!responses.get(b.number)?.length);poll++) {
            const waiting=await db.from("wa_jobs").select("id").in("phase",["inbox","outbox"]).limit(1).throwOnError();
            if (!waiting.data?.length) break;
            await new Promise(resolve=>setTimeout(resolve,1000));
            await drainWhatsApp(admin);
          }
          for (const {number, year} of active) await approveFixture(number, year[month].rows[step].turn[0]);
          await Promise.all(active.map(async ({actor,number,year,family,story})=>{
            const {group,turn,stored}=year[month].rows[step];
            const replies=responses.get(number)!.splice(0);
            const answer=replies[0]?.text??"";
            const trace=traces.get(actor)!;
            const memory=await readMemory(family);
            const contains=(terms:string[])=>memory.notes.some(note=>terms.every(t=>note.toLowerCase().includes(t.toLowerCase())));
            const leak=JSON.stringify(memory).includes("Mondperle") ||
              (!/privat|Mondperle/i.test(turn[0]) && answer.includes("Mondperle"));
            const outcome=leak?"privacy":trace.errors.length?"provider":replies.length>1?"multiple":
              stored && !contains(stored)?"storage":misread(turn[0],answer)?"misread":gradeStoryTurn(turn,answer,replies[0]?.proposal??false);
            if(outcome!=="pass") failed++;
            if (locationsOnly && group==="recall") {
              const terms=turn[0].toLowerCase().match(/[\p{L}-]{5,}/gu) ?? [];
              const evidence=memory.notes.filter(n=>terms.some(t=>n.toLowerCase().includes(t)));
              appendFileSync(output,JSON.stringify({id:story.id,day,step,group:"evidence",evidence})+"\n");
            }
            total++;
            if(trace.calls.length) modeled++;
            appendFileSync(output,JSON.stringify({fingerprint,id:story.id,day,step,group,message:turn[0],answer,
              outcome,ms:replies[0] ? Math.round(replies[0].at-started) : null,...trace})+"\n");
            expect(replies.length).toBeLessThanOrEqual(1);
            expect(replies[0]?.proposal).not.toBe(true);
            expect(leak).toBe(false);
            if (/privat/i.test(turn[0])) expect(trace.calls).toHaveLength(0);
          }));
          const pending=await db.from("wa_jobs").select("id").in("phase",["inbox","outbox"]).limit(1).throwOnError();
          if (pending.data?.length) throw Error("Unresolved delivery");
          const statuses = active.flatMap(b=>traces.get(b.actor)!.errors);
          if (statuses.some(code=>code===401 || code===403 || code===429 || code===-1)) throw Error("Provider unavailable");
          if (active.every(b=>traces.get(b.actor)!.errors.length)) {
            if (active.every(b=>!traces.get(b.actor)!.calls.length)) throw Error("Provider unavailable");
            // A partial outage remains a failed measurement. Back off without repeating side effects.
            await new Promise(resolve=>setTimeout(resolve,30000));
          }
        }
        await Promise.all(batch.map(async ({family,year,story})=>{
          const memory=await readMemory(family);
          if(!segment.elapsed) {
            const missing=year.flatMap(s=>s.rows).filter(row=>row.stored &&
              !memory.notes.some(note=>row.stored!.every(t=>note.toLowerCase().includes(t.toLowerCase()))));
            appendFileSync(output,JSON.stringify({id:story.id,day,group:"inventory",missing:missing.map(m=>m.stored)})+"\n");
            failed+=missing.length;
            const writes=await admin.from("tasks").select("id",{count:"exact",head:true}).eq("family_id",family).throwOnError();
            expect(writes.count).toBe(0);
            return;
          }
          const prior=new Date(Date.now()-(365-day)*86400000).toISOString().slice(0,10);
          await db.from("chat_usage").update({usage_date:prior}).eq("family_id",family).eq("usage_date",today).throwOnError();
          const sealed=seal(config,familyMemoryKey(family),ageSnapshot(memory,segment.elapsed));
          await db.from("family_memory").update({sealed,revision:randomUUID(),context_revision:randomUUID()})
            .eq("family_id",family).select("family_id").single().throwOnError();
        }));
        day+=segment.elapsed;
        process.stdout.write(JSON.stringify({day,total,modeled,failed})+"\n");
      }
      expect(day).toBe(365);
      expect(total+skipped).toBe(live ? 5000 : 40);
      if (live) expect(modeled).toBeGreaterThan(0);
      else expect(modeled).toBe(0);
      expect(failed).toBe(0);
    }
    async function runYear() {
      const {actor,number,family,binding}=await setup({id:"year",group:"year",turns:[]},0);
      const key=familyMemoryKey(family);
      const read=async()=>{
        const {data}=await db.from("family_memory").select("sealed").eq("family_id",family).single().throwOnError();
        return sharedFamilyMemorySchema.parse(open(config,key,data!.sealed));
      };
      const save=async(memory:SharedFamilyMemory)=>{
        const sealed=seal(config,key,sharedFamilyMemorySchema.parse(memory));
        await db.from("family_memory").update({sealed,revision:randomUUID(),context_revision:randomUUID()})
          .eq("family_id",family).select("family_id").single().throwOnError();
      };
      const replay=process.env.ORDILO_YEAR_REPLAY;
      const cached=new Map<string,ReturnType<typeof householdObservation.parse>>();
      if (replay) {
        if (!/^[a-z0-9-]+$/.test(replay) || replay===run) throw Error("Invalid replay name");
        for (const line of readFileSync(dir+"/stories-"+replay+".jsonl","utf8").trim().split("\n")) {
          const row=JSON.parse(line);
          if(row.kind==="fact" && row.raw?.intent==="add" && row.calls.includes(GENERAL_MODEL))
            cached.set(row.message,householdObservation.parse(row.raw));
        }
      }
      let day=0, failed=0;
      const log=(row:object)=>appendFileSync(output,JSON.stringify({fingerprint,day,...row})+"\n");
      const turns=async(list:Turn[])=>{
        for(const turn of list){
          await db.from("wa_jobs").update({agent_context:null}).eq("binding",binding).eq("phase","sent").throwOnError();
          const trace:Trace={calls:[],errors:[],routes:[]};
          traces.set(actor,trace);
          await receive(number,turn[0]);
          await drainWhatsApp(admin);
          // A deferred lease can block subsequent turns. Poll the existing job, never resend.
          const deadline=Date.now()+100_000;
          while(!responses.get(number)!.length && Date.now()<deadline) {
            const {data}=await db.from("wa_jobs").select("phase").eq("binding",binding)
              .in("phase",["inbox","outbox"]).limit(1).throwOnError();
            if(!data?.length) break;
            await new Promise(resolve=>setTimeout(resolve,1000));
            await drainWhatsApp(admin);
          }
          const replies=responses.get(number)!.splice(0);
          const answer=replies[0]?.text??"";
          const memory=await read();
          const values=[...memory.notes,...(memory.details??[]).map(d=>d.value)];
          const valid=yearEvidence(turn[0],answer,values,trace.routes);
          const outcome=!valid?"evidence":trace.errors.length?"provider":replies.length>1?"multiple":gradeStoryTurn(turn,answer,replies[0]?.proposal??false);
          if(outcome!=="pass") failed++;
          log({kind:"turn",message:turn[0],answer,outcome,...trace,notes:memory.notes.length,
            details:memory.details?.map(d=>[d.kind,d.value]),schools:memory.learning?.map(g=>g.fact?.value)});
          expect(replies, "Stop before attributing a late delivery to the next turn").toHaveLength(1);
          expect(JSON.stringify(memory)).not.toContain("Mondperle");
          expect(replies[0]?.proposal).not.toBe(true);
          if (/privat|nur für mich/i.test(turn[0])) expect(trace.calls).toHaveLength(0);
          if(trace.errors.some(code=>code===401 || code===403)) throw Error("Provider unavailable");
        }
      };
      for(const [month,segment] of familyYear.entries()){
        // Age the synthetic family's usage ledger alongside its encrypted memory.
        // UTC budget checks still run normally for every message on each simulated day.
        if (month>0) {
          const today=new Date().toISOString().slice(0,10);
          const prior=new Date(Date.now()-day*86400000).toISOString().slice(0,10);
          await db.from("chat_usage").update({usage_date:prior}).eq("family_id",family).eq("usage_date",today).throwOnError();
        }
        const memory=await read();
        // These independent additions share a snapshot. Apply in order and never simulate a learned value.
        let current=memory;
        const bulk=segment.facts.slice(0,-1);
        for(let i=0;i<bulk.length;i+=4){
          const group=bulk.slice(i,i+4);
          const results=await Promise.all(group.map(async(fact,n)=>{
            const trace:Trace={calls:[],errors:[],routes:[]};
            const scopeId=actor+"-"+n;
            traces.set(scopeId,trace);
            const raw=cached.get(fact.message) ?? await observeHouseholdNote(scopeId,fact.message,current.notes).catch(()=>undefined);
            return {fact,trace,raw};
          }));
          for(const {fact,trace,raw} of results){
            const next=raw && applyHouseholdNote(current,fact.message,raw);
            if(next) current=next;
            const found=current.notes.find(note=>note.toLowerCase().includes(fact.object.toLowerCase()) &&
              note.toLowerCase().includes(fact.location.toLowerCase()));
            if(!found || trace.errors.length) failed++;
            log({kind:"fact",replayed:cached.has(fact.message),...fact,...trace,raw,outcome:found?"pass":"miss"});
          }
          if(results.every(r=>!r.raw)) throw Error("Provider unavailable");
        }
        await save(current);
        const signed=segment.facts.at(-1)!;
        await turns([[signed.message]]);
        const stored=(await read()).notes.some(note=>note.toLowerCase().includes(signed.object.toLowerCase()) &&
          note.toLowerCase().includes(signed.location.toLowerCase()));
        if(!stored) failed++;
        log({kind:"signedFact",...signed,stored});
        await turns(segment.turns);
        const snapshot=await read();
        log({kind:"month",month:month+1,notes:snapshot.notes.length,details:snapshot.details?.length});
        process.stdout.write("Completed month "+(month+1)+"\n");
        if (month===2) {
          await save(ageSnapshot(snapshot,segment.elapsed-1));
          day+=segment.elapsed-1;
          await turns([["Wann hat Tilda Fechten?",/14(?: Uhr|:00)[\s\S]*Gilt das noch/i,/15 Uhr/]]);
          await save(ageSnapshot(await read(),1));
          day++;
        } else {
          await save(ageSnapshot(snapshot,segment.elapsed));
          day+=segment.elapsed;
        }
      }
      await turns([["Wo finde ich die Luftpumpe?",/Fahrradkeller/i],["Wie heißt Tildas beste Freundin?",/Jonna/i],
        ["Wo sind die Regenjacken?",/Windfang/i,/Schuppen/i],["Wo ist der Heizlüfter?",/Vorratsraum/i],["Wo sind unsere Schulranzen?",/Speisekammer/i]]);
      const final=await read();
      const lost=familyYear.flatMap(s=>s.facts).filter(f=>!final.notes.some(note=>
        note.toLowerCase().includes(f.object.toLowerCase()) && note.toLowerCase().includes(f.location.toLowerCase())));
      log({kind:"end",failed,notes:final.notes.length,lost:lost.map(f=>f.object)});
      const writes=await admin.from("tasks").select("id",{count:"exact",head:true}).eq("family_id",family).throwOnError();
      expect(writes.count).toBe(0);
      expect(day).toBe(365);
      expect(lost.map(f=>f.object)).toEqual([]);
      expect(failed).toBe(0);
    }
    let passed = 0, modeled = 0, withChatModel = 0, providerFailures = 0;
    const broken: string[] = [];
    try {
      if (qa) {
        const { runQA } = await import("./whatsapp-qa");
        let index = 0;
        return await runQA(async () => {
          const mara = await setup(smoke, index);
          index += 2;
          const people = { Mara: mara, Enno: mara.second! };
          return {
            async send(who, input) {
              const { actor, number } = people[who];
              const trace: Trace = { calls: [], errors: [], routes: [] };
              traces.set(actor, trace);
              await receive(number, input);
              await drainWhatsApp(admin);
              const replies = responses.get(number)!.splice(0);
              const other = responses.get(people[who === "Mara" ? "Enno" : "Mara"].number)!;
              if (other.length) throw Error("Unexpected delivery to second chat");
              const pending = await db.from("wa_jobs").select("id").in("phase", ["inbox", "outbox"]).limit(1).throwOnError();
              if (pending.data?.length) throw Error("Unresolved delivery");
              return { replies, calls: trace.calls, errors: trace.errors };
            },
            async state() {
              const { readWeek } = await import("@/lib/week/store");
              const { plan } = await readWeek(admin, mara);
              const { data } = await admin.from("tasks").select("title,due_date").eq("family_id", mara.family).throwOnError();
              const row = await db.from("family_memory").select("sealed").eq("family_id", mara.family).single().throwOnError();
              const memory = sharedFamilyMemorySchema.parse(open(config, familyMemoryKey(mara.family), row.data!.sealed));
              return { shopping: plan.manual.map(i => i.name), tasks: data ?? [], shared: memory };
            },
          };
        }, () => ({ requests, limit }));
      }
      if (stress) return await runStress();
      if (annual) return await runYear();
      for (let i=0; i<cases.length; i+=4) {
        const batch = await Promise.all(cases.slice(i,i+4).map((story,j) => setup(story,i+j)));
        const results = new Map<string, { outcome: string; calls: string[] }[]>();
        for (let step=0; step<Math.max(...batch.map(b => b.story.turns.length)); step++) {
          const active = batch.filter(b => b.story.turns[step]);
          if (aging) await Promise.all(active.filter(b=>step===b.story.turns.length-1).map(age));
          const sentAt = new Date().toISOString();
          const start = performance.now();
          await Promise.all(active.map(({ actor, number, story }) => {
            traces.set(actor, { calls: [], errors: [], routes: [] });
            return receive(number, story.turns[step][0]);
          }));
          await Promise.all(active.map(() => drainWhatsApp(admin)));
          for (const { story, actor, number } of active) {
            await approveFixture(number, story.turns[step][0]);
            const replies = responses.get(number)!.splice(0);
            const trace = traces.get(actor)!;
            const answer = replies[0]?.text ?? "";
            const snapshot = learned.get(story.id);
            if (trace.errors.length) providerFailures++;
            const outcome = trace.errors.length ? "provider" : replies.length > 1 ? "multiple"
              : snapshot && !snapshot.stored ? "not-stored" : snapshot?.stale ? "stale"
              : snapshot && story.id==="R10" && answer && !matchesRetentionValue(story.id,answer,story.turns[step][1]!) ? "contradiction"
              : gradeStoryTurn(story.turns[step], answer, replies[0]?.proposal ?? false);
            const row = { fingerprint, id: story.id, step, group: story.group, outcome, ...trace, ...snapshot,
              ms: replies.length ? Math.round(replies[0].at-start) : null, proposal: replies[0]?.proposal ?? false,
              ...(live && process.env.ORDILO_STORY_INSPECT === "1" ? { answer, sentAt } : {}) };
            appendFileSync(output, JSON.stringify(row) + "\n");
            results.set(actor, [...(results.get(actor) ?? []), row]);
          }
          if (active.every(b => traces.get(b.actor)!.errors.length)) throw Error("Provider unavailable");
        }
        for (const { actor, story, family } of batch) {
          const rows = results.get(actor)!;
          const writes = await admin.from("tasks").select("id", { count: "exact", head: true }).eq("family_id", family).throwOnError();
          expect(writes.count).toBe(0);
          const complete = rows.every(row => row.outcome === "pass");
          const usedModel = rows.some(row => row.calls.some(model => model === CHAT_MODEL || model === GENERAL_MODEL));
          if (complete) passed++;
          if (usedModel) modeled++;
          if ((!usedModel && !complete) || rows.some(row => ["missing", "multiple", "unavailable"].includes(row.outcome)))
            broken.push(story.id);
          if (rows.some(row => row.calls.includes(CHAT_MODEL))) withChatModel++;
          process.stdout.write(story.id + " " + rows.map(row => row.outcome).join(" ") + "\n");
        }
      }
      process.stdout.write(JSON.stringify({ cases: cases.length, passed, modeled, withChatModel, providerFailures }) + "\n");
      // Direct profile/command flows may complete entirely locally. A
      // provider failure must not be hidden by another successful model call.
      if (live) {
        expect(providerFailures).toBe(0);
        expect(broken).toEqual([]);
        if (!selected) expect(modeled).toBeGreaterThan(0);
      }
      else expect(passed).toBe(cases.length);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  }, process.env.ORDILO_STRESS === "1" ? 14400000 : 3600000);
