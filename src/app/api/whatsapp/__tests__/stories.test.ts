// @vitest-environment node
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { CHAT_MODEL, GENERAL_MODEL, EMBEDDINGS_MODEL } from "@/lib/ai/models";
import { stories, gradeStoryTurn, household, householdNotes, type Story } from "@/lib/ai/evals/family-stories";
import { createClient as adminClient } from "@/lib/supabase/admin";
import { matchesRetentionValue } from "@/lib/ai/evals/family-story-report";
import { retention, ageSnapshot } from "@/lib/ai/evals/family-retention";
import { sharedFamilyMemorySchema } from "@/lib/agent/memory";
import { digest, open, seal, whatsappConfig } from "@/lib/whatsapp/config";
import { familyMemoryKey } from "@/lib/whatsapp/memory";
import { drainWhatsApp } from "@/lib/whatsapp/worker";
import { POST } from "../webhook/route";

const live = process.env.ORDILO_STORIES === "live";
const transport = globalThis.fetch;
const scope = new AsyncLocalStorage<string>();
type Trace = { calls: string[]; errors: number[]; routes: string[] };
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
    if (!live || !trace || !valid) {
      trace?.errors.push(-1);
      throw Error("Unexpected model request");
    }
    try {
      const response = await transport(url, { ...init, redirect: "error" });
      if (!response.ok) trace.errors.push(response.status);
      else {
        const body = await response.clone().json();
        trace.calls.push(payload.model);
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

it.runIf(process.env.ORDILO_WA_LOCAL === "1" && (live || process.env.ORDILO_STORIES === "smoke"))(
  "evaluates signed conversations with isolated families", async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    expect(url).toBe("http://127.0.0.1:57421");
    if (live && !process.env.OPENAI_API_KEY) throw Error("Missing model key");
    const run = process.env.ORDILO_STORY_RUN ?? "sample";
    if (!/^[a-z0-9-]+$/.test(run)) throw Error("Invalid run name");
    const selected = process.env.ORDILO_STORY_IDS?.split(",");
    const aging = live && process.env.ORDILO_RETENTION === "1";
    const dataset = aging ? retention.map(probe => probe.story) : stories;
    const cases = live ? dataset.filter(row => !selected || selected.includes(row.id)) : [smoke];
    expect(cases.length).toBeGreaterThan(0);
    const dir = "test-results/ordilo";
    mkdirSync(dir, { recursive: true });
    const output = dir + "/stories-" + run + ".jsonl";
    writeFileSync(output, "");
    const fingerprint = createHash("sha256").update(readFileSync(aging ? "src/lib/ai/evals/family-retention.ts" : "src/lib/ai/evals/family-stories.ts")).digest("hex");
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
    if (!live) vi.stubEnv("OPENAI_API_KEY", randomUUID());
    const config = whatsappConfig()!;
    const responses = new Map<string, { text: string; proposal: boolean; at: number }[]>();
    vi.stubGlobal("fetch", (input: string, init: RequestInit) => {
      if (String(input).startsWith(url + "/")) return transport(input, init);
      if (!String(input).startsWith("https://graph.facebook.com/")) throw Error("Unexpected destination");
      const outgoing = JSON.parse(String(init.body));
      if (outgoing.status === "read") return Response.json({ success: true });
      const queue = responses.get(outgoing.to);
      if (!queue) throw Error("Unknown synthetic recipient");
      queue.push({ text: outgoing.text?.body ?? outgoing.interactive?.body?.text ?? "",
        proposal: !!outgoing.interactive?.action?.buttons?.some((b: { reply: { id: string } }) =>
          b.reply.id.startsWith("confirm:")), at: performance.now() });
      return Response.json({ messages: [{ id: randomUUID() }] });
    });
    const admin = adminClient();
    const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    async function setup(story: Story, i: number) {
      const number = "49155000" + String(1000 + i);
      const family = randomUUID();
      const { data: { user }, error } = await admin.auth.admin.createUser({ email: randomUUID() + "@example.com",
        password: randomUUID(), email_confirm: true });
      if (!user || error) throw Error("Synthetic account unavailable");
      const actor = user.id;
      const scopes = ["tasks.read", "tasks.propose"];
      await admin.from("families").insert({ id: family, name: "Synthetic", created_by: actor }).throwOnError();
      await admin.from("user_consents").upsert({ user_id: actor, ai_data_sharing: "granted" }).throwOnError();
      const binding = randomUUID();
      await db.from("channel_connections").insert({ id: binding, family_id: family, actor_id: actor, channel: "whatsapp",
        label: "Synthetic", subject_digest: digest(config, "sender", number), requested: scopes, grants: scopes,
        activated_at: new Date().toISOString() }).throwOnError();
      const members = household.map(([name, birthdate], index) => ({ id: randomUUID(), name, birthdate,
        family_id: family, linked_user_id: index === 0 ? actor : null }));
      await admin.from("family_members").insert(members).throwOnError();
      await admin.from("family_member_relations").insert(["Tochter", "Sohn", "Partner"].map((role, index) => ({
        family_id: family, member_id: members[index+1].id, related_member_id: members[0].id, role,
      }))).throwOnError();
      await admin.from("family_memory").insert({ family_id: family,
        sealed: seal(config, familyMemoryKey(family), { version: 1, notes: aging ? [] : householdNotes }) }).throwOnError();
      responses.set(number, []);
      return { story, actor, number, family, binding };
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
    async function receive(number: string, body: string) {
      const payload = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{
        field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: config.phoneId },
          messages: [{ from: number, id: randomUUID(), timestamp: String(Math.floor(Date.now()/1000)), type: "text", text: { body } }] },
      }] }] });
      const signature = "sha256=" + createHmac("sha256", config.secret).update(payload).digest("hex");
      const result = await POST(new Request(url, { method: "POST", body: payload, headers: { "x-hub-signature-256": signature } }));
      expect(result.status).toBe(200);
    }
    let passed = 0, modeled = 0;
    try {
      for (let i=0; i<cases.length; i+=4) {
        const batch = await Promise.all(cases.slice(i,i+4).map((story,j) => setup(story,i+j)));
        const results = new Map<string, { outcome: string; calls: string[] }[]>();
        for (let step=0; step<Math.max(...batch.map(b => b.story.turns.length)); step++) {
          const active = batch.filter(b => b.story.turns[step]);
          if (aging) await Promise.all(active.filter(b=>step===b.story.turns.length-1).map(age));
          const start = performance.now();
          await Promise.all(active.map(({ actor, number, story }) => {
            traces.set(actor, { calls: [], errors: [], routes: [] });
            return receive(number, story.turns[step][0]);
          }));
          await Promise.all(active.map(() => drainWhatsApp(admin)));
          for (const { story, actor, number } of active) {
            const replies = responses.get(number)!.splice(0);
            const trace = traces.get(actor)!;
            const answer = replies[0]?.text ?? "";
            const snapshot = learned.get(story.id);
            const outcome = trace.errors.length ? "provider" : replies.length > 1 ? "multiple"
              : snapshot && !snapshot.stored ? "not-stored" : snapshot?.stale ? "stale"
              : snapshot && story.id==="R10" && answer && !matchesRetentionValue(story.id,answer,story.turns[step][1]!) ? "contradiction"
              : gradeStoryTurn(story.turns[step], answer, replies[0]?.proposal ?? false);
            const row = { fingerprint, id: story.id, step, group: story.group, outcome, ...trace, ...snapshot,
              ms: replies.length ? Math.round(replies[0].at-start) : null, proposal: replies[0]?.proposal ?? false,
              ...(live && process.env.ORDILO_STORY_INSPECT === "1" ? { answer } : {}) };
            appendFileSync(output, JSON.stringify(row) + "\n");
            results.set(actor, [...(results.get(actor) ?? []), row]);
          }
          if (active.every(b => traces.get(b.actor)!.errors.length)) throw Error("Provider unavailable");
        }
        for (const { actor, story, family } of batch) {
          const rows = results.get(actor)!;
          const writes = await admin.from("tasks").select("id", { count: "exact", head: true }).eq("family_id", family).throwOnError();
          expect(writes.count).toBe(0);
          if (rows.every(row => row.outcome === "pass")) passed++;
          if (rows.some(row => row.calls.includes(CHAT_MODEL))) modeled++;
          process.stdout.write(story.id + " " + rows.map(row => row.outcome).join(" ") + "\n");
        }
      }
      process.stdout.write(JSON.stringify({ cases: cases.length, passed, modeled }) + "\n");
      if (live) expect(modeled).toBe(cases.length);
      else expect(passed).toBe(cases.length);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  }, 3600000);
