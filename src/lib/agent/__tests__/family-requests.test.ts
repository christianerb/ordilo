// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { editMemory, memoryCommand, mergeMemory, splitMemory, sharedFamilyMemorySchema, type Memory } from "../memory";
import { resolveFamilyAssignee } from "../family-names";
import { requestHint } from "../family-requests";
import { publicProfile } from "../conversation";

const members = ["Kim", "Alex Müller", "Robin"].map(name => ({
  id: randomUUID(), linked_user_id: randomUUID(), name, birthdate: null,
}));
const graph = (index: number) => ({ members, edges: [], actor: members[index].linked_user_id });
const now = new Date("2026-03-01T10:00:00Z");
const base: Memory = { version: 1, notes: [] };
const ask = "Familienanfrage an Alex: Abholung am Freitag?";
function send(index: number, text: string, state = base, at = now) {
  return editMemory(state, memoryCommand(text)!, at, graph(index));
}

it.each(["übernehmen", "ablehnen"])("allows only the addressed account to %s, then shows the outcome", op => {
  const saved = send(0, ask).next!;
  const { personal, shared } = splitMemory(saved);
  expect(personal).toEqual({ version: 1 });
  const state = mergeMemory(null, sharedFamilyMemorySchema.parse(JSON.parse(JSON.stringify(shared))));
  const id = state.requests![0].id;
  expect(JSON.stringify(publicProfile(state))).not.toContain("Abholung");
  expect(send(1, "Familienanfragen", state).text).toContain("Abholung am Freitag?");
  expect(send(1, "Familienanfragen", state).text).toContain("Von Kim · Sonntag, 1.3. · offen");
  expect(send(0, "Familienanfragen", state, new Date("2026-03-04T10:00:00Z")).text).toContain("An Alex Müller · Sonntag, 1.3. · offen");
  expect(send(2, "Familienanfragen", state).text).not.toContain("Abholung am Freitag?");
  expect(send(0, ask, state).next).toBeUndefined();
  const decision = "Anfrage " + id + " " + op;
  for (const actor of [0, 2]) expect(send(actor, decision, state).next).toBeUndefined();
  const answered = send(1, decision, state).next!;
  expect(send(0, "Familienanfragen", answered).text).toContain(op === "übernehmen" ? "zugesagt" : "abgelehnt");
  expect(send(1, decision, answered).next).toBeUndefined();
  expect(send(1, "Anfrage " + id + " löschen", answered).next).toBeUndefined();
  const removal = send(0, "Anfrage " + id + " löschen", answered);
  if (op === "ablehnen") expect(removal.next?.requests).toEqual([]);
  else expect(removal.next).toBeUndefined();
  expect(requestHint({ ...answered, initiative: true }, graph(0), now)).toContain("Familienanfragen");
});

it("checks opt-in, expiry, ambiguous names, linked profiles and both parties on every read", () => {
  const state = send(0, ask).next!;
  const enabled = { ...state, initiative: true };
  expect(requestHint(state, graph(1), now)).toBe("");
  expect(requestHint(enabled, graph(1), now)).toContain("Familienanfragen");
  expect(requestHint(enabled, graph(1), now)).not.toContain("Abholung");
  expect(requestHint(enabled, graph(2), now)).toBe("");
  expect(requestHint(enabled, graph(1), new Date("2026-03-02T10:00:00Z"))).toBe("");
  expect(send(1, "Familienanfragen", state, new Date("2026-03-15T10:00:00Z")).text).not.toContain("Abholung am Freitag?");
  const duplicate = { ...members[2], name: "Alex Schmidt" };
  expect(editMemory(base, memoryCommand(ask)!, now, { ...graph(0), members: [...members.slice(0, 2), duplicate] }).next).toBeUndefined();
  const changed = { ...members[1], linked_user_id: randomUUID() };
  const replaced = { ...graph(1), actor: changed.linked_user_id, members: [members[0], changed] };
  expect(requestHint(enabled, replaced, now)).toBe("");
  expect(editMemory(state, memoryCommand("Familienanfragen")!, now, replaced).text).not.toContain("Abholung am Freitag?");
  expect(send(0, "Familienanfrage an Kim: Test").next).toBeUndefined();
});

it("protects the same obligation across recipients and resolves dates at creation", () => {
  const open = send(0, "Familienanfrage an Alex: Abholung morgen?").next!;
  const conflict = "Familienanfrage an Robin: ABHOLUNG am Dienstag!";
  expect(send(0, "Familienanfrage an Robin:  ABHOLUNG   Montag!", open).next).toBeUndefined();
  expect(send(0, conflict, open).next?.requests).toHaveLength(2);
  const accepted = send(1, "Anfrage " + open.requests![0].id + " übernehmen", open).next!;
  expect(send(0, "Familienanfrage an Robin: Abholung morgen", accepted).text).toContain("zugesagt");
  expect(send(0, "Familienanfrage an Robin: Abholung morgen", accepted, new Date(+now + 86400000)).next).toBeDefined();
  const old = send(0, "Familienanfrage an Robin: Abholung morgen").next!.requests![0];
  const raced = { ...accepted, requests: [...accepted.requests!, old] };
  const duplicate = send(2, "Anfrage " + old.id + " übernehmen", raced);
  expect(duplicate.next).toBeUndefined();
  expect(duplicate.text).not.toContain("Alex");
});

it.each([0, 1])("keeps an explicit withdrawal visible to both participants only, initiated by %i", actor => {
  const open = send(0, ask).next!;
  const cmd = "Anfrage " + open.requests![0].id;
  const accepted = send(1, cmd + " übernehmen", open).next!;
  expect(send(2, cmd + " zurückziehen", accepted).next).toBeUndefined();
  const next = send(actor, cmd + " zurückziehen", accepted).next!;
  for (const p of [0,1]) expect(send(p, "Familienanfragen", next).text).toContain("zurückgezogen");
  expect(send(2, "Familienanfragen", next).text).not.toContain("zurückgezogen");
  expect(send(1, cmd + " übernehmen", next).next).toBeUndefined();
  expect(send(0, ask, next).next?.requests).toHaveLength(2);
  expect(requestHint({ ...next, initiative: true }, graph(1-actor), now)).toContain("Neues");
});

it("reserves capacity for other senders and keeps their exchanges separate", () => {
  let state = base;
  for (let i=0; i<10; i++) state = send(0, ask + " Gruppe " + i, state).next!;
  expect(send(0, ask, state).next).toBeUndefined();
  const result = send(2, ask, state);
  expect(result.next?.requests).toHaveLength(11);
  expect(send(2, "Familienanfragen", result.next!).text).not.toContain("Gruppe");
});

it("never guesses between a short display name and somebody else's first name", () => {
  const people = [members[0], members[1], { ...members[2], name: "Alex" }];
  expect(resolveFamilyAssignee("Alex", people).status).toBe("ambiguous");
  expect(resolveFamilyAssignee("Alex Müller", people)).toMatchObject({ status: "matched", member: members[1] });
  expect(editMemory(base, memoryCommand(ask)!, now, { ...graph(0), members: people }).next).toBeUndefined();
});

it("isolates accepted commitments by direction, person, withdrawal and expiry", () => {
  const open = send(0, ask).next!;
  const id = open.requests![0].id;
  const accepted = send(1, "Anfrage " + id + " übernehmen", open).next!;
  const both = send(2, "Familienanfrage an Alex: Getränkekiste holen?", accepted).next!;
  const view = (user: number, scope: "mine" | "theirs" | "pending", person: string | null, memory = both, date = now) =>
    editMemory(memory, { kind: "familyRequest", action: "list", view: scope, person }, date, graph(user)).text;
  expect(view(1, "mine", "Kim")).toContain("Abholung");
  expect(view(1, "mine", null)).not.toContain("Getränkekiste");
  expect(view(1, "pending", "Robin")).toContain("Getränkekiste");
  expect(view(1, "mine", "Robin")).not.toContain("Abholung");
  expect(view(0, "theirs", "Alex")).toContain("Abholung");
  expect(view(0, "mine", "Alex")).not.toContain("Abholung");
  expect(view(2, "theirs", null)).not.toContain("Abholung");
  expect(view(1, "mine", null, both, new Date("2026-03-16T00:00:00Z"))).not.toContain("Abholung");
  expect(view(1, "mine", null, send(0, "Anfrage " + id + " zurückziehen", both).next!)).not.toContain("Abholung");
});
