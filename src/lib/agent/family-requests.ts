import { calendarDates, parseGermanCalendarDate } from "./calendar-request";
import { z } from "zod";
import { handoffLink } from "./handoff-link";
import type { FamilyGraph } from "./family-graph";
import { resolveFamilyAssignee } from "./family-names";
import type { Memory } from "./memory";

const party = z.strictObject({ member: z.uuid(), actor: z.uuid() });
const request = z.strictObject({
  handoff: handoffLink.optional(),
  id: z.string().regex(/^[a-f0-9]{8}$/),
  from: party, to: party,
  text: z.string().min(1).max(160),
  created: z.iso.datetime(),
  answer: z.enum(["accepted", "declined"]).optional(),
  answered: z.iso.datetime().optional(),
  withdrawn: z.strictObject({ by: z.enum(["from", "to"]), at: z.iso.datetime() }).optional(),
});
export type FamilyRequest = z.infer<typeof request>;
// One conversation cannot exhaust the whole family's active slots.
const senderLimit = 10;
const familyLimit = 80;
export const familyRequests = z.array(request).max(familyLimit);

export function noticeParties(item: FamilyRequest) {
  const author = item.withdrawn?.by ?? (item.answer ? "to" : "from");
  return { author: item[author], target: item[author === "from" ? "to" : "from"] };
}

// Preserve token order, numbers and negation. This is an identity check,
// never a classifier for the language or the type of responsibility.
function requestKey(text: string, created: string) {
  // Relative dates refer to the asking day, not the day someone answers.
  for (const [date] of calendarDates(text)) text = text.replace(date, parseGermanCalendarDate(date, created) || date);
  return text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(" ");
}

function pendingConflict(items: FamilyRequest[], text: string, created: string) {
  const key = requestKey(text, created);
  return key && items.find(r => !r.withdrawn && r.answer !== "declined" && requestKey(r.text, r.created) === key);
}

export function requestLine(r: FamilyRequest, graph: FamilyGraph) {
  const mine = r.from.actor === graph.actor;
  const name = member(graph, mine ? r.to : r.from)?.name.slice(0, 70);
  if (!name) return "";
  const status = r.withdrawn ? (r.handoff ? "zurückgezogen · Kalender prüfen" : "zurückgezogen") : r.answer === "accepted" ? (r.handoff ? "Termin übernommen · aktueller Stand im Kalender" : "zugesagt") : r.answer === "declined" ? "abgelehnt" : "offen";
  return (mine ? "An " : "Von ") + name + " · " + askedOn(r.created) + " · " + status + "\n„" + r.text + "“";
}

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

export function visibleRequests(memory: Memory, graph: FamilyGraph, now: Date) {
  return active(memory, now).filter(r => (r.from.actor === graph.actor || r.to.actor === graph.actor) &&
    member(graph, r.from) && member(graph, r.to));
}

// Only a generic prompt in the subscribed briefing. Never send the other person's words.
export function requestHint(memory: Memory, graph: FamilyGraph, now: Date) {
  if (!memory.initiative) return "";
  const changed = visibleRequests(memory, graph, now).some(r => {
    const event = noticeParties(r).target.actor === graph.actor ? r.withdrawn?.at ?? r.answered ?? r.created : undefined;
    if (!event) return false;
    const age = now.getTime() - Date.parse(event);
    return age >= 0 && age < 86400000;
  });
  return changed ? "Bei deinen Familienanfragen gibt es etwas Neues. Schreib „Familienanfragen“.\n\n" : "";
}

// Requests keep the sender's words, including "morgen". Show what they refer to.
export function askedOn(created: string, timezone = "Europe/Berlin") {
  return new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "numeric", timeZone: timezone })
    .format(new Date(created));
}

const help = "Sag mir einfach, wen ich was fragen soll. Zum Beispiel „Frag Ben, ob er Freitag Mia abholt.“";
const stale = { text: "Diese Anfrage ist nicht verfügbar. Schreib „Familienanfragen“ für den aktuellen Stand." };

export type RequestCommand = NonNullable<ReturnType<typeof requestCommand>> &
  { handoff?: z.infer<typeof handoffLink>; person?: string | null; view?: "mine" | "theirs" | "pending" | "all" };
export function editRequests(memory: Memory, cmd: RequestCommand, now: Date, graph?: FamilyGraph): { text: string; next?: Memory } {
  if (!graph) return { text: "Dafür brauche ich Zugriff auf die Familienprofile." };
  const self = graph.members.filter(m => m.linked_user_id === graph.actor);
  if (self.length !== 1) return stale;
  const all = active(memory, now);
  const items = visibleRequests(memory, graph, now);
  if (cmd.action === "help") return { text: help };
  if (cmd.action === "ask") {
    const result = resolveFamilyAssignee(cmd.name, graph.members);
    if (result.status !== "matched" || !result.member.linked_user_id || result.member.linked_user_id === graph.actor)
      return { text: "Nenn bitte den eindeutigen Namen einer anderen Person mit eigenem Ordilo-Konto in deiner Familie." };
    const to = { member: result.member.id, actor: result.member.linked_user_id };
    if (!member(graph, to)) return stale;
    if (!cmd.text || cmd.text.length > 160 || /[\p{Cc}\p{Cf}]|passwort|kennwort|\bpin\b|token|geheim|code|\d{5,}|https?:/iu.test(cmd.text))
      return { text: "Bitte höchstens 160 Zeichen ohne Links, Codes oder Zugangsdaten." };
    if (cmd.handoff && all.some(r => !r.withdrawn && !r.answer && r.handoff?.id === cmd.handoff?.id))
      return { text: "Für diesen Termin ist schon eine Übergabe offen. Bitte klärt zuerst diese Anfrage." };
    const conflict = pendingConflict(items.filter(r => !(r.handoff && r.answer)), cmd.text, now.toISOString());
    if (conflict) return { text: "Dafür gibt es bereits eine Anfrage. Bitte kläre zuerst, wer übernimmt.\n" +
      requestLine(conflict, graph) };
    if (all.filter(r => r.from.actor === graph.actor && !r.withdrawn && r.answer !== "declined").length >= senderLimit)
      return { text: "Du hast bereits zehn laufende Anfragen. Prüfe bitte zuerst deine Familienanfragen." };
    if (all.length >= familyLimit) return { text: "Die gemeinsame Liste ist voll. Ältere Anfragen laufen nach 14 Tagen ab." };
    const id = crypto.randomUUID().slice(0, 8);
    if (all.some(r => r.id === id)) return stale;
    const entry = { id, ...(cmd.handoff && { handoff: cmd.handoff }), from: { actor: graph.actor, member: self[0].id }, to, text: cmd.text, created: now.toISOString() };
    return { text: "Die Anfrage an " + result.member.name.slice(0, 70) + " ist für 14 Tage gespeichert. Noch keine Zusage.",
      next: { ...memory, requests: [...all, entry] } };
  }
  if (cmd.action === "list" && (cmd.person || (cmd.view && cmd.view !== "all"))) {
    // Limit a question to the speaker's side and the requested counterpart.
    // The global inbox and its action buttons are separate.
    const other = cmd.person && resolveFamilyAssignee(cmd.person, graph.members);
    if (other && (other.status !== "matched" || !other.member.linked_user_id || other.member.linked_user_id === graph.actor))
      return { text: "Mit wem genau? Nenn mir bitte einen eindeutigen Namen aus deiner Familie." };
    const filtered = items.filter(item => {
      const mine = item.to.actor === graph.actor;
      if (other && other.status === "matched" && (mine ? item.from : item.to).member !== other.member.id) return false;
      if (cmd.view === "pending") return !item.answer && !item.withdrawn;
      if (cmd.view === "mine" || cmd.view === "theirs")
        return mine === (cmd.view === "mine") && item.answer === "accepted" && !item.withdrawn;
      return true;
    }).sort((a,b) => Date.parse(b.withdrawn?.at ?? b.answered ?? b.created) - Date.parse(a.withdrawn?.at ?? a.answered ?? a.created));
    const title = cmd.view === "mine" ? "Das hast du zugesagt" : cmd.view === "theirs" ? "Das wurde dir zugesagt" :
      cmd.view === "pending" ? "Noch offen" : "Eure Absprachen";
    if (!filtered.length) return { text: "Ich finde dazu keine passende Familienanfrage aus den letzten 14 Tagen." };
    const lines = filtered.slice(0, 10).map(item => requestLine(item, graph));
    if (filtered.length > lines.length) lines.push("Weitere Einträge siehst du unter „Familienanfragen“.");
    return { text: [title, ...lines].join("\n\n") };
  }
  if (cmd.action === "list") {
    if (!items.length) return { text: "Keine aktuellen Familienanfragen. " + help };
    return { text: items.map(r => requestLine(r, graph)).join("\n\n") };
  }
  const item = items.find(r => r.id === cmd.id);
  if (!item || item.withdrawn) return stale;
  if (cmd.op === "löschen" || cmd.op === "zurückziehen") {
    if (item.answer === "accepted") {
      // Do not let an old remove button silently revoke an agreement.
      if (cmd.op !== "zurückziehen") return { text: "Diese Zusage ist noch gültig. Öffne „Familienanfragen“, um sie zurückzuziehen." };
      const by = item.from.actor === graph.actor ? "from" as const : "to" as const;
      const withdrawn = { by, at: now.toISOString() };
      return { text: "Die Absprache ist zurückgezogen. Bitte klärt die Zuständigkeit neu. Termine bleiben unverändert.",
        next: { ...memory, requests: all.map(r => r === item ? { ...r, withdrawn } : r) } };
    }
    if (item.from.actor !== graph.actor) return stale;
    return { text: "Die Anfrage ist gelöscht.", next: { ...memory, requests: all.filter(r => r !== item) } };
  }
  if (item.to.actor !== graph.actor || item.answer) return stale;
  if (item.handoff && cmd.op !== "ablehnen" && cmd.op !== "confirmHandoff")
    return { text: "Bitte prüfe und bestätige die Übergabe über „Familienanfragen“." };
  const answer = cmd.op === "übernehmen" || cmd.op === "confirmHandoff" ? "accepted" as const : "declined" as const;
  // Older clients may already have created overlapping requests. Subsequent
  // answers re-read the winning family revision before checking exclusivity.
  if (answer === "accepted" && pendingConflict(all.filter(r => r.id !== item.id && r.from.actor === item.from.actor && !r.handoff && r.answer === "accepted"), item.text, item.created))
    return { text: "Die Zuständigkeit ist unklar. Bitte stimmt euch direkt ab. Ich habe keine zweite Zusage gespeichert." };
  return { text: item.handoff && answer === "accepted"
    ? "Du hast den Termin übernommen. Du bist jetzt im Familienkalender zuständig."
    : (answer === "accepted" ? "Du hast zugesagt." : "Du hast abgelehnt.") +
      " Die Antwort steht unter „Familienanfragen“. Aufgaben und Termine bleiben unverändert.",
    next: { ...memory, requests: all.map(r => r === item ? { ...r, answer, answered: now.toISOString() } : r) } };
}
