import { namesOtherPerson } from "./family-names";
import type { Context } from "./context";
import { familyFacts, matchesFact, relationNames } from "./family-context";
import { key, type FamilyGraph } from "./family-graph";
import type { MemoryCommand } from "./memory";

export type Focus = NonNullable<Context["familyFocus"]>;
type Snapshot = { graph: FamilyGraph; revision: string };

function hasRoleToSpeaker(graph: FamilyGraph, id: string) {
  const self = graph.members.filter(m => m.linked_user_id === graph.actor);
  return self.length === 1 && graph.edges.some(e => e.member_id === id && e.related_member_id === self[0].id);
}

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
  if (command.kind === "lookup" && notes.some(note =>
    key(note).split(/[^\p{L}\p{N}-]+/u).includes(person) && !key(note).startsWith(person+" "))) return;
  if (command.kind === "family" && command.field !== "relative" && command.field !== "about") {
    const hits = own.filter(f => matchesFact(f,command));
    // A verified subject survives a missing detail. No value is inferred.
    if (!hits.length && command.field === "role" &&
        !(profiles.length && hasRoleToSpeaker(family.graph,profiles[0].id))) return;
    if (command.field !== "routine" && hits.length > 1) return;
  }
  if (command.kind === "profiles" && !profiles.length) return;
  const field = command.kind === "profiles" ? "birthday" :
    command.kind === "family" && !command.day && !command.activity
      ? command.field === "role" ? "relationship" :
        command.field === "school" || command.field === "routine" ? command.field : undefined
      : undefined;
  return { visible: [], more: false, filter: { match: null, from: null, through: null },
    familyFocus: { person, field, ...(command.kind === "family" && command.institution ? { institution:command.institution } : {}), graph: family.revision, memory } };
}

// A model must not silently reuse the last subject when the message names a different one.
export function validContinuation(focus: Focus, current: string, family: Snapshot | undefined,
  memory: string | null, notes: string[]) {
  if (!family || focus.graph !== family.revision || focus.memory !== memory) return false;
  const names = new Set([...family.graph.members.map(m => key(m.name)), ...familyFacts(notes).map(f => key(f.person))]);
  if (!names.has(focus.person)) return false;
  return !namesOtherPerson(current,names,focus.person);
}
