import { z } from "zod";
import { calendarRule, changeRules, ruleSet } from "./calendar-rules";
import { berlinDay } from "@/lib/berlin-date";
import { subscriptionCommand, subscriptions, changeCosts } from "./subscription-costs";
import type { Memory } from "./memory";

const entry = z.strictObject({
  id: z.number().int().positive(),
  title: z.string().min(1).max(120),
  opened: z.iso.date(),
  closed: z.iso.date().optional(),
});

export const caseBook = z.strictObject({
  rules: ruleSet.optional(),
  costs: subscriptions.optional(),
  last: z.number().int().nonnegative(),
  entries: z.array(entry).max(16),
});

export function caseCommand(input: string) {
  const text = input.trim().replace(/^bitte\s+/iu, "");
  const kind = "cases" as const;
  const list = /^(?:zeige? (?:mir )?)?(meine|offene|erledigte) vorgänge[?!.]*$/iu.exec(text);
  if (list) return { kind, action: "list", filter: list[1].toLowerCase() } as const;
  const costs = subscriptionCommand(text);
  if (costs) return { kind, action: "costs", costs } as const;
  const rule = calendarRule(text);
  if (rule) return { kind, action: "rule", rule } as const;
  if (/^worauf warte ich[?!.]*$/iu.test(text)) return { kind, action: "list", filter: "offene" } as const;
  const create = /^(?:neuer vorgang|warte auf|ich warte auf)\s*:\s*([\s\S]*)$/iu.exec(text);
  if (create) return { kind, action: "create", title: create[1].trim().normalize("NFC") } as const;
  const edit = /^vorgang #?([1-9]\d{0,8}) (erledigt|wieder öffnen|löschen)[.!]?$/iu.exec(text);
  if (edit) return { kind, action: "edit", id: Number(edit[1]), op: edit[2].toLowerCase() } as const;
  if (/^(?:(?:neuer )?vorgang\b|(?:ich )?warte auf\s*:)/iu.test(text)) return { kind, action: "help" } as const;
}

const help = "Schreib „Warte auf: Erstattung“ oder „Meine Vorgänge“. Bitte keine Zugangsdaten.";
const date = (day: string) => day.split("-").reverse().join(".");

export function editCases(memory: Memory, cmd: NonNullable<ReturnType<typeof caseCommand>>, now: Date) {
  const book = memory.cases ?? { last: 0, entries: [] };
  const today = berlinDay(now);
  const next = (entries: typeof book.entries, last = book.last): Memory => ({
    ...memory, cases: { ...book, last, entries },
  });
  switch (cmd.action) {
    case "help": return { text: help };
    case "costs": {
      const result = changeCosts(book.costs, cmd.costs);
      return result.updated ? { text: result.text, next: { ...memory, cases: { ...book, costs: result.updated } } } : { text: result.text };
    }
    case "rule": {
      const result = changeRules(book.rules, cmd.rule);
      return result.updated ? { text: result.text, next: { ...memory, cases: { ...book, rules: result.updated } } } : { text: result.text };
    }
    case "list": {
      const items = book.entries.filter(item => cmd.filter === "meine" || !!item.closed === (cmd.filter === "erledigte"));
      if (!items.length) return { text: "Keine passenden Vorgänge. Mit „Meine Vorgänge“ siehst du die ganze Liste." };
      const rows = items.map(i => "#" + i.id + " " + i.title + (i.closed
        ? " · erledigt am " + date(i.closed) : " · offen seit " + date(i.opened)));
      return { text: "Deine Vorgänge in diesem Chat\n" + rows.join("\n") +
        "\n\nZum Ändern z. B. „Vorgang " + items[0].id + (items[0].closed ? " wieder öffnen" : " erledigt") +
        "“ oder „Vorgang " + items[0].id + " löschen“." };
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
        " erledigt“, sobald es so weit ist.", next: next([...book.entries, { id, title, opened: today }], id) };
    }
    case "edit": {
      const item = book.entries.find(i => i.id === cmd.id);
      if (!item) return { text: "Diesen Vorgang finde ich nicht. Schreib „Meine Vorgänge“." };
      const label = "Vorgang " + item.id;
      if (cmd.op === "löschen") return { text: label + " ist gelöscht.", next: next(book.entries.filter(i => i !== item)) };
      const close = cmd.op === "erledigt";
      if (!!item.closed === close) return { text: label + (close ? " ist schon erledigt." : " ist schon offen.") };
      return { text: label + (close ? " ist erledigt." : " ist wieder offen."),
        next: next(book.entries.map(i => i === item ? { ...i, closed: close ? today : undefined } : i)) };
    }
  }
}
