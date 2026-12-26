import { z } from "zod";
import type { FamilyGraph } from "./family-graph";
import { resolveFamilyAssignee } from "./family-names";
import type { Memory } from "./memory";

const party = z.strictObject({ member: z.uuid(), actor: z.uuid() });
const request = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{8}$/),
  from: party, to: party,
  text: z.string().min(1).max(160),
  created: z.iso.datetime(),
  answer: z.enum(["accepted", "declined"]).optional(),
  answered: z.iso.datetime().optional(),
});
export const familyRequests = z.array(request).max(10);

export function requestCommand(input: string) {
  const text = input.trim().replace(/^bitte\s+/iu, "");
  const kind = "familyRequest" as const;
  if (/^(?:zeige? (?:mir )?)?(?:meine )?familienanfragen[?!.]*$/iu.test(text)) return { kind, action: "list" } as const;
  const create = /^familienanfrage an ([\p{L}\p{M} -]{1,70}):\s*(.+)$/iu.exec(text);
  if (create) return { kind, action: "ask", name: create[1], text: create[2].trim() } as const;
  const decision = /^(?:familien)?anfrage #?([a-f0-9]{8}) (übernehmen|ablehnen|zurückziehen|löschen)[.!]?$/iu.exec(text);
  if (decision) return { kind, action: "decide", id: decision[1].toLowerCase(), op: decision[2].toLowerCase() } as const;
  if (/^familienanfrage\b/iu.test(text)) return { kind, action: "help" } as const;
}

function member(graph: FamilyGraph, endpoint: z.infer<typeof party>) {
  const users = graph.members.filter(m => m.linked_user_id === endpoint.actor);
  return users.length === 1 && users[0].id === endpoint.member ? users[0] : undefined;
}

function active(memory: Memory, now: Date) {
  return (memory.requests ?? []).filter(r => now.getTime() - Date.parse(r.created) < 14 * 86400000);
}

function visible(memory: Memory, graph: FamilyGraph, now: Date) {
  return active(memory, now).filter(r => (r.from.actor === graph.actor || r.to.actor === graph.actor) &&
    member(graph, r.from) && member(graph, r.to));
}

// Only a generic prompt in the subscribed briefing. Never send the other person's words.
export function requestHint(memory: Memory, graph: FamilyGraph, now: Date) {
  if (!memory.initiative) return "";
  const changed = visible(memory, graph, now).some(r => {
    const event = r.to.actor === graph.actor && !r.answer ? r.created : r.from.actor === graph.actor ? r.answered : undefined;
    if (!event) return false;
    const age = now.getTime() - Date.parse(event);
    return age >= 0 && age < 86400000;
  });
  return changed ? "Bei deinen Familienanfragen gibt es etwas Neues. Schreib „Familienanfragen“.\n\n" : "";
}

const help = "Schreib „Familienanfrage an Anna: Kannst du die Abholung am Freitag übernehmen?“ Das wird im Familiengedächtnis gespeichert. Die andere Person sieht die Anfrage unter „Familienanfragen“.";
const stale = { text: "Diese Anfrage ist nicht verfügbar. Schreib „Familienanfragen“ für den aktuellen Stand." };

export function editRequests(memory: Memory, cmd: NonNullable<ReturnType<typeof requestCommand>>, now: Date, graph?: FamilyGraph) {
  if (!graph) return { text: "Dafür brauche ich Zugriff auf die Familienprofile." };
  const self = graph.members.filter(m => m.linked_user_id === graph.actor);
  if (self.length !== 1) return stale;
  const all = active(memory, now);
  const items = visible(memory, graph, now);
  if (cmd.action === "help") return { text: help };
  if (cmd.action === "ask") {
    const result = resolveFamilyAssignee(cmd.name, graph.members);
    if (result.status !== "matched" || !result.member.linked_user_id || result.member.linked_user_id === graph.actor)
      return { text: "Nenn bitte den eindeutigen Namen einer anderen Person mit eigenem Ordilo-Konto in deiner Familie." };
    const to = { member: result.member.id, actor: result.member.linked_user_id };
    if (!member(graph, to)) return stale;
    if (!cmd.text || cmd.text.length > 160 || /[\p{Cc}\p{Cf}]|passwort|kennwort|\bpin\b|token|geheim|code|\d{5,}|https?:/iu.test(cmd.text))
      return { text: "Bitte höchstens 160 Zeichen ohne Links, Codes oder Zugangsdaten." };
    if (items.some(r => !r.answer && r.from.actor === graph.actor && r.to.actor === to.actor && r.text === cmd.text))
      return { text: "Diese Anfrage ist schon offen." };
    if (all.length >= 10) return { text: "Die Liste ist voll. Lösche bitte eine alte eigene Anfrage." };
    const id = crypto.randomUUID().slice(0, 8);
    if (all.some(r => r.id === id)) return stale;
    const entry = { id, from: { actor: graph.actor, member: self[0].id }, to, text: cmd.text, created: now.toISOString() };
    return { text: "Anfrage " + id + " steht für 14 Tage unter „Familienanfragen“. Noch keine Zusage. Ich habe keinen Termin geändert.",
      next: { ...memory, requests: [...all, entry] } };
  }
  if (cmd.action === "list") {
    if (!items.length) return { text: "Keine aktuellen Familienanfragen. " + help };
    const rows = items.map(r => {
      const mine = r.from.actor === graph.actor;
      const name = member(graph, mine ? r.to : r.from)!.name.slice(0, 70);
      const status = r.answer === "accepted" ? "zugesagt" : r.answer === "declined" ? "abgelehnt" : "offen";
      return "#" + r.id + (mine ? " an " : " von ") + name + " · " + status + "\n„" + r.text + "“";
    });
    const incoming = items.find(r => !r.answer && r.to.actor === graph.actor);
    const own = items.find(r => r.from.actor === graph.actor);
    if (incoming) rows.push("Antworte mit „Anfrage " + incoming.id + " übernehmen“ oder „Anfrage " + incoming.id + " ablehnen“.");
    if (own) rows.push("Zum Entfernen deiner Anfrage schreib „Anfrage " + own.id + " löschen“.");
    return rows.join("\n\n").length < 3800 ? { text: rows.join("\n\n") } : stale;
  }
  const item = items.find(r => r.id === cmd.id);
  if (!item) return stale;
  if (cmd.op === "löschen" || cmd.op === "zurückziehen") {
    if (item.from.actor !== graph.actor) return stale;
    return { text: "Die Anfrage ist gelöscht.", next: { ...memory, requests: all.filter(r => r !== item) } };
  }
  if (item.to.actor !== graph.actor || item.answer) return stale;
  const answer = cmd.op === "übernehmen" ? "accepted" as const : "declined" as const;
  return { text: (answer === "accepted" ? "Du hast zugesagt." : "Du hast abgelehnt.") +
    " Die Antwort steht unter „Familienanfragen“. Aufgaben und Termine bleiben unverändert.",
    next: { ...memory, requests: all.map(r => r === item ? { ...r, answer, answered: now.toISOString() } : r) } };
}
