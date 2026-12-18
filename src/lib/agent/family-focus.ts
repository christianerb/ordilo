import type { Context } from "./context";
import { familyFacts, relationNames } from "./family-context";
import { key, type FamilyGraph } from "./family-graph";
import type { MemoryCommand } from "./memory";

export type Focus = NonNullable<Context["familyFocus"]>;
type Snapshot = { graph: FamilyGraph; revision: string };

// Only the encrypted response context gets this reference. Never send it in a prompt.
export function focusFor(command: MemoryCommand, notes: string[], family: Snapshot, memory: string | null): Context | undefined {
  const facts = familyFacts(notes);
  let name: string | undefined;
  if (command.kind === "lookup") name = command.topic;
  if (command.kind === "profiles" && command.query.type === "birthday") name = command.query.name;
  if (command.kind === "family") {
    name = command.person;
    if (command.relation) {
      const { names, duplicate } = relationNames(facts,command.relation,family.graph);
      if (duplicate || names.size !== 1) return;
      name = [...names.values()][0];
    }
  }
  if (!name || name.length > 100) return;
  const person = key(name);
  if (!person || person.length > 100) return;
  const profiles = family.graph.members.filter(m => key(m.name) === person);
  const own = facts.filter(f => key(f.person) === person);
  if (profiles.length > 1 || (!profiles.length && !own.length)) return;
  if (command.kind === "lookup" && (!own.length || notes.some(note =>
    key(note).split(/[^\p{L}\p{N}-]+/u).includes(person) && !key(note).startsWith(person+" ")))) return;
  if (command.kind === "family" && command.field !== "relative" && command.field !== "about") {
    const hits = own.filter(f => f.field === command.field &&
      (!command.day || key(f.value).split(" ").includes(command.day)) &&
      (!command.activity || key(f.value).split(" ").includes(command.activity)));
    if (!hits.length && !(command.field === "role" && profiles.length && family.graph.edges.some(e => e.member_id === profiles[0].id))) return;
    if (command.field !== "routine" && hits.length > 1) return;
  }
  if (command.kind === "profiles" && !profiles[0]?.birthdate) return;
  const field = command.kind === "profiles" ? "birthday" :
    command.kind === "family" && !command.day && !command.activity
      ? command.field === "role" ? "relationship" :
        command.field === "school" || command.field === "routine" ? command.field : undefined
      : undefined;
  return { visible: [], more: false, filter: { match: null, from: null, through: null },
    familyFocus: { person, field, graph: family.revision, memory } };
}

// A model must not silently reuse the last subject when the message names a different one.
export function validContinuation(focus: Focus, current: string, family: Snapshot | undefined,
  memory: string | null, notes: string[]) {
  if (!family || focus.graph !== family.revision || focus.memory !== memory) return false;
  const names = new Set([...family.graph.members.map(m => key(m.name)), ...familyFacts(notes).map(f => key(f.person))]);
  if (!names.has(focus.person)) return false;
  const words = (s: string) => key(s).match(/[\p{L}\p{M}-]+/gu) ?? [];
  const tokens = words(current);
  for (const name of names) {
    if (name === focus.person) continue;
    const parts = words(name);
    if (parts.length && tokens.some((_,i) => parts.every((word,j) => tokens[i+j] === word))) return false;
  }
  return true;
}
