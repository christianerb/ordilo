import { goalTemplate } from "./goal-templates";

// Only explicit assignments and concrete waiting statements create private
// records. No model output, calendar, outgoing mail or purchases here.
const topics = [
  ["Urlaub", /\b(?:familienurlaub|urlaub|sommerurlaub|winterurlaub|ferienreise|reise)\b/iu],
  ["Umzug", /\b(?:umzug|wohnungswechsel)\b/iu],
  ["Einschulung", /\b(?:einschulung|schulstart)\b/iu],
  ["Kitaplatz", /\b(?:kitaplatz|kita-platz|kitasuche)\b/iu],
  ["Kindergeburtstag", /\b(?:kindergeburtstag|geburtstagsfeier)\b/iu],
  ["Geburt", /\bgeburt\b/iu],
  ["Erstattung", /\b(?:rückerstattung|erstattung|rückzahlung|kostenerstattung)\b/iu],
  ["Probetraining", /\b(?:probetraining|sportverein|schnuppertraining)\b/iu],
] as const;

export function delegationSteps(title: string) {
  const match = topics.filter(([, pattern]) => pattern.test(title));
  if (match.length !== 1) return [];
  return [...(goalTemplate(match[0][0])?.[1] ?? [])];
}

const waitingTopic = /\b(?:antwort|rückmeldung|zusage|absage|bescheid|erstattung|rückerstattung|rückzahlung|kostenvoranschlag|lieferung|bestätigung|terminbestätigung)\b/iu;

export function waitingKey(text: string) {
  return text.toLocaleLowerCase("de").normalize("NFC").trim()
    .replace(/^(?:die|den|der|das|eine[nr]?|mein[e]?|meinen|unsere[n]?) /u, "")
    .replace(/[.!]+$/u, "");
}

export function assignment(text: string) {
  const kind = "cases" as const;
  const normalized = text.normalize("NFC").trim();
  const delegated = /^(?:übernimm(?: bitte)?(?: das)?(?: für mich)?|kümmere? dich(?: bitte)?(?: für mich)? um|plane? (?:bitte )?für mich)(?:\s*[:,]\s*|\s+)([\s\S]+?)\s*[.!]?$/iu.exec(normalized);
  if (delegated && !normalized.endsWith("?")) return { kind, action: "delegate", title: delegated[1].trim() } as const;
  const waiting = /^ich warte (?:immer )?(?:noch )?auf (.+?)[.!]?$/iu.exec(normalized);
  if (waiting && !normalized.includes("?") &&
      waitingTopic.test(waiting[1]))
    return { kind, action: "waiting", title: waiting[1] } as const;
  const received = /^(?:die |der |das |meine |mein |unsere |unser )?([\p{L} -]{3,110}?) ist (?:jetzt |endlich |heute )?(?:da|angekommen|eingegangen)[.!]*$/iu.exec(normalized)
    ?? /^das mit (?:der |dem )?([\p{L} -]{3,110}?) hat sich erledigt[.!]*$/iu.exec(normalized);
  if (received && waitingTopic.test(received[1]) && !/\b(?:nicht|nie|kein[er]?|ob|wenn|vielleicht|wohl|angeblich)\b/iu.test(normalized))
    return { kind, action: "received", title: received[1] } as const;
  const done = /^bei (.+?) ist schritt ([1-9]|10) (erledigt|fertig|wieder offen)[.!]?$/iu.exec(normalized);
  if (done) return { kind, action: "namedStep", title: done[1], number: Number(done[2]), done: !/^wieder/iu.test(done[3]) } as const;
  const progress = /^(?:wie (?:weit bist du mit|steht es um)|was ist noch offen bei|stand zu) (.+?)[?!.]*$/iu.exec(normalized);
  if (progress) return { kind, action: "progress", title: progress[1] } as const;
}
