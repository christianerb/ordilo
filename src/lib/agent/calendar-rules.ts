import { z } from "zod";

export const ruleSet = z.strictObject({
  last: z.number().int().nonnegative(),
  entries: z.array(z.strictObject({
    id: z.number().int().positive(),
    tomorrow: z.boolean(),
    event: z.string().min(1).max(64),
    reminder: z.string().min(1).max(100),
    paused: z.boolean(),
  })).max(6),
});
type Rules = z.infer<typeof ruleSet>;
export const key = (s: string) => s.normalize("NFC").toLowerCase().trim().replace(/\s+/gu, " ");
const help = "Schreib „Regel: Wenn morgen Schwimmen ist, erinnere mich an die Schwimmtasche“. Ich prüfe den genauen Termintitel für dein Morgenbriefing.";

export function calendarRule(text: string) {
  if (/^(?:zeige? (?:mir )?)?meine (?:kalender)?regeln[?!.]*$/iu.test(text)) return { op: "list" } as const;
  const create = /^(?:regel:\s*)?wenn (heute|morgen) (.{1,64}?) ist,? erinnere? mich (?:bitte )?an (.+)$/iu.exec(text);
  if (create) return { op: "create", tomorrow: key(create[1]) === "morgen", event: create[2].trim(),
    reminder: create[3].trim().replace(/[.!]$/u, "") } as const;
  const edit = /^regel #?([1-9]\d{0,8}) (pausieren|aktivieren|löschen)[.!]?$/iu.exec(text);
  if (edit) return { op: "edit", id: Number(edit[1]), action: key(edit[2]) } as const;
  if (/^regel(?:\s*:| #?\d)/iu.test(text)) return { op: "help" } as const;
}

export function changeRules(previous: Rules | undefined, cmd: NonNullable<ReturnType<typeof calendarRule>>): { text: string; updated?: Rules } {
  const { last, entries } = previous ?? { last: 0, entries: [] };
  if (cmd.op === "help") return { text: help };
  if (cmd.op === "list") return { text: entries.length ? entries.map(r =>
    "Regel " + r.id + (r.paused ? " (pausiert)" : "") + " · " + (r.tomorrow ? "Morgen" : "Heute") +
    " „" + r.event + "“ → " + r.reminder).join("\n") +
    "\nDu kannst eine Regel pausieren, aktivieren oder löschen, z. B. „Regel " + entries[0].id + " löschen“." : help };
  if (cmd.op === "create") {
    const { tomorrow, event, reminder } = cmd;
    if (!event || !reminder || reminder.length > 100 || /[\p{Cc}\p{Cf}]|passwort|kennwort|token|code|\bpin\b|\d{5,}|https?:|\?/iu.test(event + " " + reminder))
      return { text: help };
    const existing = entries.find(r => r.tomorrow === tomorrow && key(r.event) === key(event) && key(r.reminder) === key(reminder));
    if (existing) return { text: "Regel " + existing.id + " gibt es schon. Schreib „Meine Regeln“." };
    if (entries.length >= 6) return { text: "Du hast sechs Regeln. Lösche bitte zuerst eine mit „Regel“ und der Nummer." };
    const id = last + 1;
    return { text: "Regel " + id + " ist in diesem Chat gespeichert. Bei einem Termin mit dem genauen Titel „" + event +
      "“ erscheint der Hinweis im Morgenbriefing " + (tomorrow ? "am Vortag" : "am selben Tag") +
      ". Dafür brauchst du Kalenderzugriff und „Morgenbriefing an“. Mit „Regel " + id + " pausieren“ setzt du die Regel aus.",
      updated: { last: id, entries: [...entries, { id, tomorrow, event, reminder, paused: false }] } };
  }
  if (!entries.some(r => r.id === cmd.id)) return { text: "Diese Regel finde ich nicht. Schreib „Meine Regeln“." };
  if (cmd.action === "löschen") return { text: "Regel " + cmd.id + " ist gelöscht.",
    updated: { last, entries: entries.filter(r => r.id !== cmd.id) } };
  const paused = cmd.action === "pausieren";
  return { text: "Regel " + cmd.id + (paused ? " pausiert." : " ist aktiv."),
    updated: { last, entries: entries.map(r => r.id === cmd.id ? { ...r, paused } : r) } };
}

export function remindersFor(rules: Rules | undefined, today: string[], tomorrow: string[]) {
  return (rules?.entries ?? []).flatMap(rule => !rule.paused &&
    (rule.tomorrow ? tomorrow : today).some(title => key(title) === key(rule.event))
      ? [(rule.tomorrow ? "Morgen" : "Heute") + " „" + rule.event + "“ · Denk an " + rule.reminder + "."]
      : []);
}
