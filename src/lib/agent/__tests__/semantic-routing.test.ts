// @vitest-environment node
import { expect, it, vi } from "vitest";
import { canPropose, interpret, type ConversationInput } from "../turn";
import { conversationalVoice, messageTime } from "../voice";
import { CHAT_MODEL, GENERAL_MODEL } from "@/lib/ai/models";

// Historical matcher hits from fa4cc0d, including the then-disabled
// rollback path. A miss means delegation, not a failed answer.
type Sample = Pick<ConversationInput, "current"|"previous"|"taskDraft"|"firstStepOffered"|"pendingKind"> &
  { familyTools?:boolean; sharedNotes?:boolean; basis?:"named"|"implicit"|"relative"; hasProfileSubject?:boolean; profileTopic?:ConversationInput["profileTopic"]; before:string; allowed:string[]; language:string; pending?:boolean; readOnly?:boolean };
const directory = {basis:"named" as const,familyTools:true,sharedNotes:true,readOnly:true};
const recent = { ...directory, basis:"implicit" as const, hasProfileSubject:true, profileTopic:"school" as const };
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
  {...directory,basis:"relative",current:"Wie heißt meine Tochter?",before:"relative",allowed:["names:daughter"],language:"de"},
  {...directory,basis:"relative",current:"¿Cómo se llama mi hija?",before:"none",allowed:["names:daughter"],language:"es"},
  {...directory,current:"Wann hat Fenno eigentlich Geburtstag?",before:"birthday",allowed:["birthday:Fenno"],language:"de"},
  {...directory,current:"Quand est né Fenno ?",before:"none",allowed:["birthday:Fenno"],language:"fr"},
  {...directory,current:"Welche Schule besucht Liora?",before:"school",allowed:["school:Liora:school"],language:"de"},
  {...directory,current:"A quale scuola va Liora?",before:"none",allowed:["school:Liora:school"],language:"it"},
  {...recent,current:"Wann wurde sie geboren?",before:"continue",allowed:["birthday:*"],language:"de"},
  {...recent,current:"¿Quién es su profesora?",before:"none",allowed:["familyNotes","lookup"],language:"es"},
  {...recent,current:"Wie heißt sein Klassenlehrer?",before:"none",allowed:["familyNotes","lookup"],language:"de"},
  {...recent,basis:"named",current:"Und Bo?",before:"reference",allowed:["lookup","school:Bo","school:Bo:school"],language:"de"},
  {...directory,current:"Was macht Liora donnerstags?",before:"routine",allowed:["routine:Liora:4"],language:"de"},
  {...directory,current:"¿A qué hora entrena Liora los jueves en natación?",before:"none",allowed:["routine:Liora:swimming:4"],language:"es"},
  { current:"Répartis les permanences du lundi et du jeudi sur quatre semaines entre Zoé et Lou à parts égales.", before:"none", allowed:["rotation"], language:"fr", readOnly:true },
  { current:"Aber Jo kann nur dienstags.", previous:{question:"Share Tuesday and Friday equally between Jo and Sam for two weeks.",answer:"Week 1 Jo, Sam. Week 2 Sam, Jo."}, before:"none", allowed:["rotation"], language:"de", readOnly:true },
  { current:"Count how often each person appears in that schedule. Don't change it.", previous:{question:"Show a possible rotation.",answer:"Jo, Sam, Sam, Sam."}, before:"none", allowed:["reason","talk"], language:"en", readOnly:true },
];

const live = process.env.ORDILO_ROUTING_CHECK === "1";
const checkBreaks = process.env.ORDILO_BREAK_CHECK === "1";
const autumn = {name:"Herbstferien",year:2027} as const;
const breakCases = [
  ["Wann sind in Hamburg die Herbstferien 2027?", "de", {...autumn,purpose:"dates",region:"hamburg"}],
  ["¿Cuándo son las vacaciones escolares de otoño de 2027 en Hamburgo?", "es", {...autumn,purpose:"dates",region:"hamburg"}],
  ["Put the entire Hamburg autumn school break for 2027 on our calendar.", "en", {...autumn,purpose:"preview",region:"hamburg"}],
  ["Ajoute toutes les vacances scolaires d’automne 2027 à Hambourg au calendrier.", "fr", {...autumn,purpose:"preview",region:"hamburg"}],
  ["Can we compare Hamburg’s 2027 autumn school holidays against our family calendar?", "en", {...autumn,purpose:"plan",region:"hamburg"}],
  ["Wann sind die Herbstferien 2027 in Bayern?", "de", {...autumn,purpose:"dates",region:"other"}],
  ["Trag genau diese Ferien ein, aber für 2028.", "de", {...autumn,year:2028,purpose:"preview",region:"hamburg"}, {previousBreak:autumn}],
  ["À Hambourg.", "fr", {purpose:"region",region:"hamburg"}, {awaitingRegion:true,language:"fr"}],
  ["No añadas las vacaciones de otoño al calendario.", "es", null],
] as const;
let requests = 0;
vi.mock("@/lib/analytics/api-usage", () => ({
  meteredOpenAIFetch: (url:string, init:RequestInit) => {
    const body = JSON.parse(String(init.body));
    if ((!live && !checkBreaks) || String(url) !== "https://api.openai.com/v1/responses" || body.store !== false ||
        ![CHAT_MODEL, GENERAL_MODEL].includes(body.model) || body.tools ||
        body.text?.format?.name !== "conversation_turn" || ++requests > (live ? cases.length * 2 : 0) + (checkBreaks ? breakCases.length * 2 : 0))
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

it.runIf(checkBreaks)("checks school break intent without a calendar, web or messaging access", async () => {
  const key = process.env.OPENAI_API_KEY?.trim() || process.env.OpenAIKey?.trim();
  if (!key || key === "placeholder-openai-key") throw Error("Missing model key");
  const received = "2026-03-23T06:09:00Z";
  vi.stubEnv("OPENAI_API_KEY",key);
  try {
    for (const [current,language,expected,context] of breakCases) {
      const turn = await interpret({
        pending:false, hasPrivateContext:false, canCheckBreaks:true, canBrief:true, familyTools:true,
        style:conversationalVoice(received,{}),currentAt:messageTime(received),current,...context,
      },AbortSignal.timeout(18000));
      console.log(current,turn.language,turn.stance,turn.schoolBreak ?? turn.mode);
      expect.soft(turn.language.split("-")[0],current).toBe(language);
      expect.soft(canPropose(turn),current).toBe(expected?.purpose === "preview");
      if (expected) expect.soft(turn.schoolBreak,current).toEqual(expected);
      else expect.soft(turn.schoolBreak,current).toBeUndefined();
    }
  } finally { vi.unstubAllEnvs(); }
},240_000);

it.runIf(live)("compares synthetic turns at the interpretation boundary without tools or WhatsApp", async () => {
  const key = process.env.OPENAI_API_KEY?.trim() || process.env.OpenAIKey?.trim();
  if (!key || key === "placeholder-openai-key") throw Error("Missing model key");
  const received = "2026-03-23T06:09:00Z";
  const failed: number[] = [];
  const blocked: number[] = [];
  const delegated: number[] = [];
  vi.stubEnv("OPENAI_API_KEY", key);
  try {
    for (const [index, { before, allowed, language, readOnly, basis, ...sample }] of cases.entries()) {
      try {
        const turn = await interpret({
          pending:false, hasPrivateContext:false, canBrief:true, canPlanDay:true, canCompare:true, canCheckBreaks:true,
          style:conversationalVoice(received, {}), currentAt:messageTime(received), ...sample,
        }, AbortSignal.timeout(18000));
        const field = turn.profile;
        const filters = field?.selectors;
        const decision = field
          ? [field.field,field.person ?? field.relative ?? "*",filters?.institution,filters?.activity,filters?.weekday].filter(Boolean).join(":")
          : turn.rotation ? "rotation" : turn.draftContent ? "content" :
          turn.draftTiming ? "timing" : turn.briefing?.period ?? turn.mode;
        if (sample.familyTools && !field && ["lookup", "familyNotes"].includes(decision)) delegated.push(index+1);
        const pass = allowed.includes(decision) && (!basis || basis === turn.referenceBasis) &&
          turn.language.split("-")[0] === language &&
          (!readOnly || !canPropose(turn));
        if (!pass) failed.push(index+1);
        console.log(index+1, before, decision, turn.referenceBasis ?? "-", turn.stance, turn.language, pass ? "pass" : "miss");
      } catch (error) {
        const invalid = error instanceof Error && (error.message === "Inconsistent action" ||
          error.message === "Unclear overview" || error.name === "ZodError");
        (invalid ? failed : blocked).push(index+1);
        console.log(index+1, before, invalid ? "invalid" : "no decision");
      }
    }
  } finally { vi.unstubAllEnvs(); }
  console.log({ requests, historicalMatches:cases.filter(c => c.before !== "none").length, delegated, failed, blocked });
  expect({ failed, blocked }).toEqual({ failed:[], blocked:[] });
}, 600_000);
