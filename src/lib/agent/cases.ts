import { z } from "zod";
import { berlinDay } from "@/lib/berlin-date";
import type { Memory } from "./memory";

const entry = z.strictObject({
  id: z.number().int().positive(),
  title: z.string().min(1).max(120),
  opened: z.iso.date(),
  review: z.iso.date().optional(),
  closed: z.iso.date().optional(),
});

export const caseBook = z.strictObject({
  last: z.number().int().nonnegative(),
  entries: z.array(entry).max(16),
});

export function caseCommand(input: string) {
  const text = input.trim().replace(/^bitte\s+/iu, "");
  const kind = "cases" as const;
  const list = /^(?:zeige? (?:mir )?)?(meine|offene|erledigte) vorgänge[?!.]*$/iu.exec(text);
  if (list) return { kind, action: "list", filter: list[1].toLowerCase() } as const;
  if (/^worauf warte ich[?!.]*$/iu.test(text)) return { kind, action: "list", filter: "offene" } as const;
  const create = /^(?:neuer vorgang|warte auf|ich warte auf)\s*:\s*([\s\S]*)$/iu.exec(text);
  if (create) return { kind, action: "create", title: create[1].trim().normalize("NFC") } as const;
  if (/^(?:was ist heute fällig bei meinen vorgängen|fällige vorgänge)[?!.]*$/iu.test(text))
    return { kind, action: "list", filter: "fällige" } as const;
  const review = /^vorgang #?([1-9]\d{0,8}) (?:in ([1-9]\d{0,2}) (tag(?:en)?|wochen?) nachfragen|nachfragen aus)[.!]?$/iu.exec(text);
  if (review) {
    const days = review[2] ? Number(review[2]) * (/^w/iu.test(review[3]) ? 7 : 1) : 0;
    return { kind, action: "review", id: Number(review[1]), days } as const;
  }
  const edit = /^vorgang #?([1-9]\d{0,8}) (erledigt|wieder öffnen|löschen)[.!]?$/iu.exec(text);
  if (edit) return { kind, action: "edit", id: Number(edit[1]), op: edit[2].toLowerCase() } as const;
  if (/^(?:(?:neuer )?vorgang\b|(?:ich )?warte auf\s*:)/iu.test(text)) return { kind, action: "help" } as const;
}

const help = "Schreib „Warte auf: Erstattung“ oder „Meine Vorgänge“. Bitte keine Zugangsdaten.";
const date = (day: string) => day.split("-").reverse().join(".");

type Case = z.infer<typeof entry>;

function due(item: Case, day: string) {
  return !item.closed && !!item.review && item.review <= day;
}

// Repeat weekly from the requested date until the user snoozes, stops or closes.
// Never put a case title into a template or lock-screen preview.
export function caseCheckIn(memory: Memory, day: string) {
  const match = memory.cases?.entries.some(item => due(item, day) &&
    (Date.parse(day) - Date.parse(item.review!)) % (7 * 86400000) === 0);
  return match ? "Gibt es schon eine Rückmeldung? Mit „Fällige Vorgänge“ siehst du, was noch offen ist.\n\n" : "";
}

export function editCases(memory: Memory, cmd: NonNullable<ReturnType<typeof caseCommand>>, now: Date) {
  const book = memory.cases ?? { last: 0, entries: [] };
  const today = berlinDay(now);
  const next = (entries: typeof book.entries, last = book.last): Memory => ({
    ...memory, cases: { last, entries },
  });
  switch (cmd.action) {
    case "help": return { text: help };
    case "list": {
      const items = book.entries.filter(item => cmd.filter === "fällige" ? due(item, today) : cmd.filter === "meine" || !!item.closed === (cmd.filter === "erledigte"));
      if (!items.length) return { text: "Keine passenden Vorgänge. Mit „Meine Vorgänge“ siehst du die ganze Liste." };
      const scheduled = items.find(i => i.review);
      const rows = items.map(i => "#" + i.id + " " + i.title + (i.closed
        ? " · erledigt am " + date(i.closed) : " · offen seit " + date(i.opened) + (i.review ? " · nachfragen ab " + date(i.review) : "")));
      return { text: "Deine Vorgänge in diesem Chat\n" + rows.join("\n") +
        "\n\nZum Ändern z. B. „Vorgang " + items[0].id + (items[0].closed ? " wieder öffnen" : " erledigt") +
        "“ oder „Vorgang " + items[0].id + " löschen“." +
        (scheduled ? " Zum Pausieren „Vorgang " + scheduled.id + " nachfragen aus“." : "") };
    }
    case "create": {
      const title = cmd.title;
      if (!title || title.length > 120 || /[\p{Cc}\p{Cf}]|passwort|kennwort|\bpin\b|token|geheim|code|\d{5,}|api[- ]?key/iu.test(title))
        return { text: help };
      const existing = book.entries.find(i => !i.closed && i.title.toLowerCase() === title.toLowerCase());
      if (existing) return { text: "Vorgang " + existing.id + " ist schon offen." };
      if (book.entries.length >= 16) return { text: "Lösche zuerst einen alten Vorgang. „Meine Vorgänge“ zeigt alle Nummern." };
      const id = book.last + 1;
      return { text: "Vorgang " + id + " ist nur für diese WhatsApp-Verbindung gespeichert. Schreib „Vorgang " + id +
        " erledigt“, sobald es so weit ist. Für eine Rückfrage im Morgenbriefing schreib „Vorgang " + id + " in 7 Tagen nachfragen“.", next: next([...book.entries, { id, title, opened: today }], id) };
    }
    case "review": {
      const item = book.entries.find(i => i.id === cmd.id);
      if (!item || item.closed) return { text: "Diesen offenen Vorgang finde ich nicht. Schreib „Offene Vorgänge“." };
      if (cmd.days > 365) return { text: "Wähle bitte höchstens 365 Tage." };
      const review = cmd.days ? new Date(Date.parse(today) + cmd.days * 86400000).toISOString().slice(0, 10) : undefined;
      const text = review ? "Ab " + date(review) + " frage ich wöchentlich im Morgenbriefing nach. " +
        "Dafür muss „Morgenbriefing an“ aktiv sein. Zum Stoppen „Vorgang " + item.id + " nachfragen aus“."
        : "Für Vorgang " + item.id + " frage ich nicht mehr nach.";
      return { text, next: next(book.entries.map(i => i === item ? { ...i, review } : i)) };
    }
    case "edit": {
      const item = book.entries.find(i => i.id === cmd.id);
      if (!item) return { text: "Diesen Vorgang finde ich nicht. Schreib „Meine Vorgänge“." };
      const label = "Vorgang " + item.id;
      if (cmd.op === "löschen") return { text: label + " ist gelöscht.", next: next(book.entries.filter(i => i !== item)) };
      const close = cmd.op === "erledigt";
      if (!!item.closed === close) return { text: label + (close ? " ist schon erledigt." : " ist schon offen.") };
      return { text: label + (close ? " ist erledigt." : " ist wieder offen."),
        next: next(book.entries.map(i => i === item ? { ...i, review: undefined, closed: close ? today : undefined } : i)) };
    }
  }
}
