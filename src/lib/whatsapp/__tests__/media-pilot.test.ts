// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import hashes from "../../../../tests/whatsapp/hashes.json";
import { passages } from "@/lib/agent/document-answer";
import { generateEmbeddings } from "@/lib/ai/embeddings";
import { runOcr } from "@/lib/ai/ocr";
import { begin, converse } from "@/lib/week/conversation";
import { gaps } from "@/lib/week/draft";
import { extractDraft } from "@/lib/week/extract";
import { emptyPlan } from "@/lib/week/model";
import { candidate } from "@/lib/week/talk";
import { fileSearchTerm, yearClue } from "../file-search";
import { attachment, downloadMedia, voiceNote } from "../media";
import { spokenRequest } from "../spoken";
import { transcribeNote } from "../voice";

vi.mock("@/lib/ai/consent", () => ({ getAiDataSharingStatus: async () => "granted" }));
vi.mock("@/lib/ai/voice-rate-limit", () => ({ reserveVoiceTranscription: async () => ({ allowed: true }) }));
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: (...args: Parameters<typeof fetch>) => fetch(...args),
}));

const live = process.env.ORDILO_MEDIA_PILOT === "1";
const network = globalThis.fetch;
const config = {
  number: "10000000000",
  phoneId: "123",
  access: "mock",
  key: "",
  secret: "",
  verify: "",
  version: "v27.0",
};
const auth = { actor: randomUUID(), family: randomUUID() };
const names = Object.keys(hashes) as (keyof typeof hashes)[];
const notes = names.filter((n) => n.endsWith(".ogg"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function fixture(name: keyof typeof hashes, reference?: string) {
  const bytes = readFileSync("tests/whatsapp/" + name);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  expect(sha256).toBe(hashes[name]);
  const mime_type = name.endsWith(".ogg")
    ? "audio/ogg; codecs=opus"
    : name.endsWith(".jpg")
      ? "image/jpeg"
      : "application/pdf";
  const meta = {
    id: "42",
    sha256,
    mime_type,
    file_size: bytes.length,
    url: "https://lookaside.fbsbx.com/fixture",
  };
  // No real Meta requests, family storage, custom provider endpoints or redirects.
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === "https://graph.facebook.com/v27.0/42?phone_number_id=123") return Response.json(meta);
    if (url === meta.url) return new Response(new Uint8Array(bytes));
    if (reference !== undefined && url === "https://api.openai.com/v1/audio/transcriptions") {
      if (!(init?.body instanceof FormData)) throw Error("Missing audio");
      const file = init.body.get("file");
      if (!(file instanceof Blob)) throw Error("Missing voice attachment");
      expect(
        createHash("sha256")
          .update(new Uint8Array(await file.arrayBuffer()))
          .digest("hex"),
      ).toBe(sha256);
      return Response.json({ text: reference });
    }
    if (
      live &&
      /^https:\/\/(?:api\.openai\.com\/v1\/(?:audio\/transcriptions|embeddings|responses)|www\.datalab\.to\/api\/v1\/convert(?:\/[a-zA-Z0-9_-]+)?)$/u.test(
        url,
      )
    )
      return network(input, { ...init, redirect: "error" });
    throw Error("Unexpected media pilot destination");
  });
  return mime_type.startsWith("audio") ? voiceNote.parse(meta) : attachment.parse(meta);
}

it.each(names)("accepts genuine media bytes and rejects mismatched hashes for %s", async (name) => {
  const media = fixture(name);
  const body = await downloadMedia(config, media);
  expect(body?.length).toBeGreaterThan(1000);
  expect(await downloadMedia(config, { ...media, sha256: "0".repeat(64) })).toBeNull();
});

function checkLetter(text: string) {
  const term = fileSearchTerm("Hast du noch den Elternbrief von 2019?");
  expect(yearClue(term!)).toEqual({ term: "Elternbrief", year: 2019, sentOnly: false });
  const evidence = passages([{ page_number: 1, ocr_markdown: text }], "Wann fährt der Bus nach Husum ab?");
  expect(evidence.some((p) => p.page === 1 && /Bus.*08:15/u.test(p.text))).toBe(true);
  expect(evidence.some((p) => /07:45.*Schulhof/u.test(p.text))).toBe(true);
}

it("keeps meeting and departure distinct in OCR evidence", () => {
  checkLetter(readFileSync("tests/whatsapp/ocr.txt", "utf8"));
});

async function checkNote(name: keyof typeof hashes, reference?: string) {
  if (reference !== undefined) vi.stubEnv("OPENAI_API_KEY", randomUUID());
  if (!process.env.OPENAI_API_KEY) throw Error("Missing OpenAI configuration");
  const media = voiceNote.parse(fixture(name, reference));
  const result = await transcribeNote({} as never, config, auth, media, async () => true);
  if (name === "05-privat.ogg") {
    expect(result).toEqual({ error: expect.stringContaining("nichts mit der Familie geteilt") });
    return;
  }
  if ("error" in result) throw Error(result.error);
  if ("gaps" in result) throw Error("Uncertain voice fixture");
  const text = result.text;
  const today = "2026-03-23";
  const send = (raw: string, plan = emptyPlan()) => {
    expect(candidate(raw)).toBeTruthy();
    const start = begin(raw, today).day;
    return converse(
      plan,
      { id: randomUUID(), actor: auth.actor, today, start, events: [], members: [] },
      raw,
      true,
      undefined,
      undefined,
      true,
    );
  };
  switch (name) {
    case "01-einkaufen.ogg":
      expect(send(text)?.plan.manual.map((i) => i.name.toLowerCase())).toEqual(["milch", "brot"]);
      break;
    case "02-vorlesen.ogg":
      expect(
        spokenRequest({
          command: "text",
          text,
          to: config.number,
          messageId: "42",
          voice: media,
        }),
      ).toBe("einkaufsliste");
      break;
    case "03-planen.ogg":
      expect(send(text)).toMatchObject({ action: "fill", card: { day: "2026-03-30" } });
      break;
    case "04-suchen.ogg":
      expect(fileSearchTerm(text)?.toLowerCase()).toBe("schulfahrt");
      break;
    case "06-einkauf.ogg":
      expect(send(text, send("Familieneinkauf: Milch")!.plan)?.action).toBe("claim");
      break;
    default:
      throw Error("Missing voice scenario");
  }
}

const commands = [
  "Setzt bitte Milch und Brot auf die Einkaufsliste.",
  "Ließ mir bitte die Einkaufsliste vor.",
  "Plane unser Essen für nächste Woche.",
  "Suche in meinen Dateien nach Schulfahrt.",
  "Nur für mich, bitte nicht teilen.",
  "Ich übernehme beim Einkauf Milch.",
];
it.each(notes)("routes the reference transcript for %s", (name) =>
  checkNote(name, commands[notes.indexOf(name)]),
);

it.runIf(live).each(notes)(
  "transcribes and routes %s with the configured model",
  (name) => checkNote(name),
  20000,
);

it.runIf(live)(
  "recognizes a scan, ranks it by meaning, and reconciles the photographed receipt",
  async () => {
    if (!process.env.OPENAI_API_KEY || !process.env.DATALAB_API_KEY)
      throw Error("Missing OCR or OpenAI configuration");
    const scan = await downloadMedia(config, fixture("07-schule-2019.pdf"));
    const photo = await downloadMedia(config, fixture("08-kassenbon.jpg"));
    if (!scan || !photo) throw Error("Invalid pilot media");
    const result = await runOcr(new Blob([new Uint8Array(scan)], { type: "application/pdf" }), "scan.pdf");
    checkLetter(result.full_markdown);
    const receipt = await extractDraft(
      auth.actor,
      "receipt",
      "photo",
      "",
      "2026-03-23",
      undefined,
      "data:image/jpeg;base64," + photo.toString("base64"),
    );
    expect(gaps(receipt)).toEqual([]);
    expect(receipt).toMatchObject({ day: "2024-05-12", total: 390 });
    expect(receipt.lines.map((l) => [l.name.toLowerCase(), l.amount, l.unit, l.cents])).toEqual([
      ["milch", 1000, "ml", 120],
      ["milch", 1000, "ml", 120],
      ["nudeln", 500, "g", 150],
    ]);
    const [query, letter, other] = await generateEmbeddings(
      [
        "Welche Kleidung brauchen die Kinder bei Regen auf dem Schulausflug?",
        result.full_markdown,
        receipt.title + " " + receipt.lines.map((l) => l.name).join(" "),
      ].map((text, index) => ({ text, index })),
    );
    const score = (v: number[]) => v.reduce((sum, n, i) => sum + n * query[i], 0);
    expect(score(letter)).toBeGreaterThan(score(other));
  },
  240000,
);
