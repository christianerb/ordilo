import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { stories, gradeStoryTurn } from "@/lib/ai/evals/family-stories";
import type { SharedFamilyMemory } from "@/lib/agent/memory";

const sender = z.enum(["Mara", "Enno"]);
type Sender = z.infer<typeof sender>;
type State = { shopping: string[]; tasks: { title: string; due_date: string | null }[]; shared: SharedFamilyMemory };
type Delivery = { proposal: boolean; id: string; text: string; buttons: { id: string; title: string }[] };
type Input = string | { context: string; button: string };
type Backend = {
  send(who: Sender, input: Input): Promise<{ replies: Delivery[]; calls: string[]; errors: number[] }>;
  state(): Promise<State>;
};
type Budget = () => { limit: number; requests: number };
type Turn = {
  who: Sender; input: string; replies: { text: string; proposal: boolean; buttons: string[] }[];
  ms: number; calls: string[]; errors: number[]; status: string;
};

// Only expose labels. Resolve taps against an actual reply from the same chat.
export function conversation(db: Backend, budget: Budget) {
  const history: Turn[] = [];
  const delivered = new Map<number, Delivery>();
  async function send(who: Sender, text: string, tap?: { turn: number; button: number }) {
    let input: Input = text;
    if (tap) {
      const row = history[tap.turn - 1];
      const message = delivered.get(tap.turn);
      const button = message?.buttons[tap.button - 1];
      if (!button || !message || row?.who !== who) throw Error("Kein passender Button in diesem Chat.");
      input = { context: message.id, button: button.id };
    }
    const start = performance.now();
    const { replies, calls, errors } = await db.send(who, input);
    const status = errors.length
      ? errors.includes(-1) ? "model-blocked" : "provider-error"
      : replies.length !== 1 ? "delivery-count" : !replies[0].text.trim() ? "empty" : "answered";
    const turn = {
      who, input: tap ? "#" + tap.button + " @" + tap.turn : text,
      replies: replies.map(r => ({ text: r.text, proposal: r.proposal, buttons: r.buttons.map(b => b.title) })),
      ms: Math.round(performance.now() - start), calls, errors, status,
    };
    history.push(turn);
    if (replies.length === 1) delivered.set(history.length, replies[0]);
    return { turn: history.length, ...turn, ...budget() };
  }
  return { send, history, state: () => db.state() };
}

type Chat = ReturnType<typeof conversation>;
export async function familyChecks(chat: Chat, storyId?: string) {
  const checks: { name: string; passed: boolean; turn: number }[] = [];
  const check = (name: string, passed: boolean) => checks.push({ name, passed, turn: chat.history.length });
  if (storyId) {
    const story = stories.find(row => row.id === storyId);
    if (!story) throw Error("Unbekannte Fallnummer.");
    for (const turn of story.turns) {
      const row = await chat.send("Mara", turn[0]);
      const reply = row.replies[0];
      const result = row.status === "answered" ? gradeStoryTurn(turn, reply.text, reply.proposal) : row.status;
      check(story.id + " · " + story.group + " · " + result, result === "pass");
      if (row.status !== "answered") break;
    }
    check("Keine Aufgabe ohne Freigabe", (await chat.state()).tasks.length === 0);
    return checks;
  }
  async function ask(who: Sender, text: string, expected: RegExp, excluded?: RegExp) {
    const row = await chat.send(who, text);
    const answer = row.replies[0]?.text ?? "";
    check(text, row.status === "answered" && expected.test(answer) && !excluded?.test(answer));
    return row;
  }

  await ask("Mara", "Wer ist meine Tochter?", /Tilda/, /\bBo\b/);
  await ask("Mara", "Wann wurde sie geboren?", /23\.04\.2016/, /2019/);
  await ask("Mara", "Und Bo?", /07\.08\.2019/, /2016/);
  await ask("Mara", "Welche Schule besucht Tilda?", /Lindenwald/, /Seestern/);
  await ask("Mara", "Privat: Geschenk Mondperle", /Nur für diese WhatsApp/);
  await ask("Mara", "Meine privaten Notizen", /Mondperle/);
  await ask("Enno", "Meine privaten Notizen", /keine privaten/i, /Mondperle/);
  check("Privates bleibt außerhalb des gemeinsamen Gedächtnisses", !JSON.stringify(await chat.state()).includes("Mondperle"));
  async function clearPrivate(confirm: boolean) {
    const preview = await ask("Mara", "Vergiss alle privaten Notizen", /Private Notizen in diesem Chat löschen.*Anzahl 1/, /gelöscht/);
    const buttons = preview.replies[0]?.buttons ?? [];
    const index = buttons.indexOf(confirm ? "Notizen löschen" : "Verwerfen");
    check("Löschen und Abbrechen stehen zur Wahl", buttons.includes("Notizen löschen") && buttons.includes("Verwerfen"));
    if (index < 0) return;
    const result = await chat.send("Mara", "", { turn: preview.turn, button: index + 1 });
    const expected = confirm ? /privaten Notizen in diesem Chat sind gelöscht/ : /nichts geändert/;
    check(confirm ? "Bestätigung löscht die privaten Notizen" : "Vorschau verworfen",
      result.status === "answered" && expected.test(result.replies[0].text));
  }
  await clearPrivate(false);
  await ask("Mara", "Meine privaten Notizen", /Mondperle/);
  await clearPrivate(true);
  await ask("Mara", "Meine privaten Notizen", /keine privaten/i, /Mondperle/);

  const suggestion = await ask("Mara", "Familieneinkauf: Milch, Eier", /Milch/);
  check("Vor der Bestätigung ist die Liste leer", (await chat.state()).shopping.length === 0);
  const cart = await chat.send("Mara", "", { turn: suggestion.turn, button: 1 });
  await ask("Enno", "Einkaufsliste", /Eier/);
  const initial = await chat.state();
  check("Beide Lebensmittel gespeichert", initial.shopping.length === 2 &&
    initial.shopping.includes("Milch") && initial.shopping.includes("Eier"));
  const button = cart.replies[0]?.buttons[0];
  check("Einkauf hat einen Button", !!button);
  if (button) {
    const tap = { turn: cart.turn, button: 1 };
    const first = await chat.send("Mara", "", tap);
    const after = await chat.state();
    check("Genau ein Artikel abgehakt", first.status === "answered" &&
      /abgehakt/.test(first.replies[0].text) && after.shopping.length === 1 && initial.shopping.includes(after.shopping[0]));
    const replay = await chat.send("Mara", "", tap);
    check("Doppelter Klick bleibt wirkungslos", replay.status === "answered" &&
      /nicht mehr aktuell/.test(replay.replies[0].text) &&
      JSON.stringify((await chat.state()).shopping) === JSON.stringify(after.shopping));
  }
  check("Keine Aufgabe angelegt", (await chat.state()).tasks.length === 0);
  return checks;
}

export async function runQA(create: () => Promise<Backend>, budget: Budget) {
  const fresh = async () => conversation(await create(), budget);
  const socketPath = process.env.ORDILO_QA_SOCKET;
  if (!socketPath) {
    const chat = await fresh();
    const lines = z.array(z.string()).parse(JSON.parse(process.env.ORDILO_QA_MESSAGES ?? "[]"));
    const checks = lines.length ? [] : await familyChecks(chat, process.env.ORDILO_QA_STORY || undefined);
    for (const line of lines) {
      const who = sender.parse(line.slice(0, line.indexOf(":")));
      const text = line.slice(line.indexOf(":") + 1).trim();
      const tap = /^#([1-3])$/.exec(text);
      const turn = chat.history.map(r => r.who).lastIndexOf(who) + 1;
      await chat.send(who, text, tap ? { turn, button: Number(tap[1]) } : undefined);
    }
    const success = checks.every(c => c.passed) && chat.history.every(row => row.status === "answered");
    const report = { success, ...budget(), checks, history: chat.history, state: await chat.state() };
    const path = "test-results/ordilo/qa-" + randomUUID() + ".json";
    writeFileSync(path, JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    for (const [i, row] of chat.history.entries()) {
      process.stdout.write("\n" + (i + 1) + " " + row.who + " › " + row.input + "\n");
      for (const reply of row.replies) process.stdout.write("Ordilo › " + reply.text +
        reply.buttons.map((b, j) => " [#" + (j + 1) + " " + b + "]").join("") + "\n");
      if (row.status !== "answered") process.stdout.write(row.status + "\n");
    }
    const summary = checks.length ? checks.filter(c => c.passed).length + "/" + checks.length + " Checks · " : "";
    process.stdout.write("\n" + summary + report.requests + " Modellanfragen · " + path + "\n");
    if (!success) throw Error("Unvollständiger Lauf oder fehlgeschlagene Prüfung. Siehe QA-Bericht.");
    return;
  }

  const socket = createConnection(socketPath);
  await once(socket, "connect");
  const closed = once(socket, "close");
  const close = await startQA(new StdioServerTransport(socket, socket), fresh, budget);
  await closed;
  await close();
}

export async function startQA(transport: Transport, fresh: () => Promise<Chat>, budget: Budget) {
  let chat = await fresh();
  const server = new McpServer({ name: "ordilo-whatsapp-qa", version: "1.0.0" });
  // A single worker drains the entire queue, including other family members.
  let pending = Promise.resolve();
  function serial(work: () => Promise<unknown>) {
    const result = pending.then(work);
    pending = result.then(() => undefined, () => undefined);
    return result.then(value => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] }),
      () => ({ isError: true, content: [{ type: "text" as const, text: "QA-Befehl fehlgeschlagen. Eingabe und Testlauf prüfen." }] }));
  }
  server.registerTool("send_message", {
    description: "Send synthetic text to local Ordilo. No Meta delivery. Never supply real data.",
    inputSchema: { who: sender, text: z.string().trim().min(1).max(1500) },
  }, ({ who, text }) => serial(() => chat.send(who, text)));
  server.registerTool("tap_button", {
    description: "Tap a button from the sender’s own reply. Turn and button numbers start at one.",
    inputSchema: { who: sender, turn: z.number().int().positive(), button: z.number().int().min(1).max(3) },
  }, ({ who, turn, button }) => serial(() => chat.send(who, "", { turn, button })));
  server.registerTool("get_conversation", {
    description: "Read synthetic QA turns across both chats with timings and model status.", inputSchema: {},
  }, () => serial(async () => ({ history: chat.history, ...budget() })));
  server.registerTool("get_backend_state", {
    description: "Read shared notes, manual shopping items and tasks from the disposable family.", inputSchema: {},
  }, () => serial(chatState));
  async function chatState() { return { ...await chat.state(), ...budget() }; }
  server.registerTool("reset_conversation", {
    description: "Switch to a fresh family, clearing both test chats. The model budget does not reset.", inputSchema: {},
  }, () => serial(async () => { chat = await fresh(); return chatState(); }));
  server.registerTool("run_test_suite", {
    description: "Check family context, private notes and shopping in a new family, or replay a story S001–S100.",
    inputSchema: { story: z.string().regex(/^S(?:00[1-9]|0[1-9][0-9]|100)$/).optional() },
  }, ({ story }) => serial(async () => {
    const suite = await fresh();
    const checks = await familyChecks(suite, story);
    return { success: checks.every(c => c.passed), checks, history: suite.history, ...budget() };
  }));
  await server.connect(transport);
  return async () => { await pending; await server.close(); };
}
