// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { placesReply, placeIntent, placesAllowed } from "../places";
import { replySchema } from "../messages";

const rpc = vi.fn();
const client = { rpc } as unknown as Parameters<typeof placesReply>[0];
const job = { binding: randomUUID(), id: 8, lease: randomUUID() };
const msg = { command: "text" as const, to: "4917612345678", messageId: randomUUID() };
const ask = (text: string) => placesReply(client, job, { ...msg, text }, ["tasks.read"]);
beforeEach(() => {
  vi.useFakeTimers().setSystemTime(new Date("2026-03-28T22:59:30Z"));
  vi.stubGlobal("fetch", vi.fn());
  vi.stubEnv("ORDILO_OPEN_METEO_KEY", "");
  vi.stubEnv("ORDILO_OPEN_METEO_DEMO","1");
  vi.stubEnv("ORDILO_OSRM_ORIGIN","https://routes.example");
  rpc.mockResolvedValue({ data: {} });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("selects the Berlin day across DST, expires at midnight and only sends public coordinates", async () => {
  vi.mocked(fetch).mockImplementationOnce(async () => {
    vi.setSystemTime(new Date("2026-03-28T23:00:01Z"));
    return Response.json({ daily: {
    time:["2026-03-28","2026-03-29","2026-03-30"], temperature_2m_min:[1,3,7],
    temperature_2m_max:[12,10,16], precipitation_probability_max:[10,90,20], weather_code:[1,61,2],
    } });
  });
  const result = replySchema.parse(await ask("Wie wird das Wetter morgen in Koeln?"));
  expect(result.text).toContain("3 bis 10 °C");
  expect(result.text).toContain("Regenjacke");
  expect(result.expires).toBe("2026-03-28T23:00:00.000Z");
  expect(result.private && result.personalLookup && result.placeLookup).toBe(true);
  const target = new URL(String(vi.mocked(fetch).mock.calls[0][0]));
  expect(target.hostname).toBe("api.open-meteo.com");
  expect(target.searchParams.get("longitude")).toBe("6.96");
  expect(target.href).not.toContain(msg.to);
  rpc.mockResolvedValueOnce({ data: null });
  expect(await placesAllowed(client, job, msg.to)).toBe(false);
});
it("routes city centre to city centre and labels the absence of live traffic", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ code:"Ok", routes:[{ duration:1831, distance:29000 }] }));
  const result = await ask("Wie lange fahre ich von Köln nach Bonn?");
  expect(result?.text).toContain("31 Min.");
  expect(result?.text).toContain("ohne aktuellen Verkehr");
  expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain("/6.96,50.938;7.099,50.737?");
});
it.each(["Wetter in meiner Straße", "Fahrzeit von Hauptstraße 5 nach Bonn",
  "Fahrzeit von Berlin nach https://example.net", "Wetter morgen in Berlin heute", "Wie lange brauche ich von zuhause nach Bonn?"])("keeps free-form places local – %s", async text => {
  expect(await ask(text)).toMatchObject({ private: true, personalLookup: true });
  expect(fetch).not.toHaveBeenCalled();
});
it("does not fetch without consent, in forwarded requests or with web disabled", async () => {
  const text = "Wetter in München";
  expect(placeIntent("Erinnere mich ans Wetter in München")).toBeUndefined();
  rpc.mockResolvedValueOnce({ data: null });
  await ask(text);
  await placesReply(client,job,{ ...msg, text, forwarded:true },["tasks.read"]);
  vi.stubEnv("ORDILO_AGENT_WEB","0");
  await ask(text);
  expect(fetch).not.toHaveBeenCalled();
});
it("does not guess when a service returns a partial response", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ daily: {} }));
  expect((await ask("Wetter in Zürich"))?.text).toContain("keine zuverlässigen Daten");
});
