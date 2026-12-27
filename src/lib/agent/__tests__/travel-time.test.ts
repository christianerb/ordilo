import { afterEach, expect, it, vi } from "vitest";
import { converse } from "../assistant";
import { publicProfile } from "../conversation";
import { runLoop } from "../loop";
import { travelTime } from "../travel-time";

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

it("checks a missed train locally during a rollback", async () => {
  vi.stubEnv("ORDILO_SEMANTIC_TURNS", "0");
  vi.mocked(runLoop).mockClear();
  const result = await converse({ ...request, previous });
  expect(result?.text).toBe("Nein, ihr wärt um 18:15 Uhr da, zehn Minuten zu spät.");
  expect(result?.refs?.exchange).toMatchObject({
    earlier: [next(train)],
    question: leave,
    answer: result?.text,
  });
  expect(runLoop).not.toHaveBeenCalled();
});
it("resolves a spoken reference against the stated departure only during a rollback", async () => {
  vi.stubEnv("ORDILO_SEMANTIC_TURNS", "0");
  const recent = [next(port), next(path)];
  const result = await converse({
    ...request,
    text: take,
    previous: { ...previous, question: path, earlier: [next(port)] },
  });
  expect(result?.text).toBe(
    "Selbst wenn ihr um 16:42 Uhr schon am Bahnsteig wärt, kämt ihr frühestens um 16:54 Uhr an. Das ist zu spät.",
  );
  for (const time of ["zehn vor sechs", "16:55", "17:50"])
    expect(travelTime(take.replace("zehn vor fünf", time), recent, received)).toBeUndefined();
});
it.each([
  ["17:44", "eine Minute."],
  ["17:45", "zu knapp"],
  ["17:46", "eine Minute zu spät"],
  ["17:30", "15 Minuten."],
])("handles clock boundaries at %s", (start, expected) => {
  expect(travelTime(train + " " + leave.replace("17:55", start), [], received)).toContain(expected);
});
it("does not promise a connection when given a lower bound", () => {
  const question =
    "Wir sind um 8:00 Uhr da. Der Bus fährt um 8:30 Uhr ab. Wir brauchen mindestens 15 Minuten zum Bus. Schaffen wir das?";
  expect(travelTime(question, [], received)).toBe(
    "Ihr wärt frühestens um 08:15 Uhr da. Bis zur Abfahrt bleiben höchstens 15 Minuten.",
  );
});
it.each([
  train.replace("18:05", "00:05"),
  train.replace("18:05", "18:65"),
  train.replace("20 Minuten", "20 bis 30 Minuten"),
  train.replace("zum Gleis", "zum Steg"),
  train + " Oder vielleicht 20:05 Uhr.",
  train + " Das war gestern.",
])("leaves ambiguous situations alone (%s)", (text) => {
  expect(travelTime(leave, [next(text)], received)).toBeUndefined();
});
it("does not reuse a plan across a topic change, a midnight or an extra request", () => {
  expect(travelTime(leave, [next(train), next("Und was essen wir?")], received)).toBeUndefined();
  expect(travelTime(leave, [next(train)], "2026-03-23T23:01:00Z")).toBeUndefined();
  expect(travelTime(leave + " Trag das bitte ein?", [next(train)], received)).toBeUndefined();
});
it.each([
  { isolated: true },
  { profile: { ...profile, revision: "00000000-0000-4000-8000-000000000001" } },
  { received: "2026-03-23T06:30:00Z" },
])("respects the conversation boundary %j", async (override) => {
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "answer", text: "Welche Verbindung meinst du?" });
  const result = await converse({ ...request, previous, ...override });
  expect(result?.text).toBe("Welche Verbindung meinst du?");
});

it.each(["an der Haltestelle", "am Bahnhof", "da"])(
  "does not invent a transfer from %s to the platform",
  async (place) => {
    const statement = port.replace("am Bahnhof", place);
    const duration = "Vom Bahnsteig sind es fünf Minuten zu Fuß bis zum Steg.";
    const text = statement + " " + duration + " Schaffen wir das?";
    expect(travelTime(text, [], received)).toBeUndefined();
    expect(travelTime(take, [next(statement), next(duration)], received)).toBeUndefined();
    vi.mocked(runLoop).mockResolvedValueOnce({ kind: "answer", text: "Wann seid ihr am Bahnsteig?" });
    const result = await converse({ ...request, text });
    expect(result?.text).toBe("Wann seid ihr am Bahnsteig?");
  },
);

it.each([
  ["am Bahnsteig", "Vom Bahnsteig"],
  ["am Bahnhof", "Vom Bahnhof"],
  ["an der Haltestelle", "Von der Haltestelle"],
])("uses a matching walk from %s", (place, origin) => {
  const statement = port.replace("am Bahnhof", place);
  const duration = origin + " sind es fünf Minuten zu Fuß bis zum Steg.";
  expect(travelTime(take, [next(statement), next(duration)], received)).toBe(
    "Ihr wärt um 16:47 Uhr da. Bis zur Abfahrt bleiben drei Minuten.",
  );
});
it("never substitutes a bus stop for the platform even when already late", () => {
  expect(
    travelTime(take, [next(port.replace("am Bahnhof", "an der Haltestelle")), next(path)], received),
  ).toBeUndefined();
});
