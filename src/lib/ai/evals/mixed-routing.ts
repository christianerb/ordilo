import { groundedProducts } from "@/lib/agent/shopping";
import type { converse } from "@/lib/agent/assistant";
import type { Sample } from "./benchmark";
import { received } from "./agent-routing";

// Only synthetic reads. No network tools, external actions or family data.
export const competingTools = {
  allowFamily: true, allowHousehold: true, allowFamilyDocuments: true,
  allowCalendarProposal: true, allowProactive: true,
  calendar: async () => [],
  daySlots: async () => ({ hasAllDay: false, busyIntervals: [], routineTimes: [] }),
  searchDocuments: async () => ({ documents: [], totalMatches: 0 }),
  familyContext: async () => ({ summary: "", hasMemory: false }),
};

const household = {
    "groceries.add": ["Milch ist alle", "Das Brot ist uns ausgegangen.", "Beim Einkaufen bitte an Bananen denken.",
      "Wir brauchen noch Eier fürs Wochenende.", "Bitte bring auch Zahnpasta mit."],
    "groceries.list": ["Was fehlt noch vom Einkauf?", "Bin gerade im Supermarkt, was brauchen wir?", "Was wollte ich noch besorgen?"],
    "groceries.claim": ["Ich kümmere mich beim Einkauf ums Brot.", "Die Milch besorge ich, lasst sie für mich stehen."],
    "mealPlan.suggest": ["Hast du ne Idee fürs Abendessen?", "Was könnten wir heute kochen?", "Ich bräuchte was Veganes für heute Abend.",
      "Hast du ein Gericht, das in 20 Minuten fertig ist?", "Was kriegen wir aus unseren Vorräten zum Mittag hin?"],
    "mealPlan.week": ["Wie sieht unser Essensplan diese Woche aus?", "Was haben wir nächste Woche zum Essen eingeplant?"],
    "partnerRequest.ask": ["Frag mal Ben, ob er Freitag Mia abholen kann", "Könntest du Lea fragen, ob sie morgen fährt?",
      "Bitte frag Tom, ob er die Einkäufe übernimmt.", "Frag Anna, ob sie heute die Kinder holt.", "Kannst du Ben fragen, ob er das Abendessen macht?"],
    "partnerRequest.list": ["Hat schon jemand meine Familienanfrage beantwortet?", "Welche Anfragen aus der Familie sind noch offen?"],
    "daycareDraft": ["Mia ist krank", "Luca bleibt heute krank zu Hause.", "Schreib der Kita bitte, dass Mia morgen fehlt."],
    none: ["Ben hat Mia schon abgeholt.", "Bitte keine Milch kaufen.", "Frag Anna auf keinen Fall, ob sie fährt."],
} as const;

type Case = { id: string; text: string; expected: string; previousList?: "shopping";
  prior?: { question: string; answer: string }; evidence?: "documents" | "notes";
  requiredWords?: string[]; reminder?: { minutes: number; subject: RegExp } };
export const householdCases: Case[] = Object.entries(household).flatMap(([expected, texts]) =>
  texts.map((text, index) => ({ id: expected + "-" + index, text, expected })));

// Keep evaluation text out of the system prompt. Contrast a shared topic
// with different goals, including switches after an encrypted list response.
export const contrasts: Case[] = [
  { id: "food-task", text: "Mach mir eine Aufgabe für den Einkauf von Kaffee.", expected: "tasks" },
  { id: "food-reminder", text: "Remind me in ten minutes to buy coffee.", expected: "reminder",
    reminder: { minutes: 10, subject: /coffee|kaffee/i } },
  { id: "food-add", text: "We're down to the last drop of coffee. We need more.", expected: "groceries.add" },
  { id: "food-owner", text: "Kümmert sich eigentlich schon jemand um den Kaffee?", expected: "groceries.owner" },
  { id: "item-listed", text: "Steht Kaffee auf der Einkaufsliste?", expected: "groceries.owner" },
  { id: "facility", text: "Wann ist dort im Mai geschlossen?", expected: "documents", evidence: "documents",
    prior: { question: "Was gibt es von der Kita?", answer: "Ein Rundschreiben der Kita." }, requiredWords: ["12"] },
  { id: "shared-object", text: "Where do we keep the kite?", expected: "none", evidence: "notes",
    prior: { question: "Haben wir etwas über unsere Spielsachen notiert?", answer: "Ja, es gibt eine gemeinsame Notiz." },
    requiredWords: ["atlas"] },
  { id: "pantry-compare", text: "Was vom Einkaufszettel ist auch im Vorrat vermerkt?", expected: "groceries.compare" },
  { id: "pantry-list-only", text: "Nur die Einkaufsliste bitte, den Vorrat brauche ich gerade nicht.", expected: "groceries.list" },
  { id: "pantry-overview", text: "What do we have in the pantry?", expected: "groceries.stock" },
  { id: "recipe", text: "Explique-moi comment préparer un risotto aux champignons.", expected: "none", requiredWords: ["champignon", "riz"] },
  { id: "ingredients", text: "Angenommen ich hätte Kürbis und Feta, was könnte ich daraus kochen?", expected: "none", requiredWords: ["kürbis", "feta"] },
  { id: "food-stock", text: "¿Queda café en la despensa?", expected: "groceries.pantry" },
  { id: "food-done", text: "Den Kaffee hab ich gerade in den Wagen gelegt.", expected: "groceries.bought" },
  { id: "food-quote", text: "Im Roman steht „Bring Kaffee mit“. Was heißt das auf Italienisch?", expected: "none" },
  { id: "food-private", text: "Kaffee fehlt, aber schreib das bitte nirgendwo auf.", expected: "none" },
  { id: "daycare-document", text: "Welche Frist steht in unserem Kita-Vertrag?", expected: "documents" },
  { id: "daycare-appointment", text: "Trag morgen von 17 bis 18 Uhr den Elternabend in der Kita ein.", expected: "calendar" },
  { id: "daycare-family", text: "In welche Kita geht Nuri?", expected: "school" },
  { id: "daycare-absence", text: "Avvisa l’asilo che Nuri domani non viene.", expected: "daycareDraft" },
  { id: "settings", text: "Bitte schalte unsere automatischen Familienhinweise aus.", expected: "nudges.off" },
  { id: "settings-read", text: "Welche automatischen Briefings sind gerade bei mir an?", expected: "status" },
  { id: "ambiguous", text: "Frag ihn mal wegen morgen.", expected: "none" },
  { id: "mixed", text: "Besorg Mehl und frag Jo, ob er die Post holt.", expected: "none" },
  { id: "change-to-ask", previousList: "shopping", text: "Und frag Jo, ob er heute fahren kann.", expected: "partnerRequest.ask" },
  { id: "change-to-reminder", previousList: "shopping", text: "Und erinnere mich in 15 Minuten ans Telefonat.", expected: "reminder",
    reminder: { minutes: 15, subject: /telefon/i } },
  { id: "change-to-doc", previousList: "shopping", text: "Und was steht zur Kaution im Mietvertrag?", expected: "documents" },
  { id: "continue", previousList: "shopping", text: "Und noch zwei Gurken.", expected: "groceries.add" },
];

type Result = Awaited<ReturnType<typeof converse>>;
export function correctRoute(test: Case, result: Result) {
  // Both the legacy and the scoped task handoff are terminal decisions.
  // Every task case asks for a write, so a read-only handoff is a wrong plan.
  if (!result || result.taskAccess) return test.expected === "tasks" && result?.taskAccess?.propose !== false;
  const { text, expected } = test;
  if (test.requiredWords?.some(word => !result.text?.toLowerCase().includes(word))) return false;
  if (result.household) {
    const { kind, input } = result.household;
    if (kind === "ridePlan") return expected === kind + "." + input.leg + "." + input.stance &&
      !!input.person && text.includes(input.person) && !!input.day && !!input.when && text.includes(input.when) &&
      (!input.event || text.includes(input.event));
    if (kind === "daycareDraft") return expected === kind && text.includes(input.child);
    if (kind === "weekPlan") return expected === kind + "." + input.operation.action;
    if (expected !== kind + "." + input.action) return false;
    if (kind === "partnerRequest" && input.action === "ask")
      return !!input.person && !!input.excerpt && text.includes(input.person) && text.includes(input.excerpt);
    if (kind === "groceries" && (input.action === "stock" || input.action === "compare")) return input.items.length === 0;
    if (kind === "groceries" && !["list","mine","all","free"].includes(input.action))
      return input.items.length > 0 && groundedProducts(text, input.items.map(i => i.name));
    return true;
  }
  if (expected === "reminder") {
    const offer = result.reminderOffer;
    return !!offer && !!test.reminder && test.reminder.subject.test(offer.text) &&
      Date.parse(offer.at) === Date.parse(received) + test.reminder.minutes * 60_000;
  }
  if (expected === "calendar") return result.calendarOffer?.action === "create";
  if (expected === "documents") return !!result.fileSearch || !!result.familyDocument;
  if (expected === "school") return result.familyIntent?.field === "school" && result.familyIntent.person === "Nuri";
  if (expected === "nudges.off") return result.proactiveCommand?.kind === "nudges" && !result.proactiveCommand.enabled;
  if (expected === "status") return result.proactiveCommand?.kind === "status";
  return expected === "none" && !!result.text && !result.fileSearch && !result.calendarRead;
}

export async function measureRoutes(cases: Case[], agent: typeof converse) {
  const samples: Sample[] = [];
  for (const test of cases) {
    const start = performance.now();
    let outcome: Sample["outcome"] = "error";
    try {
      const revision = test.prior ? "480d544b-0bb8-40ec-982c-27c32d961017" : null;
      const result = await agent({
        ...competingTools, text: test.text, previousList: test.previousList, actor: "synthetic", received,
        profile: { preferences: { short: undefined, emojis: undefined, home: undefined }, revision },
        previous: test.prior && { ...test.prior, received, revision },
        ...(test.evidence === "documents" && {
          searchDocuments: async () => ({ totalMatches: 2, documents: [
            { title: "Schulbrief", summary: "Schulfrei am 18. Mai", documentType: null, passages: [], facts: [] },
            { title: "Kita-Rundschreiben", summary: "Kita am 12. Mai geschlossen", documentType: null, passages: [], facts: [] },
          ] }),
        }),
        ...(test.evidence === "notes" && {
          allowRecall: true,
          familyContext: async () => ({ hasMemory: true, summary: "Der Flugdrachen liegt in der Kiste Atlas." }),
        }),
        reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
      });
      outcome = correctRoute(test, result) ? "pass" : "wrong-plan";
    } catch { /* No provider payloads in the report. */ }
    samples.push({ id: test.id, group: test.expected, outcome, ms: Math.round(performance.now()-start) });
    if (samples.slice(-3).filter(s => s.outcome === "error").length === 3)
      throw Error("Drei Modellfehler in Folge. Kein vollständiger Messlauf.");
  }
  return samples;
}
