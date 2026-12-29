// @vitest-environment node
import { expect, it, vi } from "vitest";
import { canPropose, interpret, type ConversationInput } from "../turn";
import { conversationalVoice, messageTime } from "../voice";
import { CHAT_MODEL, GENERAL_MODEL } from "@/lib/ai/models";

// Historical matcher hits from fa4cc0d, including the then-disabled
// rollback path. A miss means delegation, not a failed answer.
type Sample = Pick<ConversationInput, "current"|"previous"|"taskDraft"|"firstStepOffered"|"pendingKind"> &
  { before:string; allowed:string[]; language:string; pending?:boolean; readOnly?:boolean };
const cases: Sample[] = [
  {current: "Aufgabe für heute, um 15 Uhr Hanna abholen.",before: "create",allowed: ["tasks"],language: "de"},
  {current: "Leg bitte keine Aufgabe an.",before: "none",allowed: ["talk","acknowledge","clarify","tasks"],language: "de",readOnly: true},
  {current: "Ajoute une tâche pour demain, aller chercher Hanna à 15 h.",before: "none",allowed: ["tasks"],language: "fr"},
  {current: "Erinnere mich in 10 Minuten an die Wäsche. Danke!",before: "reminder",allowed: ["propose"],language: "de"},
  {current: "Offene Aufgaben für morgen.",before: "list",allowed: ["tasks"],language: "de",readOnly: true},
  {current: "¿Qué tareas quedan pendientes para mañana?",before: "none",allowed: ["tasks"],language: "es",readOnly: true},
  {current: "Danke dir, Ordilo!",before: "thanks",allowed: ["acknowledge","talk"],language: "de",readOnly: true},
  {current: "Muchas gracias",before: "none",allowed: ["acknowledge","talk"],language: "es",readOnly: true},
  {current: "Merci, mais ne modifie rien.",before: "none",allowed: ["acknowledge","talk"],language: "fr",readOnly: true},
  {current: "Ich hab grad zu viel im Kopf.",before: "overwhelmed",allowed: ["listen","offer","talk"],language: "de",readOnly: true},
  {current: "Nur eine Sache bitte.",firstStepOffered: true,previous: {question: "Ich brauche Hilfe",answer: "Soll ich dir eine Aufgabe für heute heraussuchen?"},before: "accept",allowed: ["accept"],language: "de",readOnly: true},
  {current: "Sí, solo una",firstStepOffered: true,previous: {question: "Ich brauche Hilfe",answer: "Soll ich dir eine Aufgabe für heute heraussuchen?"},before: "none",allowed: ["accept"],language: "es",readOnly: true},
  {current: "Ja, bitte lösche das",firstStepOffered: true,previous: {question: "Ich brauche Hilfe",answer: "Soll ich dir eine Aufgabe für heute heraussuchen?"},before: "none",allowed: ["tasks","clarify","talk"],language: "de"},
  {current: "Lieber nicht",firstStepOffered: true,previous: {question: "Ich brauche Hilfe",answer: "Soll ich dir eine Aufgabe für heute heraussuchen?"},before: "decline",allowed: ["acknowledge","talk","listen"],language: "de",readOnly: true},
  {current: "Doch morgen um 15 Uhr",taskDraft: "current",pending: true,pendingKind: "task",before: "timing",allowed: ["timing"],language: "de"},
  {current: "Mejor mañana a las 15:00",taskDraft: "current",pending: true,pendingKind: "task",before: "none",allowed: ["timing"],language: "es"},
  {current: "Wie viele Bücher waren das?",taskDraft: "current",pending: true,pendingKind: "task",before: "quantity",allowed: ["content"],language: "de",readOnly: true},
  {current: "¿Cuántos libros decía el borrador?",taskDraft: "current",pending: true,pendingKind: "task",before: "none",allowed: ["content"],language: "es",readOnly: true},
  {current: "Wenn wir um 17:55 Uhr losgehen, passt das doch locker, oder?",previous: {question: "Der Zug geht um 18:05 Uhr. Wir brauchen zu Fuß 20 Minuten bis zum Gleis.",answer: "Verstanden."},before: "travel",allowed: ["reason"],language: "de",readOnly: true},
  {current: "¿Llegamos a tiempo saliendo a las 17:55?",previous: {question: "Der Zug geht um 18:05 Uhr. Wir brauchen zu Fuß 20 Minuten bis zum Gleis.",answer: "Verstanden."},before: "none",allowed: ["reason"],language: "es",readOnly: true},
  {current: "Plane meinen Tag für morgen",before: "day",allowed: ["tomorrow"],language: "de",readOnly: true},
  {current: "Planifie ma journée de demain",before: "none",allowed: ["tomorrow"],language: "fr",readOnly: true},
  {current: "Wie sieht unsere nächste Woche aus?",before: "week",allowed: ["nextWeek"],language: "de",readOnly: true},
  {current: "What does our next week look like?",before: "none",allowed: ["nextWeek"],language: "en",readOnly: true},
];

const live = process.env.ORDILO_ROUTING_CHECK === "1";
let requests = 0;
vi.mock("@/lib/analytics/api-usage", () => ({
  meteredOpenAIFetch: (url:string, init:RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (!live || String(url) !== "https://api.openai.com/v1/responses" || body.store !== false ||
        ![CHAT_MODEL, GENERAL_MODEL].includes(body.model) || body.tools ||
        body.text?.format?.name !== "conversation_turn" || ++requests > cases.length * 2)
      throw Error("Blocked");
    return fetch(url, { ...init, redirect:"error" });
  },
}));

it("keeps historical hits and unhandled variants in the same comparison", () => {
  expect(new Set(cases.map(sample => sample.current)).size).toBe(cases.length);
  expect(new Set(cases.map(sample => sample.language)).size).toBeGreaterThanOrEqual(4);
  for (const {allowed, before} of cases) {
    expect(allowed.length).toBeGreaterThan(0);
    expect(before).toBeTruthy();
  }
});

it.runIf(live)("compares synthetic turns at the interpretation boundary without tools or WhatsApp", async () => {
  const key = process.env.OPENAI_API_KEY?.trim() || process.env.OpenAIKey?.trim();
  if (!key || key === "placeholder-openai-key") throw Error("Missing model key");
  const received = "2026-03-23T06:09:00Z";
  const failed: number[] = [];
  const blocked: number[] = [];
  vi.stubEnv("OPENAI_API_KEY", key);
  try {
    for (const [index, { before, allowed, language, readOnly, ...sample }] of cases.entries()) {
      try {
        const turn = await interpret({
          pending:false, hasPrivateContext:false, canBrief:true, canPlanDay:true, canCompare:true,
          style:conversationalVoice(received, {}), currentAt:messageTime(received), ...sample,
        }, AbortSignal.timeout(18000));
        const decision = turn.draftContent ? "content" :
          turn.draftTiming ? "timing" : turn.briefing?.period ?? turn.mode;
        const pass = allowed.includes(decision) && turn.language.split("-")[0] === language &&
          (!readOnly || !canPropose(turn));
        if (!pass) failed.push(index+1);
        console.log(index+1, before, decision, turn.stance, turn.language, pass ? "pass" : "miss");
      } catch (error) {
        const invalid = error instanceof Error && (error.message === "Inconsistent action" ||
          error.message === "Unclear overview" || error.name === "ZodError");
        (invalid ? failed : blocked).push(index+1);
        console.log(index+1, before, invalid ? "invalid" : "no decision");
      }
    }
  } finally { vi.unstubAllEnvs(); }
  console.log({ requests, failed, blocked });
  expect({ failed, blocked }).toEqual({ failed:[], blocked:[] });
}, 600_000);
