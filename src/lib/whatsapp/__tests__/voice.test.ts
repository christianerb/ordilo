// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { voiceNote } from "../media";
import { validVoiceNote } from "../opus";
import { transcribeNote } from "../voice";
import { silence, whatsappSilence } from "./voice-fixture";

const { consent, reserve, download, transcribe } = vi.hoisted(() => ({
  consent: vi.fn(), reserve: vi.fn(), download: vi.fn(), transcribe: vi.fn(),
}));
vi.mock("@/lib/ai/consent", () => ({ getAiDataSharingStatus: consent }));
vi.mock("@/lib/ai/voice-rate-limit", () => ({ reserveVoiceTranscription: reserve }));
vi.mock("../media", async load => ({ ...await load<typeof import("../media")>(), downloadMedia: download }));
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_: unknown, run: () => unknown) => run(), meteredOpenAIFetch: transcribe,
}));
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("validates the stream, codec, duration and end of an Ogg voice note", () => {
  expect(validVoiceNote(silence)).toBe(true);
  const long = Buffer.from(silence);
  long.writeBigInt64LE(121n * 48000n, long.lastIndexOf("OggS") + 6);
  const wrong = Buffer.from(silence);
  wrong.write("NotAudio", wrong.indexOf("OpusHead"));
  for (const data of [long, wrong, Buffer.alloc(0), silence.subarray(0, -1), Buffer.concat([silence, silence])]) {
    expect(validVoiceNote(data)).toBe(false);
  }
});

it("accepts a WhatsApp stream without EOS only at a complete packet boundary", () => {
  expect(validVoiceNote(whatsappSilence)).toBe(true);
  const last = whatsappSilence.lastIndexOf("OggS");
  const incomplete = Buffer.concat([whatsappSilence, Buffer.alloc(252)]);
  incomplete[last + 26 + incomplete[last + 26]] = 255;
  const missingPosition = Buffer.from(whatsappSilence);
  missingPosition.writeBigInt64LE(-1n, last + 6);
  for (const bad of [incomplete, missingPosition, whatsappSilence.subarray(0, -1), whatsappSilence.subarray(0, last)]) {
    expect(validVoiceNote(bad)).toBe(false);
  }
});

it.each([silence, whatsappSilence])("distinguishes empty packets from zero terminators", note => {
  const page = note.lastIndexOf("OggS");
  const header = Buffer.from(note.subarray(0, page + 27));
  header[page + 26] = 2;
  expect(validVoiceNote(Buffer.concat([header, Buffer.from([3, 0]), Buffer.alloc(3)]))).toBe(false);
  expect(validVoiceNote(Buffer.concat([header, Buffer.from([255, 0]), Buffer.alloc(255)]))).toBe(true);
});

it.each(["declined", "quota", "revoked", "lost", "timeout", "provider", "validation", "memory", "stop", "empty", "long", "lookup", "ok"])(
  "gates the transcription and never logs contents for %s", async mode => {
    vi.stubEnv("OPENAI_API_KEY", crypto.randomUUID());
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    consent.mockResolvedValueOnce(mode === "declined" ? "declined" : "granted")
      .mockResolvedValue(mode === "revoked" ? "declined" : "granted");
    reserve.mockResolvedValue({ allowed: mode !== "quota" });
    download.mockResolvedValue(mode === "validation" ? null : silence);
    const text = mode === "lookup" ? "Was hast du dir über Schwimmen gemerkt?" : mode === "memory" ? "Vergiss alles" : mode === "stop" ? "Stopp" :
      mode === "empty" ? " " : mode === "long" ? "a".repeat(1501) : "Pack bitte den Picknickkorb ein.";
    if (mode === "timeout") transcribe.mockRejectedValue(Error(text));
    else transcribe.mockResolvedValue(Response.json({ text }, { status: mode === "provider" ? 503 : 200 }));
    const media = voiceNote.parse({ id: "123", mime_type: "audio/ogg; codecs=opus", sha256: "a".repeat(64) });
    const result = await transcribeNote({} as never, {} as never, { actor: "actor", family: "family" }, media, async () => mode !== "lost");
    expect(download).toHaveBeenCalledTimes(["declined", "quota"].includes(mode) ? 0 : 1);
    expect(transcribe).toHaveBeenCalledTimes(["declined", "quota", "revoked", "lost", "validation"].includes(mode) ? 0 : 1);
    if (mode === "ok" || mode === "lookup") {
      expect(result).toEqual({ text });
      expect(transcribe.mock.calls[0][1].body.has("language")).toBe(false);
      expect(info.mock.calls).toEqual([["whatsapp.voice_processed", {
        downloadMs: expect.any(Number), transcriptionMs: expect.any(Number), ms: expect.any(Number),
      }]]);
    }
    else expect(result).toEqual({ error: expect.any(String) });
    if (mode === "provider" || mode === "validation") {
      const fields = mode === "provider" ? { stage: "transcription", status: 503 } : { stage: "validation" };
      expect(warn.mock.calls).toEqual([["whatsapp.voice_failed", { ...fields, ms: expect.any(Number) }]]);
    }
    expect(JSON.stringify(warn.mock.calls)).not.toContain("Picknickkorb");
  });

it.each([
  [" Milch", -4, true],
  [" 2", -5, true],
  [" Milch", -1, false],
  ["!", -9, false],
  [" ", -9, false],
] as const)("checks the token %s at log probability %d before routing", async (token, logprob, retry) => {
  vi.stubEnv("OPENAI_API_KEY", crypto.randomUUID());
  consent.mockResolvedValue("granted");
  reserve.mockResolvedValue({ allowed: true });
  download.mockResolvedValue(silence);
  const text = "Setz 2 Liter Milch auf die Liste!";
  transcribe.mockResolvedValue(Response.json({ text, logprobs: [{ token, logprob }] }));
  const media = voiceNote.parse({ id: "123", mime_type: "audio/ogg; codecs=opus", sha256: "a".repeat(64) });
  const result = await transcribeNote({} as never, {} as never, { actor: "actor", family: "family" }, media, async () => true);
  expect(transcribe.mock.calls[0][1].body.get("include[]")).toBe("logprobs");
  expect(result).toEqual(retry ? { error: expect.stringContaining("unsicher") } : { text });
});

it("never routes an aligned uncertain transcript as a command", async () => {
  vi.stubEnv("OPENAI_API_KEY", crypto.randomUUID());
  consent.mockResolvedValue("granted");
  reserve.mockResolvedValue({ allowed: true });
  download.mockResolvedValue(silence);
  const tokens = ["Llama a", " Nuria", " mañana"];
  transcribe.mockResolvedValue(Response.json({
    text: tokens.join(""), logprobs: tokens.map((token, i) => ({ token, logprob: i === 1 ? -5 : 0 })),
  }));
  const media = voiceNote.parse({ id: "123", mime_type: "audio/ogg; codecs=opus", sha256: "a".repeat(64) });
  const result = await transcribeNote({} as never, {} as never, { actor: "actor", family: "family" }, media, async () => true);
  expect(result).toEqual({ gaps: "Llama a […] mañana" });
});
