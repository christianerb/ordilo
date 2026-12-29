import { afterEach, expect, it, vi } from "vitest";
import { converse } from "../assistant";
import { publicProfile } from "../conversation";
import { runLoop } from "../loop";

vi.mock("../loop", () => ({ runLoop: vi.fn() }));
const received = "2026-03-23T06:09:00Z";
const at = "2026-03-23T06:00:00Z";
const train = "Der Zug geht um 18:05 Uhr. Wir brauchen zu Fuß 20 Minuten bis zum Gleis.";
const leave = "Wenn wir um 17:55 Uhr losgehen, passt das doch locker, oder?";
const next = (text: string) => ({ text, at });
const port = "Wir sind um 16:42 Uhr am Bahnhof. Die Fähre geht um 16:50 Uhr.";
const path = "Vom Bahnsteig sind es mindestens zwölf Minuten zu Fuß bis zum Steg.";
const take = "Dann nehmen wir die Fähre um zehn vor fünf, ja?";
const profile = { preferences: publicProfile({ version: 1, notes: [] }), revision: null };
const request = { actor: "actor", text: leave, received, profile, reads: { list: vi.fn(), get: vi.fn() } };
const previous = {
  question: train,
  answer: "Ich dachte, ihr hättet noch eine Stunde.",
  received: at,
  revision: null,
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(runLoop).mockReset();
});

it("keeps the active language and the whole problem in the semantic path even for a known German pattern", async () => {
  const answer = "Llegaríais a las 18:15, diez minutos tarde.";
  vi.mocked(runLoop).mockResolvedValueOnce({ kind:"answer", text:answer, language:"es" });
  const result = await converse({ ...request, previous: { ...previous, language:"es" } });
  expect(runLoop).toHaveBeenCalledOnce();
  expect(vi.mocked(runLoop).mock.calls[0][1].conversation).toMatchObject({
    language:"es",
    current:leave,
    previous:{ question:train, answer:previous.answer },
  });
  expect(result?.text).toBe(answer);
  expect(result?.refs?.exchange.language).toBe("es");
});

it.each([take, "Et si on prenait le ferry de 16h55 ?", "Actually, the ferry is tomorrow."])(
  "passes the previous travel constraints through without a local verdict · %s", async text => {
    vi.mocked(runLoop).mockResolvedValueOnce({ kind:"answer", text:"…" });
    await converse({ ...request, text, previous: { ...previous, question: path, earlier: [next(port)] } });
    expect(vi.mocked(runLoop).mock.calls[0][1].conversation).toMatchObject({
      current: text, previous: { question: path }, earlier: [next(port)],
    });
  });
