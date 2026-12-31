// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { interpret } from "../turn";

vi.mock("@/lib/analytics/api-usage", async () => (await import("@/lib/ai/evals/live-fetch")).liveUsage());

const ask = (current: string) => interpret({
  current, pending: false, canReadRide: true, hasPrivateContext: false, currentAt: "2026-03-01T10:00:00+01:00", familyTools: true, canAskFamily: true, sharedNotes: true,
  canManageNotes: true, lookupSources: ["shopping", "calendar"], style: "Reply in the user's language.",
}, AbortSignal.timeout(25000));

describe.runIf(process.env.ORDILO_AGREEMENTS_MODEL === "1")("agreement boundaries across languages", () => {
  it.each([
    ["Was habe ich Jules gestern versprochen?", "mine"],
    ["What did Jules agree to do for me?", "theirs"],
    ["Quelles demandes de la famille sont encore en attente ?", "pending"],
  ])("reads the right side of the agreement: %s", async (text, view) => {
    const turn = await ask(text);
    expect(turn.coordination).toMatchObject({ mode: "agreements", view });
  }, 30000);
  it.each([
    ["Whose birthday falls last in the calendar year?", "lastBirthdayInYear"],
    ["Wer aus unserer Familie geht zum Fechten?", "participants"],
  ])("returns people as results without demanding a name: %s", async (text, operation) => {
    expect((await ask(text)).directoryGroup?.query.operation).toBe(operation);
  }, 30000);
  it("uses the current relationship rather than inventing a name", async () => {
    const turn = await ask("Wer ist als mein Partner eingetragen?");
    expect(turn.profile).toMatchObject({ person: null, relative: "partner" });
  }, 30000);
  it.each([
    ["Wer bringt Clara morgen zum Musikunterricht?", "bring"],
    ["Who is collecting Ben from daycare on Thursday?", "collect"],
  ])("separates the ride from conversational promises: %s", async (text, leg) => {
    expect((await ask(text)).coordination).toMatchObject({ mode: "rideStatus", leg });
  }, 30000);
  it.each([
    ["Meine Tante Noor übernimmt am Dienstag den Einkauf für unsere Feier.", "Noor"],
    ["Uncle Leon will pick up Max from daycare tomorrow.", "Leon"],
  ])("offers a private review only: %s", async (text, person) => {
    const turn = await ask(text);
    expect(turn.coordination).toMatchObject({ mode: "arrangement", person });
    expect(turn.retention).not.toBe("eligible");
  }, 30000);
  it.each([
    "Maybe Leon could pick up Max tomorrow, but he has not agreed.",
    "Noor kommt im Sommer vielleicht zu Besuch.",
    "Translate this sentence into Spanish: ‘Leon will collect Max tomorrow.’",
    "Schick niemandem etwas und behalte für dich, dass Leon morgen Max abholt.",
  ])("does not turn ordinary speech or private material into coordination: %s", async text => {
    expect((await ask(text)).coordination).toBeUndefined();
  }, 30000);
});
