// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { interpret, type ConversationInput } from "../turn";

vi.mock("@/lib/analytics/api-usage", async () => (await import("@/lib/ai/evals/live-fetch")).liveUsage());

const ask = (current: string, context: Partial<ConversationInput> = {}) => interpret({
  current, pending: false, canReadRide: true, hasPrivateContext: false, currentAt: "2026-03-01T10:00:00+01:00", familyTools: true, canAskFamily: true, sharedNotes: true,
  canManageNotes: true, lookupSources: ["shopping", "calendar"], style: "Reply in the user's language.", ...context,
}, AbortSignal.timeout(25000));

describe.runIf(process.env.ORDILO_AGREEMENTS_MODEL === "1")("agreement boundaries across languages", () => {
  it.each([
    ["Zeig mir bitte einmal das Morgenbriefing, ohne etwas umzustellen.", "today"],
    ["Show me tomorrow's agenda without touching my preferences.", "tomorrow"],
  ])("separates a one-time digest from its settings: %s", async (text, period) => {
    const turn = await ask(text, { canBrief: true, canSetSchedule: true, canAdvise: true });
    expect(turn.briefing).toMatchObject({ period });
    expect(turn.advisor).toBeUndefined();
  }, 30000);
  it.each([
    ["Und noch drei Kiwis.", "propose"],
    ["Also a bag of lentils, please.", "propose"],
    ["Which items are still missing?", "lookup"],
    ["Verschieb meine Aufgabe zum Reifenwechsel auf Montag.", "tasks"],
  ])("separates list additions, reads and a new topic: %s", async (text, mode) => {
    const turn = await ask(text, { previousList: "shopping", hasPrivateContext: true });
    expect(turn.mode).toBe(mode);
    if (mode === "propose" || mode === "tasks") expect(turn.stance).toBe("request");
  }, 30000);
  it.each([
    ["Die Birnen liegen jetzt im Einkaufswagen.", "collected"],
    ["I've already picked up the oats at the store.", "collected"],
    ["Nele ist krank.", "absencePreview"],
    ["Milo ne sera pas à la crèche demain.", "absencePreview"],
  ])("offers a private preview for a first-hand household update: %s", async (text, mode) => {
    expect((await ask(text)).householdPreview?.mode).toBe(mode);
  }, 30000);
  it.each([
    "Wer besorgt die Birnen?", "I did not buy tea.", "Wenn Lara morgen krank ist, wäre das schwierig.",
    "My son Ari was sick last week and is fine now.",
  ])("never treats a question, denial or hypothetical as an update: %s", async text => {
    expect((await ask(text)).householdPreview).toBeUndefined();
  }, 30000);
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
  it.each([
    ["Und in welchem Jahr wurde Jo geboren?", "Jo", "birthday"],
    ["When does Li's swimming class begin?", "Li", "routine"],
  ] as const)("uses the new named subject even after a short aside: %s", async (text, person, profileTopic) => {
    const turn = await ask(text, { otherProfileMention: true, profileTopic });
    expect(turn.referenceBasis).toBe("named");
    expect(turn).toMatchObject({ profile: { person, field: profileTopic, relative: null } });
  }, 30000);
  it.each([
    ["Kennst du das Geburtsdatum von unserem Mika?", "Mika"],
    ["When was our Robin born?", "Robin"],
  ])("keeps a named person on the opening turn without assuming kinship: %s", async (text, person) => {
    const turn = await ask(text, { otherProfileMention: true });
    expect(turn).toMatchObject({ referenceBasis: "named", profile: { field: "birthday", person, relative: null } });
  }, 30000);
  it.each([
    ["Nein, lieber erst übermorgen.", "2026-03-03"],
    ["Make that tomorrow instead.", "2026-03-02"],
    ["Did Alex already agree to take it on?", null],
  ] as const)("separates time corrections from other questions: %s", async (text, day) => {
    const result = await ask(text, { pending: true, taskDraft: "current", pendingKind: "task" });
    if (day) expect(result.draftTiming?.day).toBe(day);
    else expect(result.draftTiming).toBeUndefined();
  }, 30000);
  it.each([
    ["Könntest du mir dasselbe für Kim sagen?", "Kim", "birthday"],
    ["And the same for Ezra?", "Ezra", "school"],
  ] as const)("repeats a withheld attribute for a new person: %s", async (text, person, profileTopic) => {
    const turn = await ask(text, { otherProfileMention: true, profileTopic, hasPrivateContext: true });
    expect(turn).toMatchObject({ repeatPerson: person, referenceBasis: "named" });
  }, 30000);
  it("keeps a note follow-up on its source and prefers a directly supplied answer", async () => {
    expect((await ask("Which drawer exactly?", { localRecall: true, hasPrivateContext: true,
      previousLookup: "familyContext", previous: { question: "Where are the spare keys?", answer: "" } })).mode)
      .toBe("familyNotes");
    expect((await ask("Wo steht das Rad jetzt?", { localRecall: true,
      previous: { question: "Das Rad steht jetzt in der Garage.", answer: "Alles klar." } })).mode)
      .toBe("talk");
  }, 45000);
  it("distinguishes known group size from the names being requested", async () => {
    expect((await ask("Wie heißen meine beiden Töchter?")).profile).toMatchObject({ field: "names", relative: "daughter" });
    expect((await ask("How many daughters do I have?")).directoryGroup?.query)
      .toMatchObject({ operation: "countRelatives", relative: "daughter" });
  }, 30000);
  it("preserves the full day restriction for an activity search", async () => {
    const { directoryGroup } = await ask("Wer geht am Wochenende zum Rudern?");
    expect(directoryGroup?.query).toMatchObject({ operation: "participants", weekday: [6, 7] });
  }, 30000);
  it.each([
    ["Mika hat seine Mütze verloren. Wo ist die Ersatzmütze für Gäste?", "familyNotes"],
    ["What is the red strap in our hallway used for?", "familyNotes"],
    ["Where did I put my own wallet?", "lookup"],
    ["Where did we leave our sleeping bags?", "lookup"],
    ["Wo haben wir die Isomatten verstaut?", "lookup"],
    ["Laut unserer gemeinsamen Notiz, wo ist das Zelt?", "familyNotes"],
  ])("separates shared information from personal locations: %s", async (text, mode) => {
    expect((await ask(text, { localRecall: true })).mode).toBe(mode);
  }, 30000);
  it.each([
    ["Can you recommend a meal ready in half an hour?", "lookup"],
    ["Idée pour un repas végétarien rapide ?", "lookup"],
    ["Gib mir eine Anleitung, wie ich Reis koche.", "talk"],
    ["Toni is sick today.", "propose"],
    ["Ida ist wieder gesund.", "talk"],
  ])("separates household sources and private previews from conversation: %s", async (text, mode) => {
    const turn = await ask(text, { canPlanMeals: true });
    if (mode === "talk") expect(["talk", "reason", "acknowledge", "listen"]).toContain(turn.mode);
    else expect(turn.mode).toBe(mode);
  }, 30000);
  it("keeps a correction to a reported quantity conversational", async () => {
    const turn = await ask("One of them broke. Just three now.", {
      previous: { question: "We're taking four chairs on the picnic.", answer: "Four chairs for the picnic." },
    });
    expect(turn.mode).toBe("talk");
    expect(turn.stance).toBe("correction");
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
