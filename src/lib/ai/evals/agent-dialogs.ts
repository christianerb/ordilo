import type { converse } from "@/lib/agent/assistant";
import { focusFor, validContinuation, type Focus } from "@/lib/agent/family-focus";
import { resolveFamilyIntent, resolveFollowUp } from "@/lib/agent/family-intent";
import { editMemory } from "@/lib/agent/memory";
import type { Sample } from "./benchmark";
import { received } from "./agent-routing";

const fixture = {
  revision: "a".repeat(64),
  graph: {
    actor: "synthetic",
    members: [
      { id: "p", name: "Ravi", linked_user_id: "synthetic", birthdate: null },
      { id: "a", name: "Ada", linked_user_id: null, birthdate: "2016-09-11" },
      { id: "b", name: "Noel", linked_user_id: null, birthdate: "2015-03-19" },
    ],
    edges: [
      { member_id: "a", related_member_id: "p", role: "Tochter" },
      { member_id: "b", related_member_id: "p", role: "Sohn" },
    ],
  },
};
const notes = ["Ada besucht die Grundschule Wolkenhain","Noel besucht die Grundschule Erlenbach"];
const conversations = {
  de: ["Wie heißt meine Tochter?", "Auf welche Schule geht sie?", "Wann hat Noel Geburtstag?", "Und auf welche Schule geht er?"],
  en: ["What is my daughter's name?", "Where does she go to school?", "When is Noel's birthday?", "And which school does he attend?"],
  es: ["¿Cómo se llama mi hija?", "¿A qué colegio va ella?", "¿Cuándo cumple años Noel?", "¿Y a qué colegio va él?"],
  it: ["Come si chiama mia figlia?", "Che scuola frequenta?", "Quando compie gli anni Noel?", "E lui che scuola frequenta?"],
};
const checks = [
  ["daughter","Ada","Noel"],["school","Wolkenhain","Erlenbach"],
  ["switch","19.03.2015","11.09.2016"],["after-switch","Erlenbach","Wolkenhain"],
];

// Each turn depends on the actual preceding result. Never seed the expected subject.
export async function runConversations(agent: typeof converse) {
  const rows: Sample[] = [];
  for (const [group, turns] of Object.entries(conversations)) {
    let focus: Focus | undefined;
    for (const [i,text] of turns.entries()) {
      const [scenario, expected, forbidden] = checks[i];
      const start = performance.now();
      let outcome: Sample["outcome"] = "wrong-plan";
      const previous: Focus | undefined = focus;
      focus = undefined;
      try {
        const decision = await agent({
          actor: fixture.graph.actor, text, received, allowFamily: true, allowFamilyFollowUp: !!previous,
          profile: { preferences: { short: undefined, emojis: undefined, home: undefined }, revision: null },
          reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
        });
        const command = decision?.familyIntent ? resolveFamilyIntent(decision.familyIntent,text) :
          decision?.familyFollowUp && previous && validContinuation(previous,text,fixture,null,notes)
            ? resolveFollowUp(decision.familyFollowUp,previous.person,decision.familySelectors,previous) : undefined;
        if (command) {
          const answer = editMemory({version:1,notes},command,new Date(received),fixture.graph);
          focus = focusFor(command,notes,fixture,null)?.familyFocus;
          if (!answer.next && answer.text.includes(expected) && !answer.text.includes(forbidden)) outcome = "pass";
        }
      } catch { outcome = "error"; }
      rows.push({ id: "dialog-"+scenario+"-"+group, group, outcome, ms: Math.round(performance.now()-start) });
    }
  }
  return rows;
}
