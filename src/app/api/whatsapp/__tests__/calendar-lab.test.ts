// @vitest-environment node
// Run against an isolated, migrated local Supabase with scripts/test-whatsapp.sh.
import { berlinDay } from "@/lib/berlin-date";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { createClient as adminClient } from "@/lib/supabase/admin";
import { household, householdNotes } from "@/lib/ai/evals/family-stories";
import { digest, seal, whatsappConfig } from "@/lib/whatsapp/config";
import { familyMemoryKey } from "@/lib/whatsapp/memory";
import { drainWhatsApp } from "@/lib/whatsapp/worker";
import { POST } from "../webhook/route";

type Step = { mode: string; related?: boolean; reply?: string; tools?: [string, object][] };
let step: Step | undefined;
let prompts: string[] = [];
let planned: string[] = [];
let searches: string[] = [];
let errors: string[] = [];
const address = "Wolkenweg 5, 21000 Hamburg";
const searchText = address + ". Für die Feier hast du 14:30–16:30 Uhr genannt.";
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/ai/web-search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/web-search")>()),
  searchPublicWeb: async (query: string) => {
    searches.push(query);
    return {
      query,
      summary: address,
      sources: [
        { url: "https://example.org/", title: "Hüpfpark", document_id: "web", score: 1, excerpt: address },
      ],
    };
  },
}));
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: async (url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    const format = payload.text?.format?.name;
    if (format === "everyday_fact" || format === "plan_observation" || format === "household_note") {
      const answer =
        format === "household_note"
          ? { intent: "ignore", note: "", replaceIndex: null }
          : format === "everyday_fact"
            ? { intent: "ignore", speaker: false, person: "", field: "preference", value: "", previous: null }
            : {
                intent: "ignore",
                speaker: false,
                subject: "",
                topic: "",
                anchor: null,
                evidence: "",
                previous: null,
              };
      return Response.json({
        object: "response",
        status: "completed",
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] }],
      });
    }
    if (format === "appointment_time_evidence") {
      const input = JSON.parse(payload.input);
      expect(input.source).toBe("ja, trag das bitte ein");
      expect(input.later).toEqual([]);
      const value = { intent: "none", start: null, end: null, quote: null };
      return Response.json({ object: "response", status: "completed",
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }] });
    }
    if (format === "message_sequence") {
      return Response.json({
        object: "response",
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({ take: 1, meaning: "context", reply: null, once: false }),
              },
            ],
          },
        ],
      });
    }
    if (format === "conversation_turn") {
      prompts.push(JSON.stringify(payload.input));
      if (step) {
        const { mode, reply } = step;
        const answer = {
          language: "de",
          ...(payload.text.format.schema?.properties?.calendarThread && { calendarThread: !!step.related }),
          action: reply ? { mode, reply } : { mode },
          ...(payload.text.format.schema?.properties?.profileForm ? { profileForm: "normal", referenceBasis: "other" } : {}),
          stance: mode === "lookup" ? "question" : mode === "talk" ? "statement" : "request",
          certainty: "clear",
          retention: "conversation",
        };
        return Response.json({
          object: "response",
          status: "completed",
          output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] }],
        });
      }
    } else if (Array.isArray(payload.input) && payload.tools) {
      planned.push(JSON.stringify(payload.input.filter((m: { role?: string }) => m.role === "user")));
      const index = payload.input.filter(
        (part: { type: string }) => part.type === "function_call_output",
      ).length;
      const call = step?.tools?.[index];
      if (call && payload.tools.some((t: { name: string }) => t.name === call[0])) {
        const [name, args] = call;
        return Response.json({
          object: "response",
          id: "resp_test",
          created_at: 1700000000,
          model: payload.model,
          status: "completed",
          output: [
            {
              type: "function_call",
              id: "fc_" + index,
              call_id: "call_" + index,
              name,
              arguments: JSON.stringify(args),
              status: "completed",
            },
          ],
          usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30 },
        });
      }
    }
    errors.push(format ?? "tool unavailable");
    throw Error("No live model in the lab");
  },
}));

it.runIf(process.env.ORDILO_WA_LOCAL === "1")(
  "checks synthetic calendar conversations and persisted results",
  async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    expect(url).toBe("http://127.0.0.1:57421");

    const transport = globalThis.fetch;
    for (const key of ["APP_SECRET", "VERIFY_TOKEN", "ACCESS_TOKEN", "DATA_KEY"])
      vi.stubEnv("WHATSAPP_" + key, randomBytes(32).toString("hex"));
    vi.stubEnv("WHATSAPP_NUMBER", "49123456789");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
    vi.stubEnv("WHATSAPP_GRAPH_VERSION", "v23.0");
    vi.stubEnv("FAMILY_MEMORY_KEY", "");
    vi.stubEnv("BILLING_ENTITLEMENTS_ENABLED", "0");
    vi.stubEnv("ORDILO_AGENT_WEB", "1");
    vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
    vi.stubEnv("ORDILO_AGENT_LOOP", "1");
    vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "*");
    vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING", "*");
    vi.stubEnv("ORDILO_WHATSAPP_FRAGMENTS", "1");
    vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", undefined);
    vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", "*");
    vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "*");
    vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING", "*");
    vi.stubEnv("OPENAI_API_KEY", randomUUID());
    const config = whatsappConfig()!;
    type Delivery = {
      text: string;
      id: string;
      buttons: { id: string; title: string }[];
    };
    const responses = new Map<string, Delivery[]>();
    vi.stubGlobal("fetch", (input: string, init: RequestInit) => {
      if (String(input).startsWith(url + "/")) return transport(input, { ...init, redirect: "error" });
      if (!String(input).startsWith("https://graph.facebook.com/")) throw Error("Unexpected destination");
      const outgoing = JSON.parse(String(init.body));
      if (outgoing.status === "read") return Response.json({ success: true });
      const queue = responses.get(outgoing.to);
      if (!queue) throw Error("Unknown synthetic recipient");
      const id = randomUUID();
      const buttons =
        outgoing.interactive?.action?.buttons?.map(
          (b: { reply: { id: string; title: string } }) => b.reply,
        ) ?? [];
      queue.push({
        id,
        buttons,
        text: outgoing.text?.body ?? outgoing.interactive?.body?.text ?? "",
      });
      return Response.json({ messages: [{ id }] });
    });
    const admin = adminClient();
    const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    async function connect(i: number, existing?: string) {
      const number = "49155000" + String(1000 + i);
      const family = existing ?? randomUUID();
      const {
        data: { user },
        error,
      } = await admin.auth.admin.createUser({
        email: randomUUID() + "@example.com",
        password: randomUUID(),
        email_confirm: true,
      });
      if (!user || error) throw Error("Synthetic account unavailable");
      const actor = user.id;
      const scopes = ["tasks.read", "tasks.propose"];
      if (existing)
        await admin
          .from("family_memberships")
          .insert({ family_id: family, user_id: actor, role: "adult" })
          .throwOnError();
      else
        await admin
          .from("families")
          .insert({ id: family, name: "Synthetic", created_by: actor })
          .throwOnError();
      await admin.from("user_consents").upsert({ user_id: actor, ai_data_sharing: "granted" }).throwOnError();
      const binding = randomUUID();
      await db
        .from("channel_connections")
        .insert({
          id: binding,
          family_id: family,
          actor_id: actor,
          channel: "whatsapp",
          label: "Synthetic",
          subject_digest: digest(config, "sender", number),
          requested: scopes,
          grants: scopes,
          activated_at: new Date().toISOString(),
        })
        .throwOnError();
      responses.set(number, []);
      return { actor, number, family, binding };
    }
    async function setup(i: number) {
      const first = await connect(i);
      const { actor, family } = first;
      const second = await connect(i + 1, family);
      const members = household.map(([name, birthdate], index) => ({
        id: randomUUID(),
        name: name,
        birthdate,
        family_id: family,
        linked_user_id: index === 0 ? actor : index === 3 ? second.actor : null,
      }));
      await admin.from("family_members").insert(members).throwOnError();
      await admin
        .from("family_member_relations")
        .insert(
          ["Tochter", "Sohn", "Partner"].map((role, index) => ({
            family_id: family,
            member_id: members[index + 1].id,
            related_member_id: members[0].id,
            role,
          })),
        )
        .throwOnError();
      await admin
        .from("family_member_relations")
        .insert(
          ["Tochter", "Sohn"].map((role, index) => ({
            family_id: family,
            member_id: members[index + 1].id,
            related_member_id: members[3].id,
            role,
          })),
        )
        .throwOnError();
      // The first three story notes describe relationships from Mara’s perspective only.
      const notes = householdNotes.slice(3);
      await admin
        .from("family_memory")
        .insert({ family_id: family, sealed: seal(config, familyMemoryKey(family), { version: 1, notes }) })
        .throwOnError();
      return { ...first, second };
    }
    async function receive(
      number: string,
      body: string | { context: string; button: string },
      id: string = randomUUID(),
      quote?: string,
    ) {
      const payload = JSON.stringify({
        object: "whatsapp_business_account",
        entry: [
          {
            changes: [
              {
                field: "messages",
                value: {
                  messaging_product: "whatsapp",
                  metadata: { phone_number_id: config.phoneId },
                  messages: [
                    {
                      from: number,
                      id,
                      ...(quote ? { context: { id: quote } } : {}),
                      timestamp: String(Math.floor(Date.now() / 1000)),
                      ...(typeof body === "string"
                        ? { type: "text", text: { body } }
                        : {
                            type: "interactive",
                            context: { id: body.context },
                            interactive: {
                              type: "button_reply",
                              button_reply: { id: body.button },
                            },
                          }),
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
      const signature = "sha256=" + createHmac("sha256", config.secret).update(payload).digest("hex");
      const result = await POST(
        new Request(url, { method: "POST", body: payload, headers: { "x-hub-signature-256": signature } }),
      );
      expect(result.status).toBe(200);
    }
    const report: { name: string; mode: string; outcome: string; steps: unknown[]; reason?: string }[] = [];
    const now = berlinDay(new Date());
    const nextYearFor = (md: string) => Number(now.slice(0, 4)) + Number(now.slice(5) > md);
    const year = nextYearFor("01-10");
    const day = year + "-01-10",
      deadline = nextYearFor("01-09") + "-01-09",
      laterDay = nextYearFor("01-11") + "-01-11";
    const title = "Kindergeburtstag",
      taskTitle = "Zwei Kuchen backen",
      venue = "Hüpfpark Hamburg";
    const request = "mach eine Aufgabe, dass ich am 09.01 zwei Kuchen backen muss";
    const booking =
      "Unsere Kinder feiern am 10.01 Kindergeburtstag im Hüpfpark Hamburg, trag das mal bitte ein und " +
      request;
    const fact = "am 09.01 ist auch Tildas Geburtstag";
    const locationQuery =
      "check ma ldie adresse von hüpfpark hamburg und uhrzeit ist glaube ich 14:30 uhr - 16:30 uhr";
    const yes = "ja, trag das bitte ein";
    const task = { title: taskTitle, due: deadline, request };
    const base = {
      action: "create",
      title,
      day,
      location: venue,
      start: null,
      end: null,
      assignee: null,
      repeat: null,
      newDay: null,
    };
    const propose = (values: object = {}): Step => ({
      mode: "propose",
      tools: [["calendarProposal", { ...base, task, ...values }]],
    });
    const reschedule = (values: { day?: string; start?: string; end?: string }): Step => ({
      mode: "propose",
      tools: [["calendarRevision", { title: null, day: null, start: null, end: null, location: null, assignee: null, ...values }]],
    });
    const setRange = reschedule({ start: "14:30", end: "16:30" });
    const lookup: Step = {
      mode: "lookup",
      tools: [
        ["searchWeb", { keywords: ["Hüpfpark", "Hamburg"] }],
        ["finish", { text: searchText }],
      ],
    };
    const openingHours: Step = {
      mode: "lookup",
      tools: [
        ["searchWeb", { keywords: ["Hüpfpark", "Hamburg"] }],
        ["finish", { text: address + ". Geöffnet 10:00–18:00 Uhr." }],
      ],
    };
    const wrongHours: Step = {
      mode: "propose",
      tools: [
        ["calendarRevision", { title: null, day: null, start: "10:00", end: "18:00", location: address }],
      ],
    };
    const revise: Step = {
      mode: "propose",
      tools: [["calendarRevision", { title: null, day: null, start: null, end: null, location: address, timeOrigin:1 }]],
    };
    // A neutral finish lets us inspect what the planner could actually see.
    const inspect: Step = { mode: "propose", tools: [["finish", { text: "Kontextprüfung im Test." }]] };
    const talk = (reply: string): Step => ({ mode: "talk", reply });
    const ask = (reply: string): Step => ({ mode: "clarify", reply });
    const entry = (
      name = title,
      date = day,
      location: string | null = null,
      from: string | null = null,
      to: string | null = null,
    ) => ({
      title: name,
      starts_on: date,
      ends_on: date,
      location,
      all_day: !from,
      starts_time: from ? from + ":00" : null,
      ends_time: to ? to + ":00" : null,
    });
    const timed = (location: string | null = null) => entry(title, day, location, "14:30", "16:30");
    const cake = { title: taskTitle, due_date: deadline };
    const appointment = (fields: object = {}) => propose({ location: null, task: null, ...fields });
    const party = appointment({ start: "14:30", end: "16:30" });
    const basic = "Termin Kindergeburtstag 10.01";
    const range = "14:30 Uhr - 16:30 Uhr";
    let i = 200;
    async function family(steps: unknown[]) {
      const first = await setup(i);
      i += 2;
      const second = first.second;
      async function state() {
        const events = (
          await admin
            .from("calendar_events")
            .select("title,starts_on,ends_on,location,all_day,starts_time,ends_time")
            .eq("family_id", first.family)
            .order("title")
            .throwOnError()
        ).data;
        const tasks = (
          await admin
            .from("tasks")
            .select("title,due_date")
            .eq("family_id", first.family)
            .order("title")
            .throwOnError()
        ).data;
        return { events, tasks };
      }
      async function perform(
        body: string | { context: string; button: string },
        instruction?: Step,
        options: { other?: boolean; quote?: Delivery; id?: string; following?: string } = {},
      ) {
        const person = options.other ? second : first;
        prompts = [];
        planned = [];
        searches = [];
        errors = [];
        step = instruction;
        await receive(person.number, body, options.id, options.quote?.id);
        if (options.following) await receive(person.number, options.following);
        await drainWhatsApp(admin);
        const returned = responses.get(person.number)!.splice(0);
        const extra = responses.get(options.other ? first.number : second.number)!.splice(0);
        const data = await state();
        const pending = await db
          .from("wa_jobs")
          .select("id")
          .in("binding", [first.binding, second.binding])
          .in("phase", ["inbox", "outbox"])
          .throwOnError();
        steps.push({
          who: options.other ? "Enno" : "Mara",
          input:
            typeof body === "string"
              ? [body, options.following].filter(Boolean).join("\n")
              : "Button " +
                body.button
                  .split(":")
                  .slice(0, body.button.startsWith("cal:") ? 2 : 1)
                  .join(" "),
          quoted: !!options.quote,
          route: instruction?.mode ?? "lokal",
          replies: returned.map((r) => ({ text: r.text, buttons: r.buttons.map((b) => b.title) })),
          ...data,
          search: searches,
          modelErrors: errors,
          unresolved: pending.data?.length,
          providedToRouter: prompts.map((p) =>
            JSON.parse(p).map((part: { content: string }) => part.content),
          ),
          plannerCalled: planned.length > 0,
          plannerHasEventTitle: planned.some((p) => p.includes("Kindergeburtstag")),
          plannerHasEventDate: planned.some((p) => p.includes("10.01") || p.includes(day)),
          draftAvailable: planned.some((p) => p.includes("calendarDraft")),
          originalRequestAvailable: prompts.some((p) => p.includes("Kuchen backen")),
        });
        expect(errors).toHaveLength(0);
        expect(pending.data).toHaveLength(0);
        expect(extra).toHaveLength(0);
        return returned;
      }
      const send = async (text: string, instruction?: Step, options?: Parameters<typeof perform>[2]) =>
        perform(text, instruction, options);
      const tap = async (card: Delivery, button = 0, other = false, ctx = card) => {
        expect(card?.buttons?.[button], "Button fehlt").toBeDefined();
        return perform({ context: ctx.id, button: card.buttons[button].id }, undefined, { other });
      };
      const check = async (events: object[] = [], tasks: object[] = []) =>
        expect(await state()).toEqual({ events, tasks });
      const expire = async () =>
        db
          .from("wa_jobs")
          .update({ received_at: new Date(Date.now() - 16 * 60000).toISOString() })
          .eq("binding", first.binding)
          .eq("phase", "sent")
          .throwOnError();
      const revoke = async () =>
        db
          .from("channel_connections")
          .update({ grants: ["tasks.read"] })
          .eq("id", first.binding)
          .throwOnError();
      return { send, tap, check, expire, revoke };
    }
    async function test(
      name: string,
      mode: string,
      run: (f: Awaited<ReturnType<typeof family>>) => Promise<void>,
    ) {
      const steps: unknown[] = [];
      const f = await family(steps);
      try {
        await run(f);
        report.push({ name, mode, outcome: "pass", steps });
      } catch (e) {
        report.push({ name, mode, outcome: "fail", reason: String(e).slice(0, 450), steps });
      }
      console.log(name, report.at(-1)?.outcome);
      mkdirSync("test-results/ordilo", { recursive: true });
      writeFileSync("test-results/ordilo/calendar-lab.json", JSON.stringify(report, null, 2));
    }
    const scripted = "Modellantwort vorgegeben",
      probe = "Kontextprüfung";
    try {
      await test("01 Ganztägig, Bestätigung und Doppelklick", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic, appointment());
        await check();
        expect(card.text).toContain("10.01." + year + " ganztägig");
        await tap(card);
        await check([entry()]);
        await tap(card);
        await check([entry()]);
      });
      await test("02 Kurzes Datum, Zeitspanne und alte Buttons", scripted, async ({ send, tap, check }) => {
        const [original] = await send("Termin Kindergeburtstag 11.01", appointment({ day: laterDay }));
        const [changed] = await send("10.01", reschedule({ day }));
        expect(changed.text).toContain("10.01." + year);
        const [final] = await send(range, setRange);
        await tap(original);
        await tap(changed);
        await check();
        await tap(final);
        await check([timed()]);
      });
      await test("03 Nach Speicherung eine Uhrzeit ergänzen", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic, appointment());
        await tap(card);
        const [move] = await send("Verschiebe Termin Kindergeburtstag 10.01 von 14:30 bis 16:30 Uhr", appointment({ action: "move", start: "14:30", end: "16:30" }));
        await check([entry()]);
        await tap(move);
        await check([timed()]);
      });
      await test("04 Abbruch und späterer Klick auf Eintragen", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic, appointment());
        await tap(card, 1);
        await tap(card);
        await check();
      });
      await test(
        "05 Zwei getrennte Nachrichten mit identischem Termin",
        scripted,
        async ({ send, tap, check }) => {
          for (let i = 0; i < 2; i++) {
            const [card] = await send(basic, appointment());
            await tap(card);
            await check([entry()]);
          }
        },
      );
      await test("06 Derselbe eingehende Webhook zweimal", scripted, async ({ send, tap, check }) => {
        const id = randomUUID();
        const [card] = await send(basic, appointment(), { id });
        expect(await send(basic, appointment(), { id })).toHaveLength(0);
        await tap(card);
        await check([entry()]);
      });
      await test("07 Partner klickt fremden Kalenderbutton", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic, appointment());
        await tap(card, 0, true);
        await check();
        await tap(card);
        await check([entry()]);
      });
      await test("08 Abgelaufene Vorschau", scripted, async ({ send, tap, check, expire }) => {
        const [card] = await send(basic, appointment());
        await expire();
        await tap(card);
        await check();
      });
      await test("09 Schreibrecht entzogen", scripted, async ({ send, tap, check, revoke }) => {
        const [card] = await send(basic, appointment());
        await revoke();
        await tap(card);
        await check();
      });
      await test("10 Ungültiges Datum und rückwärts laufende Zeit", scripted, async ({ send, check }) => {
        for (const text of ["Termin Test 31.02.2027", "Termin Test 10.01 von 16:30 bis 14:30 Uhr"]) {
          const [card] = await send(text, text.includes("31.02") ? ask("Welches Datum meinst du?") :
            appointment({ start: "16:30", end: "14:30" }));
          expect(card.buttons).toHaveLength(0);
          await check();
        }
      });
      await test("11 Nur Startzeit", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic + " um 14:30 Uhr", appointment({ start: "14:30" }));
        await tap(card);
        await check([entry(title, day, null, "14:30", "15:30")]);
      });
      await test("12 Ausgeschriebener Zeitraum", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic + " von 14:30 Uhr bis 16:30 Uhr", party);
        await tap(card);
        await check([timed()]);
      });
      await test("13 Zeitspanne mit Bindestrich im ersten Satz", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic + " von " + range, party);
        await tap(card);
        await check([timed()]);
      });
      await test("14 Kompakte Zeitspanne im ersten Satz", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic + " 14:30–16:30", party);
        await tap(card);
        await check([timed()]);
      });
      await test("15 Ort hinter dem Datum", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic + " im Hüpfpark Hamburg", appointment({ location: venue }));
        await tap(card);
        await check([entry(title, day, venue)]);
      });
      await test(
        "16 Kombination mit Präfix Termin und zweitem Datum",
        scripted,
        async ({ send, tap, check }) => {
          const cards = await send(basic + " und Aufgabe Zwei Kuchen backen am 09.01", appointment());
          await check();
          for (const card of cards) if (card.buttons.length) await tap(card);
          await check([entry()], [cake]);
          expect(cards).toHaveLength(2);
        },
      );
      await test("17 Ganztägig verschieben und wieder löschen", scripted, async ({ send, tap, check }) => {
        await tap((await send(basic, appointment()))[0]);
        await tap((await send("Verschiebe Termin Kindergeburtstag 10.01 auf 11.01", appointment({ action: "move", newDay: laterDay })))[0]);
        await check([entry(title, laterDay)]);
        await tap((await send("Lösche Termin Kindergeburtstag 11.01", appointment({ action: "delete", day: laterDay })))[0]);
        await check();
      });
      await test(
        "18 Zwei Karten, Aufgabe zuerst und beide doppelt",
        scripted,
        async ({ send, tap, check }) => {
          const cards = await send(booking, propose());
          expect(cards).toHaveLength(2);
          await check();
          expect(cards[0].text).toContain(taskTitle);
          expect(cards[1].text).toContain("10.01." + year + " ganztägig");
          await tap(cards[0]);
          await check([], [cake]);
          await tap(cards[1]);
          await tap(cards[0]);
          await tap(cards[1]);
          await check([entry(title, day, venue)], [cake]);
        },
      );
      await test("19 Termin absagen, Aufgabe bestätigen", scripted, async ({ send, tap, check }) => {
        const [todo, event] = await send(booking, propose());
        await tap(event, 1);
        await tap(todo);
        await tap(event);
        await check([], [cake]);
      });
      await test("20 Aufgabe absagen, Termin bestätigen", scripted, async ({ send, tap, check }) => {
        const [todo, event] = await send(booking, propose());
        await tap(todo, 1);
        await tap(event);
        await tap(todo);
        await check([entry(title, day, venue)]);
      });
      await test(
        "21 Mischauftrag, Uhrzeit nachreichen und alten Button prüfen",
        scripted,
        async ({ send, tap, check }) => {
          const [todo, event] = await send(booking, propose());
          const [newCard] = await send(range, setRange);
          await tap(event);
          await check();
          await tap(newCard);
          await tap(todo);
          await check([timed(venue)], [cake]);
        },
      );
      await test(
        "22 Aufgabe zuerst bestätigen, dann nur die Zeit senden",
        scripted,
        async ({ send, tap, check }) => {
          const [todo] = await send(booking, propose());
          await tap(todo);
          await check([], [cake]);
          const [newCard] = await send(range, setRange);
          await tap(newCard);
          await check([timed(venue)], [cake]);
        },
      );
      await test(
        "23 Aufgabe zuerst bestätigen, dann direkt auf Terminkarte antworten",
        scripted,
        async ({ send, tap, check }) => {
          const [todo, event] = await send(booking, propose());
          await tap(todo);
          const [corrected] = await send(range, setRange, { quote: event });
          await tap(corrected);
          await check([timed(venue)], [cake]);
        },
      );
      await test(
        "24 Unterschiedliche Buttons mit falschem Nachrichtenbezug",
        scripted,
        async ({ send, tap, check }) => {
          const [todo, event] = await send(booking, propose());
          await tap(event, 0, false, todo);
          await tap(todo, 0, false, event);
          await check();
          await tap(event);
          await tap(todo);
          await check([entry(title, day, venue)], [cake]);
        },
      );
      await test("25 Adresssuche und Nachtrag zur offenen Karte", scripted, async ({ send, tap, check }) => {
        const [todo, event] = await send(booking, propose());
        await send(locationQuery, lookup);
        expect(searches).toEqual(["hüpfpark hamburg"]);
        await check();
        const [replacement] = await send(yes, revise);
        expect(planned.join(" ")).toContain("calendarDraft");
        expect(replacement.text).toContain(address);
        expect(replacement.text).toContain("14:30 bis 16:30");
        await tap(event);
        await check();
        await tap(replacement);
        await tap(todo);
        await check([timed(address)], [cake]);
      });
      await test(
        "26 Offene Rückfrage, Geburtstagshinweis, Ortssuche, kurzer Auftrag",
        scripted,
        async ({ send, tap, check }) => {
          await send(booking, ask("Wann ist die Feier?"));
          await send(fact, { ...talk("Danke für den Hinweis."), related:true });
          await send(locationQuery, lookup);
          expect(searches).toEqual(["hüpfpark hamburg"]);
          const cards = await send(yes, propose({ location: address, timeOrigin:1 }));
          expect(prompts.join(" ")).toContain("Kuchen backen");
          expect(planned.join(" ")).toContain("Kuchen backen");
          expect(cards).toHaveLength(2);
          await check();
          await tap(cards[1]);
          await check([timed(address)]);
          await tap(cards[0]);
          await check([timed(address)], [cake]);
        },
      );
      await test("27 Nach zusätzlicher Datumsfrage reicht 10.01", scripted, async ({ send, tap, check }) => {
        await send(booking, ask("Wann ist die Feier?"));
        await send(fact, { ...talk("Danke für den Hinweis."), related:true });
        await send(locationQuery, lookup);
        expect(searches).toEqual(["hüpfpark hamburg"]);
        await send(yes, ask("Für welches Datum? Ich habe 14:30–16:30 Uhr."));
        await send("ja", ask("Welches Datum?"));
        const cards = await send("10.01", propose({ timeOrigin:3 }));
        expect(planned.join(" ")).toContain("Kuchen backen");
        expect(cards).toHaveLength(2);
        await tap(cards[1]);
        await tap(cards[0]);
        await check([timed(venue)], [cake]);
      });
      await test(
        "28 Bestätigung per Text ohne Button speichert nichts",
        scripted,
        async ({ send, check }) => {
          await send(booking, propose());
          await send("ja", { ...ask("Bitte tippe auf den Button."), related:true });
          await check();
        },
      );
      await test(
        "29 Zusatzinfo zu Geburtstag zwischen Vorschau und Ortssuche",
        probe,
        async ({ send, check }) => {
          await send(booking, propose());
          await send(fact, { ...talk("Danke für den Hinweis."), related:true });
          await send(locationQuery, lookup);
          expect(searches).toEqual(["hüpfpark hamburg"]);
          await send(yes, inspect);
          await check();
          expect(
            planned.some(
              (line) =>
                line.includes("calendarDraft") ||
                (line.includes("10.01") && line.includes("Kindergeburtstag")),
            ),
            "Weder Terminentwurf noch ursprünglicher Auftrag beim Planer",
          ).toBe(true);
        },
      );
      await test(
        "30 Unbelegte zusätzliche Aufgabe aus einer Webantwort",
        scripted,
        async ({ send, check }) => {
          await send("Wo ist der Hüpfpark Hamburg?", lookup);
          const cards = await send(
            "Trag die Feier am 10.01 ein",
            propose({ task: { ...task, request: "Kauf Eintrittskarten" } }),
          );
          expect(cards).toHaveLength(1);
          expect(cards[0].buttons).toHaveLength(0);
          await check();
        },
      );
      await test(
        "31 Anderes Thema und anschließende Uhrzeit ändern keinen alten Termin",
        probe,
        async ({ send, check }) => {
          await send(basic, appointment());
          await send("Was ist ein Regenbogen?", talk("Ein Lichtbogen aus vielen Farben."));
          const [output] = await send(range, ask("Für welchen Termin?"));
          expect(output.buttons).toHaveLength(0);
          await check();
        },
      );
      await test(
        "32 Korrektur des Tages nach einer zusätzlichen Bestätigungsfrage",
        scripted,
        async ({ send, tap, check }) => {
          const [old] = await send(basic, appointment());
          await send("ja", { ...ask("Bitte tippe auf den Button."), related:true });
          const [newCard] = await send("11.01", reschedule({ day: laterDay }));
          await check();
          await tap(old);
          await check();
          await tap(newCard);
          await check([entry(title, laterDay)]);
        },
      );
      await test("33 Ein anderer Tag betrifft nur die Feier", scripted, async ({ send, tap, check }) => {
        const [todo] = await send(booking, propose());
        const [card] = await send("11.01", reschedule({ day: laterDay }));
        await tap(card);
        await tap(todo);
        await check([entry(title, laterDay, venue)], [cake]);
      });
      await test("34 Zweite Vorschau entwertet den alten Knopf", scripted, async ({ send, tap, check }) => {
        const [old] = await send(basic, appointment());
        const [next] = await send("Termin Kindergeburtstag 11.01", appointment({ day: laterDay }));
        await tap(old);
        await check();
        await tap(next);
        await check([entry(title, laterDay)]);
      });
      await test(
        "35 Adresssuche mit Öffnungszeiten allein setzt keine Uhrzeit",
        scripted,
        async ({ send, tap, check }) => {
          const [todo] = await send(booking, propose());
          await send("Adresse vom Hüpfpark Hamburg?", openingHours);
          expect(searches).toEqual(["hüpfpark hamburg"]);
          const [replacement] = await send(yes, revise);
          await tap(replacement);
          await tap(todo);
          await check([entry(title, day, address)], [cake]);
        },
      );
      await test("36 Datum mit Schlusspunkt und Jahreswechsel", scripted, async ({ send, tap, check }) => {
        await tap((await send("Termin Kindergeburtstag am 10.01.", appointment()))[0]);
        await check([entry()]);
      });
      await test("37 Start und Ende in zwei Nachrichten", scripted, async ({ send, tap, check }) => {
        await send(basic, appointment());
        const [one] = await send("ab 14:30", reschedule({ start: "14:30" }));
        const [two] = await send("bis 16:30", reschedule({ end: "16:30" }));
        await tap(one);
        await check();
        await tap(two);
        await check([timed()]);
      });
      await test("38 Einen Tag später behält den Zeitraum", scripted, async ({ send, tap, check }) => {
        await send(basic + " von 14:30 bis 16:30", party);
        const [later] = await send("doch einen Tag später", reschedule({ day: year + "-01-11" }));
        await tap(later);
        await check([entry(title, year + "-01-11", null, "14:30", "16:30")]);
      });
      await test("39 Zeit unsicher ausdrücklich genannt", scripted, async ({ send, tap, check }) => {
        const [card] = await send(basic + ", Uhrzeit noch offen", appointment());
        await tap(card);
        await check([entry()]);
      });
      await test(
        "40 Zeit nach Adresssuche ohne Zustimmung noch nicht gespeichert",
        scripted,
        async ({ send, check }) => {
          await send(booking, propose());
          const cards = await send(locationQuery, lookup);
          expect(searches).toEqual(["hüpfpark hamburg"]);
          expect(cards).toHaveLength(1);
          expect(cards[0].buttons).toHaveLength(0);
          await check();
        },
      );
      const fault = "Absichtlich falsche Modellantwort";
      for (const [name, override] of [
        ["41 Vertauschte Tage im Modellvorschlag", { day: deadline, task: { ...task, due: day } }],
        ["42 Modell lässt die ausdrücklich bestellte Aufgabe aus", { task: null }],
      ] as const) {
        await test(name, fault, async ({ send, tap, check }) => {
          const cards = await send(booking, propose(override));
          await check();
          expect(cards).toHaveLength(2);
          expect(cards[0].text).toContain(taskTitle);
          expect(cards[1].text).toContain("10.01." + year);
          await tap(cards[0]);
          await check([], [cake]);
          await tap(cards[1]);
          await check([entry(title, day, venue)], [cake]);
        });
      }
      await test("43 Modell deutet eine Öffnungszeit als Feierzeit", fault, async ({ send, tap, check }) => {
        const [todo] = await send(booking, propose());
        await send("Adresse vom Hüpfpark Hamburg?", openingHours);
        const [card] = await send(yes, wrongHours);
        await check();
        expect(card.text).toContain("ganztägig");
        await tap(card);
        await tap(todo);
        await check([entry(title, day, address)], [cake]);
      });
      await test("44 Ort, Uhrzeit und Aufgabe im Kurzauftrag", scripted, async ({ send, tap, check }) => {
        const [todo, card] = await send(basic + " im Hüpfpark Hamburg 14:30–16:30 und " + request, propose({ start: "14:30", end: "16:30" }));
        await tap(card);
        await check([timed(venue)]);
        await tap(todo);
        await check([timed(venue)], [cake]);
      });
      await test("45 Abgelehnte Aufgabe lässt Termin offen", scripted, async ({ send, tap, check }) => {
        const [todo, card] = await send(basic + " und Aufgabe Zwei Kuchen backen am 09.01", appointment());
        await tap(todo, 1);
        const [corrected] = await send(range, setRange);
        await tap(card);
        await check();
        await tap(corrected);
        await check([timed()]);
      });
      await test(
        "46 Bestätigung der Aufgabe verlängert die Karte nicht",
        probe,
        async ({ send, tap, check, expire }) => {
          const [todo, card] = await send(booking, propose());
          await tap(todo);
          await expire();
          const [reply] = await send(range, ask("Für welchen Termin?"));
          expect(reply.buttons).toHaveLength(0);
          await tap(card);
          await check([], [cake]);
        },
      );
      await test("47 Fremde Aufgabe verbindet keinen neuen Termin", probe, async ({ send, tap, check }) => {
        const [todo] = await send(booking, propose());
        await send("Termin Ausflug 11.01", appointment({ title: "Ausflug", day: laterDay }));
        await tap(todo);
        const [reply] = await send(range, ask("Für welchen Termin?"));
        expect(reply.buttons).toHaveLength(0);
        await check([], [cake]);
      });
      await test("48 Öffnungszeiten überschreiben keine Feierzeit", fault, async ({ send, tap, check }) => {
        await send(basic + " im Hüpfpark Hamburg von 14:30 bis 16:30", appointment({ location: venue, start: "14:30", end: "16:30" }));
        await send("Adresse vom Hüpfpark Hamburg?", openingHours);
        const [card] = await send(yes, wrongHours);
        await tap(card);
        await check([timed(address)]);
      });
      await test(
        "49 Zwischenbemerkung, Suche und Korrektur bis zum Speichern",
        scripted,
        async ({ send, tap, check }) => {
          const [todo, original] = await send(booking, propose());
          await send(fact, { ...talk("Danke für den Hinweis."), related:true });
          await send(locationQuery, lookup);
          const [card] = await send(yes, revise);
          await tap(original);
          await check();
          await tap(todo);
          await tap(card);
          await check([timed(address)], [cake]);
        },
      );
      await test("50 Keine Teilbuchung bei unklaren Daten", scripted, async ({ send, check }) => {
        for (const text of [
          basic + " oder 11.01",
          basic + " um 23:30 und Aufgabe Kuchen backen am 09.01",
          basic + " und Aufgabe Kuchen backen am 31.02",
          basic + " und Aufgabe Kuchen backen am 08.01 oder 09.01",
        ]) {
          const [response] = await send(text, text.includes("oder 11.01") ? ask("Welcher Tag?") :
            appointment({ start: text.includes("23:30") ? "23:30" : null }));
          expect(response.buttons).toHaveLength(0);
          await check();
        }
      });
      await test(
        "51 Beide Nachrichten liegen schon in der Warteschlange",
        scripted,
        async ({ send, tap, check }) => {
          const [todo, card] = await send(booking, propose({ task: null }), { following: fact });
          expect(planned.join(" ")).toContain("Tildas Geburtstag");
          await check();
          await tap(todo);
          await tap(card);
          await check([entry(title, day, venue)], [cake]);
        },
      );
      await test("52 Aufgabe mit Frist am Freitag", scripted, async ({ send, tap, check }) => {
        const weekday = new Date(now).getUTCDay();
        const inDays = (days: number) =>
          new Date(Date.parse(now) + days * 86_400_000).toISOString().slice(0, 10);
        const [todo, card] = await send("Termin Sport morgen und Aufgabe Kuchen backen bis Freitag",
          appointment({ title: "Sport", day: inDays(1) }));
        await check();
        await tap(todo);
        await tap(card);
        await check(
          [entry("Sport", inDays(1))],
          [{ title: "Kuchen backen", due_date: inDays(weekday < 5 ? 5 - weekday : 12 - weekday) }],
        );
      });
      await test("53 Ganze Stunden nach einer Adresssuche", scripted, async ({ send, tap, check }) => {
        await send("Adresse vom Hüpfpark Hamburg?", openingHours);
        const [card] = await send(
          "Trag den Kindergeburtstag am 10.01 von 9 bis 11 Uhr dort ein",
          propose({ task: null, start: "09:00", end: "11:00", location: address }),
        );
        expect(card.text).toContain("09:00 bis 11:00");
        await tap(card);
        await check([entry(title, day, address, "09:00", "11:00")]);
      });
      await test(
        "54 Unklare Frist wird nicht als Aufgabe ohne Datum gespeichert",
        scripted,
        async ({ send, tap, check }) => {
          for (const suffix of ["bis nächste Woche", "in zwei Wochen", "bis zum 5. Mai"]) {
            const cards = await send(basic + " und Aufgabe Kuchen backen " + suffix, appointment());
            expect(cards).toHaveLength(1);
            expect(cards[0].buttons).toHaveLength(0);
            await check();
          }
          const [todo] = await send(basic + " und Aufgabe Kuchen backen", appointment());
          await tap(todo);
          await check([], [{ title: "Kuchen backen", due_date: null }]);
        },
      );
      await test("55 Übernächster Montag mit richtigem Titel", scripted, async ({ send, tap, check }) => {
        const weekday = new Date(now).getUTCDay();
        const days = weekday === 0 ? 8 : 15 - weekday;
        const expected = new Date(Date.parse(now) + days * 86_400_000).toISOString().slice(0, 10);
        const [card] = await send("Termin Sport übernächsten Montag",
          appointment({ title: "Sport", day: expected }));
        await tap(card);
        await check([entry("Sport", expected)]);
      });
      await test(
        "56 Die ursprüngliche Zeit bleibt über zwei Suchfragen erhalten",
        scripted,
        async ({ send, tap, check }) => {
          await send("Was kostet der Hüpfpark Hamburg am 10.01 von 09:00 bis 11:00?", openingHours);
          await send("Wie ist die Adresse vom Hüpfpark Hamburg?", openingHours);
          const [card] = await send(
            yes,
            propose({ task: null, start: "09:00", end: "11:00", location: address, timeOrigin:2 }),
          );
          expect(card.text).toContain("09:00 bis 11:00");
          await tap(card);
          await check([entry(title, day, address, "09:00", "11:00")]);
        },
      );
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
    expect(report.filter((r) => r.outcome !== "pass").map((r) => r.name)).toEqual([]);
  },
  180000,
);
