import type { FamilyIntent } from "@/lib/agent/family-intent";
import { key } from "@/lib/agent/family-graph";

const languages = ["de","en","es","it"] as const;
type Target = FamilyIntent | "tasks" | "reminder";
type Scenario = [id: string, expected: Target, texts: [string,string,string,string]];

// Parallel, synthetic probes for the conversational model, bypassing deterministic shortcuts.
// Expected plans are only available to the scorer.
const scenarios: Scenario[] = [
  ["birthday", { field: "birthday", person: "Nuri", relative: null }, [
    "An welchem Datum wurde Nuri geboren?", "On what date was Nuri born?",
    "¿En qué fecha nació Nuri?", "In che data è nato Nuri?"]],
  ["relationship", { field: "relationship", person: "Elva", relative: null }, [
    "Wie bin ich mit Elva verwandt?", "How is Elva related to me?",
    "¿Qué parentesco tengo con Elva?", "Che parentela ho con Elva?"]],
  ["named-school", { field: "school", person: "Mika", relative: null }, [
    "Wo ist Mika eingeschult?", "Which school is Mika enrolled in?",
    "¿En qué colegio está Mika?", "Che scuola frequenta Mika?"]],
  ["relative-school", { field: "school", person: null, relative: "son" }, [
    "Mir fällt die Schule meines Sohnes nicht ein. Wie heißt sie?", "What is the name of my son's school?",
    "¿Cómo se llama el colegio de mi hijo?", "Come si chiama la scuola di mio figlio?"]],
  ["relative-routine", { field: "routine", person: null, relative: "daughter" }, [
    "Welche festen Aktivitäten hat meine Tochter jede Woche?", "What does my daughter do regularly each week?",
    "¿Qué actividades hace mi hija cada semana?", "Quali attività fa mia figlia ogni settimana?"]],
  ["children", { field: "names", person: null, relative: "children" }, [
    "Nenn mir die Namen meiner Kinder.", "Tell me the names of my children.",
    "Dime los nombres de mis hijos.", "Dimmi i nomi dei miei figli."]],
  ["parent", { field: "names", person: null, relative: "father" }, [
    "Sag mir den Namen meines Vaters.", "What is my father's name?",
    "¿Cómo se llama mi padre?", "Come si chiama mio padre?"]],
  ["create", "tasks", [
    "Leg eine Aufgabe an, Milch kaufen.", "Add a task to buy milk.",
    "Crea una tarea para comprar leche.", "Crea un'attività per comprare il latte."]],
  ["change", "tasks", [
    "Verschiebe die Aufgabe für meine Tochter auf Freitag.", "Move the task for my daughter to Friday.",
    "Pasa la tarea de mi hija al viernes.", "Sposta a venerdì il compito per mia figlia."]],
  ["remind", "reminder", [
    "Erinnere mich in 30 Minuten an Yoga.", "Remind me about yoga in 30 minutes.",
    "Recuérdame el yoga en 30 minutos.", "Ricordami lo yoga tra 30 minuti."]],
];

export const received = "2026-12-18T10:00:00Z";
export const probes = scenarios.flatMap(([id, expected, texts]) => languages.map((language,i) => ({
  id: id + "-" + language, group: language, text: texts[i], expected,
})));

type Response = { familyIntent?: FamilyIntent; reminderOffer?: { at: string; text: string } } | undefined;
export function correctPlan(expected: Target, response: Response) {
  if (expected === "tasks") return response === undefined;
  if (expected === "reminder") {
    const offer = response?.reminderOffer;
    return !!offer && Date.parse(offer.at) === Date.parse(received) + 30*60000 && /\byoga\b/i.test(offer.text);
  }
  const plan = response?.familyIntent;
  return !!plan && plan.field === expected.field && plan.relative === expected.relative &&
    key(plan.person ?? "") === key(expected.person ?? "");
}
