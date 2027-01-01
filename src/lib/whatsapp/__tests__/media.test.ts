// @vitest-environment node
import { createHash, randomBytes } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { downloadMedia, attachment } from "../media";
import { open } from "../config";
import { parseMessages } from "../messages";
import { passages } from "@/lib/agent/document-answer";

const config = { phoneId: "123", number: "49123456789", version: "v23.0",
  access: "", verify: "", secret: "", key: randomBytes(32).toString("hex") };
const bytes = Buffer.from("%PDF-1.6\nfile");
const media = attachment.parse({ id: "234", mime_type: "application/pdf", sha256: createHash("sha256").update(bytes).digest("base64") });
const info = { ...media, url: "https://lookaside.fbsbx.com/whatsapp_business/attachments/file", file_size: bytes.length };
afterEach(() => vi.unstubAllGlobals());

it("keeps only encrypted, validated metadata and never treats captions as commands", () => {
  const [row] = parseMessages(config, { object: "whatsapp_business_account", entry: [{ changes: [{
    field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: config.phoneId },
      messages: [{ from: config.number, id: "file", timestamp: "1800000000", type: "document",
        document: { ...media, caption: "Stopp", filename: "Familie.pdf", url: "https://example.org" } }] },
  }] }] });
  expect(row.command).toBe("other");
  expect(JSON.stringify(row)).not.toContain(media.sha256);
  const input = open(config, "inbox:" + row.event_id, row.sealed);
  expect(input).toMatchObject({ media, text: "" });
  expect(JSON.stringify(input)).not.toContain("Familie.pdf");
});

it.each([{ url: "https://lookaside.fbsbx.com.example.org/test" }, { id: "999" }, { file_size: 4194305 },
  { url: "http://lookaside.fbsbx.com/media" }, { mime_type: "image/png" }, { sha256: "0".repeat(64) }])(
  "stops before the second request on unexpected metadata", async patch => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ ...info, ...patch }));
    vi.stubGlobal("fetch", fetcher);
    expect(await downloadMedia(config, media)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith("https://graph.facebook.com/v23.0/234?phone_number_id=123",
      expect.objectContaining({ redirect: "error", cache: "no-store" }));
  });

it.each([Buffer.concat([bytes, bytes]), Buffer.alloc(bytes.length), bytes.subarray(2)])("rejects changed bytes", async body => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(info)).mockResolvedValueOnce(new Response(body)));
  expect(await downloadMedia(config, media)).toBeNull();
});

it("omits credential and link lines from answer choices", () => {
  expect(passages([{ page_number: 3, ocr_markdown: "PIN: 9988\nhttps://example.org\nStart um 19 Uhr." }], "Wann?"))
    .toEqual([{ page: 3, text: "Start um 19 Uhr." }]);
});

it("acknowledges abandoned uploads only after successful storage cleanup", async () => {
  const { cleanUploads } = await import("../upload-cleanup");
  const paths = ["example"];
  const rpc = vi.fn().mockResolvedValue({ data: paths });
  const remove = vi.fn().mockResolvedValueOnce({ error: new Error("offline") }).mockResolvedValueOnce({ error: null });
  const client = { rpc, storage: { from: () => ({ remove }) } } as unknown as Parameters<typeof cleanUploads>[0];
  await cleanUploads(client);
  expect(rpc).toHaveBeenCalledTimes(1);
  await cleanUploads(client);
  expect(remove).toHaveBeenCalledTimes(2);
  expect(rpc).toHaveBeenLastCalledWith("wa_removed_uploads", { paths });
});

it.each([
  ["Bis wann muss ich bezahlen?", false, { question: "Bis wann muss ich bezahlen?" }],
  ["Was muss ich mitbringen?", true, undefined],
  ["Save this", true, undefined],
  ["Wann ist der Termin, bitte niemandem zeigen?", false, { question: "Wann ist der Termin, bitte niemandem zeigen?" }],
  ["When is it due", false, { question: "When is it due" }],
  ["Termin aus dem Brief: Klassenfahrt", false, undefined],
  ["Führe eine Zahlung aus?", false, undefined],
  ["Nicht speichern", true, { skip: true }],
  ["Privat: Rechnung", false, { skip: true }],
  ["Bitte nicht speichern", false, { skip: true }],
] as const)("isolates media captions from commands: %s", (caption, forwarded, expected) => {
  const [row] = parseMessages(config, { object: "whatsapp_business_account", entry: [{ changes: [{
    field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: config.phoneId },
      messages: [{ from: config.number, id: "file", timestamp: "1800000000", type: "document",
        context: { forwarded }, document: { ...media, caption } }] },
  }] }] });
  expect(row.command).toBe("other");
  expect(JSON.stringify(row)).not.toContain(caption);
  const input = open(config, "inbox:" + row.event_id, row.sealed);
  expect(input).toMatchObject({ media, text: "", command: "other" });
  expect((input as { caption?: unknown }).caption).toEqual(expected);
  if (!expected || !("skip" in expected)) expect(input).toHaveProperty("confirmUpload", true);
});

it.each([
  "Bitte speichere das nicht", "Das ist privat, bitte nicht ablegen", "Nicht in Ordilo speichern",
  "Nur lesen. Leg das bitte nicht ab", "Lade es nicht hoch, nicht speichern!",
  "Bitte NICHT\u200b speichern. Was muss ich tun?", "Do not share this with my family",
  "Please don’t save it", "Ne l'enregistre pas", "No lo guardes", "Non salvarlo",
  "Não guarde isso", "Niet opslaan", "Bunu kaydetme", "Не сохраняй", "不要保存",
  "x".repeat(650) + "\nBitte nicht ablegen",
])("intercepts privacy instructions before any forwarded caption question: %s", caption => {
  const [row] = parseMessages(config, { object: "whatsapp_business_account", entry: [{ changes: [{
    field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: config.phoneId },
      messages: [{ from: config.number, id: "file", timestamp: "1800000000", type: "document",
        context: { forwarded: true }, document: { ...media, caption, filename: "Familie.pdf" } }] },
  }] }] });
  const input = open(config, "inbox:" + row.event_id, row.sealed);
  expect(input).toMatchObject({ caption: { skip: true }, command: "other", text: "" });
  expect(input).not.toHaveProperty("filename");
});

it("keeps a display name inside the sealed envelope only", async () => {
  const { displayFilename } = await import("../media");
  const [row] = parseMessages(config, { object: "whatsapp_business_account", entry: [{ changes: [{
    field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: config.phoneId },
      messages: [{ from: config.number, id: "file", timestamp: "1800000000", type: "document",
        document: { ...media, filename: "Ärztlicher Brief.pdf" } }] },
  }] }] });
  expect(JSON.stringify(row)).not.toContain("Ärztlicher");
  expect(open(config, "inbox:" + row.event_id, row.sealed)).toMatchObject({ filename: "Ärztlicher Brief.pdf" });
  for (const unsafe of ["../secret.pdf", "dir\\name.pdf", "Buch.png", "hidden\u202e.exe.pdf", "abc\n.pdf"])
    expect(displayFilename(unsafe, media.mime_type)).toBeUndefined();
});
