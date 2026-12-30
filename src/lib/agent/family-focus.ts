import { namesOtherPerson } from "./family-names";
import type { Context } from "./context";
import { familyFacts, matchesFact, relationNames } from "./family-context";
import { key, type FamilyGraph } from "./family-graph";
import type { MemoryCommand } from "./memory";

export type Focus = NonNullable<Context["familyFocus"]>;
type Snapshot = { graph: FamilyGraph; revision: string };

// Only the encrypted response context gets this reference. Never send it in a prompt.
export function focusFor(command: MemoryCommand, notes: string[], family: Snapshot, memory: string | null, schoolMember?:string): Context | undefined {
  const facts = familyFacts(notes);
  let name: string | undefined;
  if (command.kind === "lookup" && !command.includeTopic) name = command.topic;
  if (command.kind === "profiles" && (command.query.type === "birthday" || command.query.type === "age")) name = command.query.name;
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
  let gap = command.kind === "lookup" && !notes.some(note =>
    key(note).split(/[^\p{L}\p{N}]+/u).includes(person));
  if (command.kind === "profiles") gap = !profiles[0]?.birthdate;
  if (command.kind === "family" && command.field !== "relative" && command.field !== "about") {
    const hits = own.filter(f => matchesFact(f,command));
    gap = !hits.length && (command.field === "school" || command.field === "routine");
    if (!hits.length && command.field === "role") {
      const me = family.graph.members.filter(m => m.linked_user_id === family.graph.actor);
      gap = me.length !== 1 || !family.graph.edges.some(edge =>
        edge.member_id === profiles[0]?.id && edge.related_member_id === me[0].id);
    }
    // A verified subject survives a missing detail. No value is inferred.
    if (command.field !== "routine" && hits.length > 1) return;
  }
  if (command.kind === "profiles" && !profiles.length) return;
  const field = command.kind === "profiles" ? (command.query.type === "age" ? "age" : "birthday") :
    command.kind === "family"
      ? command.field === "role" || command.field === "relative" ? "relationship" :
        command.field === "school" || command.field === "routine" ? command.field : undefined
      : undefined;
  const evidence=schoolMember && field==="school" && profiles[0]?.id===schoolMember
    ? {member:schoolMember,kind:"school" as const} : undefined;
  if (evidence) gap=false;
  return { visible: [], more: false, filter: { match: null, from: null, through: null },
    familyFocus: { person, display:profiles[0]?.name.trim(), field, ...(evidence?{evidence}:{}), ...(gap ? {gap} : {}), graph:family.revision, memory,
      ...(command.kind === "family" && command.institution ? { institution:command.institution } : {}),
      ...(command.kind === "family" && command.day ? { day:command.day } : {}),
      ...(command.kind === "family" && command.activity ? { activity:command.activity } : {}),
    } };
}

// A model must not silently reuse the last subject when the message names a different one.
export function validContinuation(focus: Focus, current: string, family: Snapshot | undefined,
  memory: string | null, notes: string[]) {
  if (!family || focus.graph !== family.revision || focus.memory !== memory) return false;
  const names = new Set([...family.graph.members.map(m => key(m.name)), ...familyFacts(notes).map(f => key(f.person))]);
  if (!names.has(focus.person)) return false;
  return !namesOtherPerson(current,names,focus.person);
}

// An unbound person is different from a missing fact about a known person.
// Conflicting records for a known subject still need the reader's full reply.
export function unresolvedSubject(command: MemoryCommand, notes: string[], family: Snapshot) {
  const name = command.kind === "profiles" && "name" in command.query ? command.query.name :
    command.kind === "family" && !command.relation ? command.person : undefined;
  if (!name) return false;
  const person = key(name);
  const matches = family.graph.members.filter(member => key(member.name) === person);
  if (matches.length || command.kind === "profiles") return matches.length !== 1;
  return !familyFacts(notes).some(fact => key(fact.person) === person);
}
