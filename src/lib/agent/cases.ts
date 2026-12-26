import { caseReview } from "./forgotten";
import { z } from "zod";
import { calendarRule, changeRules, ruleSet } from "./calendar-rules";
import { berlinDay } from "@/lib/berlin-date";
import { subscriptionCommand, subscriptions, changeCosts } from "./subscription-costs";
import type { Memory } from "./memory";
import { goalTemplate, templateHelp } from "./goal-templates";
import { assignment, delegationSteps, waitingKey } from "./delegation";

const entry = z.strictObject({
  id: z.number().int().positive(),
  title: z.string().min(1).max(120),
  opened: z.iso.date(),
  steps: z.array(z.strictObject({
    title: z.string().min(1).max(100),
    done: z.iso.date().optional(),
  })).max(10).optional(),
  review: z.iso.date().optional(),
  once: z.literal(true).optional(),
  closed: z.iso.date().optional(),
  waiting: z.literal(true).optional(),
});

export const caseBook = z.strictObject({
  rules: ruleSet.optional(),
  costs: subscriptions.optional(),
  autonomy: z.number().int().min(1).max(4).optional(),
  preview: z.strictObject({
    title: z.string().min(1).max(120), goal: z.boolean(), until: z.iso.datetime(),
  }).optional(),
  last: z.number().int().nonnegative(),
  entries: z.array(entry).max(16),
});

export function caseCommand(input: string) {
  const text = input.trim().replace(/^bitte\s+/iu, "");
  const kind = "cases" as const;
  if (/^(?:was hab(?:e)? ich (?:noch |vielleicht )?vergessen|was ist (?:mir|uns) (?:vielleicht )?durchgerutscht|was habe ich übersehen)[?!.]*$/iu.test(text))
    return { kind, action: "forgotten" } as const;
  const mode = /^(?:meine |auftrags[ -]?)?autonomie(?: (?:stufe )?([1-4]))?[?!.]*$/iu.exec(text);
  if (mode) return { kind, action: "mode", level: mode[1] ? Number(mode[1]) : undefined } as const;
  const preview = /^(?:auftragsentwurf|plan) (zeigen|übernehmen|verwerfen)[.!]?$/iu.exec(text);
  if (preview) return { kind, action: "preview", operation: preview[1].toLowerCase() } as const;
  const goal = /^(?:neues ziel|mein ziel|ziel)\s*:\s*([\s\S]*)$/iu.exec(text);
  if (goal) return { kind, action: "create", title: goal[1].trim().normalize("NFC"), goal: true } as const;
  if (/^(?:zeige? (?:mir )?)?meine ziele[?!.]*$/iu.test(text))
    return { kind, action: "list", filter: "ziele" } as const;
  if (/^(?:zeige? (?:mir )?)?(?:zielvorlagen|vorlagen für ziele)[?!.]*$/iu.test(text))
    return { kind, action: "templates" } as const;
  const delegated = assignment(text);
  if (delegated) return delegated;
  const template = /^ziel #?([1-9]\d{0,8}) vorlage ([\p{L}]+)( übernehmen)?[.!]?$/iu.exec(text);
  if (template) return { kind, action: "template", id: Number(template[1]), name: template[2], apply: !!template[3] } as const;
  const check = /^frage? mich(?: bitte)? (morgen|übermorgen|in ([1-9]\d{0,2}) (tag(?:en)?|wochen?))[:,]\s*(.+)$/iu.exec(text);
  if (check) {
    const days = check[2] ? Number(check[2]) * (/^w/iu.test(check[3]) ? 7 : 1) : /^m/iu.test(check[1]) ? 1 : 2;
    return { kind, action: "checkIn", days, title: check[4].trim().normalize("NFC") } as const;
  }
  if (/^frage? mich(?: bitte)? (?:morgen|übermorgen|in \d+ (?:tagen?|wochen?))\b/iu.test(text))
    return { kind, action: "checkHelp" } as const;
  const show = /^(?:(?:zeige? (?:mir )?|wie weit bin ich mit |was fehlt noch bei ))?ziel #?([1-9]\d{0,8})[?!.]*$/iu.exec(text);
  if (show) return { kind, action: "showGoal", id: Number(show[1]) } as const;
  const add = /^ziel #?([1-9]\d{0,8})[, ]+schritte?\s*:\s*([\s\S]*)$/iu.exec(text);
  if (add) return { kind, action: "append", id: Number(add[1]), titles: add[2].split(/[;\n]/u).map(t => t.trim().normalize("NFC")) } as const;
  const update = /^ziel #?([1-9]\d{0,8})[, ]+schritt ([1-9]|10) (erledigt|wieder öffnen)[.!]?$/iu.exec(text);
  if (update) return { kind, action: "step", id: Number(update[1]), number: Number(update[2]), done: /^erledigt$/iu.test(update[3]) } as const;
  const list = /^(?:zeige? (?:mir )?)?(meine|offene|erledigte) vorgänge[?!.]*$/iu.exec(text);
  if (list) return { kind, action: "list", filter: list[1].toLowerCase() } as const;
  const costs = subscriptionCommand(text);
  if (costs) return { kind, action: "costs", costs } as const;
  const rule = calendarRule(text);
  if (rule) return { kind, action: "rule", rule } as const;
  if (/^worauf warte ich[?!.]*$/iu.test(text)) return { kind, action: "list", filter: "offene" } as const;
  const create = /^(?:neuer vorgang|warte auf|ich warte auf)\s*:\s*([\s\S]*)$/iu.exec(text);
  if (create) return { kind, action: "create", title: create[1].trim().normalize("NFC") } as const;
  if (/^(?:was ist heute fällig bei meinen vorgängen|fällige vorgänge)[?!.]*$/iu.test(text))
    return { kind, action: "list", filter: "fällige" } as const;
  const review = /^(?:vorgang|ziel) #?([1-9]\d{0,8}) (?:in ([1-9]\d{0,2}) (tag(?:en)?|wochen?) nachfragen|nachfragen aus)[.!]?$/iu.exec(text);
  if (review) {
    const days = review[2] ? Number(review[2]) * (/^w/iu.test(review[3]) ? 7 : 1) : 0;
    return { kind, action: "review", goal: /^ziel/iu.test(text), id: Number(review[1]), days } as const;
  }
  const edit = /^(?:vorgang|ziel) #?([1-9]\d{0,8}) (erledigt|wieder öffnen|löschen)[.!]?$/iu.exec(text);
  if (edit) return { kind, action: "edit", goal: /^ziel/iu.test(text), id: Number(edit[1]), op: edit[2].toLowerCase() } as const;
  if (/^(?:(?:neues |mein )?ziel\s*:|ziel #?\d)/iu.test(text)) return { kind, action: "goalHelp" } as const;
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
  if (memory.cases?.autonomy === 1) return "";
  if (memory.cases?.entries.some(item => item.once && item.review === day && !item.closed))
    return "Du wolltest heute über etwas nachdenken. Mit „Fällige Vorgänge“ siehst du deine Rückfrage und weitere offene Punkte.\n\n";
  const match = memory.cases?.entries.some(item => !item.once && due(item, day) &&
    (Date.parse(day) - Date.parse(item.review!)) % (7 * 86400000) === 0);
  return match ? "Gibt es schon eine Rückmeldung? Mit „Fällige Vorgänge“ siehst du, was noch offen ist.\n\n" : "";
}

const checkHelp = "Schreib z. B. „Frag mich morgen: Wie lief das Gespräch?“ oder „Frag mich in 3 Tagen: Wie geht es mir?“ Nimm bis zu 120 Zeichen ohne Zugangsdaten und höchstens 365 Tage.";
const goalHelp = "Schreib „Neues Ziel: Umzug“ und dann z. B. „Ziel 1 Schritte: Angebote einholen; Kartons besorgen“. „Meine Ziele“ zeigt die Nummern.";
const unsafe = /[\p{Cc}\p{Cf}]|passwort|kennwort|\bpin\b|token|geheim|code|\d{5,}|api[- ]?key/iu;

function goalSummary(item: Case) {
  const steps = item.steps ?? [];
  const label = "Ziel " + item.id;
  const rows = steps.map((step, index) => (index + 1) + ". " + step.title + (step.done ? " ✓ " + date(step.done) : ""));
  const first = steps.findIndex(step => !step.done);
  const hint = item.closed ? "Abgeschlossen am " + date(item.closed) :
    !steps.length ? "Ergänze Schritte mit „" + label + " Schritte: Erster Schritt; Zweiter Schritt“. Mit „Zielvorlagen“ siehst du fertige Checklisten." :
    first < 0 ? "Ist das Ziel erreicht? Dann schreib „" + label + " erledigt“." :
    "Als Nächstes: " + steps[first].title + ". Zum Abhaken „" + label + " Schritt " + (first + 1) + " erledigt“.";
  return [label + " · " + item.title, ...rows, hint].join("\n");
}

export function editCases(memory: Memory, cmd: NonNullable<ReturnType<typeof caseCommand>>, now: Date): { text: string; next?: Memory } {
  const book: z.infer<typeof caseBook> = memory.cases ?? { last: 0, entries: [] };
  const today = berlinDay(now);
  const next = (entries: typeof book.entries, last = book.last): Memory => ({
    ...memory, cases: { ...book, last, entries },
  });
  const levels = [
    "1 · Fragen beantworten, neue Aufträge und Rückfragen pausieren",
    "2 · Schritte vorschlagen, ohne den Auftrag zu speichern",
    "3 · Einen privaten Entwurf zur Übernahme vorbereiten",
    "4 · Ausdrücklich übergebene Aufträge privat planen und im aktivierten Morgenbriefing nachfassen",
  ];
  const mode = book.autonomy ?? 4;
  const summary = (title: string, goal: boolean) => {
    const steps = goal ? delegationSteps(title) : [];
    return [title, ...steps.map((step,i) => (i+1) + ". " + step),
      ...(steps.length ? [] : [goal ? "Lege zuerst fest, woran du den Erfolg erkennst." : "Prüfe, wann du zuletzt nachgefragt hast."])].join("\n");
  };
  switch (cmd.action) {
    case "forgotten": return { text: caseReview(memory, today) || "Bei deinen Vorgängen und Zielen steht gerade nichts zur Prüfung an." };
    case "mode": {
      const current = cmd.level ?? mode;
      const text = ["Private Aufträge · Stufe " + current, ...levels, "Wechseln mit „Autonomie 2“. " +
        "Das betrifft „Übernimm“ und „Ich warte auf“. Dokumentablage und Freigaben bleiben gleich. Ich buche und verschicke nichts für dich."].join("\n");
      if (current === mode) return { text };
      return { text: text + (book.preview ? "\nDer bisherige Entwurf wurde verworfen." : ""),
        next: { ...memory, cases: { ...book, autonomy: current, preview: undefined } } };
    }
    case "preview": {
      const draft = book.preview;
      if (!draft || mode !== 3 || Date.parse(draft.until) <= now.getTime()) return { text: "Es gibt keinen aktuellen Entwurf.",
        ...(draft ? { next: { ...memory, cases: { ...book, preview: undefined } } } : {}) };
      if (cmd.operation === "zeigen") return { text: summary(draft.title,draft.goal) + "\n„Plan übernehmen“ oder „Plan verwerfen“." };
      const cleared = { ...memory, cases: { ...book, preview: undefined } };
      if (cmd.operation === "verwerfen") return { text: "Entwurf verworfen.", next: cleared };
      const accepted = editCases({ ...memory, cases: { ...book, preview: undefined, autonomy: 4 } },
        { kind: "cases", action: draft.goal ? "delegate" : "waiting", title: draft.title }, now);
      if (!accepted.next?.cases) return { text: accepted.text };
      return { text: accepted.text, next: { ...memory, cases: { ...accepted.next.cases, autonomy: 3 } } };
    }
    case "goalHelp": return { text: goalHelp };
    case "checkHelp": return { text: checkHelp };
    case "namedStep":
    case "progress": {
      const term = cmd.title.toLocaleLowerCase("de").replace(/^(?:dem|der|den|meinem|meiner|unserem|unserer) /u, "");
      if (term.length < 3) return { text: "Wie heißt der Vorgang? „Meine Vorgänge“ zeigt dir alle." };
      const items = book.entries.filter(item => !item.closed && item.title.toLocaleLowerCase("de").includes(term));
      if (!items.length) return { text: "Dazu finde ich keinen offenen Vorgang. „Meine Vorgänge“ zeigt dir alle." };
      if (items.length > 1) return { text: "Welchen meinst du?\n" + items.map(i => "#" + i.id + " " + i.title).join("\n") };
      const [item] = items;
      if (cmd.action === "namedStep")
        return editCases(memory, { kind: "cases", action: "step", id: item.id, number: cmd.number, done: cmd.done }, now);
      return { text: item.steps ? goalSummary(item) : "Noch offen seit " + date(item.opened) + " · " + item.title +
        (item.review ? "\nNächste Prüfung ab " + date(item.review) : "") + "\nZum Abschließen „Vorgang " + item.id + " erledigt“." };
    }
    case "received": {
      const term = waitingKey(cmd.title);
      const candidates = book.entries.filter(item => {
        if (item.closed || !item.waiting || item.steps || item.once) return false;
        const key = waitingKey(item.title);
        return key === term || key.startsWith(term + " ");
      });
      if (!candidates.length) return { text: "Dazu finde ich keinen offenen Wartevorgang. „Worauf warte ich?“ zeigt dir deine Liste." };
      if (candidates.length > 1)
        return { text: "Welche meinst du?\n" + candidates.map(i => "#" + i.id + " " + i.title).join("\n") +
          "\nSchreib zum Beispiel „Vorgang " + candidates[0].id + " erledigt“." };
      const [item] = candidates;
      const title = waitingKey(item.title);
      const suffix = title.slice(term.length);
      const oneSource = [" von ", " vom "].some(prefix => suffix.startsWith(prefix)) &&
        ![" und ", " oder ", ",", "&", "/"].some(separator => suffix.includes(separator));
      if (title !== term && !oneSource)
        return { text: "Ist „" + item.title + "“ vollständig erledigt? Bis dahin frage ich weiter nach." };
      const result = editCases(memory, { kind: "cases", action: "edit", id: item.id, goal: false, op: "erledigt" }, now);
      return { ...result, text: "Erledigt · " + item.title + ". Ich frage dazu nicht mehr nach. Mit „Vorgang " +
        item.id + " wieder öffnen“ holst du den Eintrag zurück." };
    }
    case "waiting":
    case "delegate": {
      if (mode === 1) return { text: "Neue Aufträge sind pausiert. Mit „Autonomie“ siehst du deine Einstellungen." };
      if (/^(?:das|es|das für mich|für mich)$/iu.test(cmd.title) || cmd.title.includes("?"))
        return { text: "Was genau soll ich für dich planen? Schreib zum Beispiel „Übernimm für mich den Sommerurlaub“." };
      const goal = cmd.action === "delegate";
      if (!cmd.title || cmd.title.length > 120 || unsafe.test(cmd.title)) return { text: help };
      if (mode === 2) return { text: "Vorschlag für " + summary(cmd.title, goal) + "\nIch habe keinen Auftrag angelegt." };
      if (mode === 3) {
        if (book.preview && Date.parse(book.preview.until) > now.getTime())
          return { text: "Du hast noch einen Entwurf. Schreib „Plan zeigen“, „Plan verwerfen“ oder „Plan übernehmen“." };
        const preview = { title: cmd.title, goal, until: new Date(now.getTime() + 7 * 86400000).toISOString() };
        return { text: "Privater Entwurf, 7 Tage gültig · " + summary(cmd.title,goal) +
          "\nMit „Plan übernehmen“ starten und im aktiven Morgenbriefing wöchentlich nachfassen. Oder „Plan verwerfen“.",
          next: { ...memory, cases: { ...book, preview } } };
      }
      const added = editCases(memory, goal
        ? { kind: "cases", action: "create", title: cmd.title, goal: true }
        : { kind: "cases", action: "create", title: cmd.title }, now);
      if (!added.next?.cases) return added;
      const { entries, last } = added.next.cases;
      const steps = goal ? delegationSteps(cmd.title).map(title => ({ title })) : undefined;
      const item = { ...entries[entries.length - 1], steps, waiting: goal ? undefined : true as const };
      const planned = editCases(next([...entries.slice(0, -1), item], last),
        { kind: "cases", action: "review", id: last, goal, days: 7 }, now);
      return {
        text: (goal ? "Ich habe einen privaten Plan angelegt. Ich habe nichts verschickt oder gebucht.\n" + goalSummary(item)
          : "Ich behalte „" + item.title + "“ hier privat im Blick. Wenn es geklärt ist, schreib „Vorgang " + last + " erledigt“.") +
          "\n\n" + planned.text, next: planned.next,
      };
    }
    case "checkIn": {
      if (mode === 1) return { text: "Rückfragen sind pausiert. Mit „Autonomie“ siehst du deine Einstellungen." };
      if (cmd.days > 365 || !cmd.title || cmd.title.length > 120 || unsafe.test(cmd.title)) return { text: checkHelp };
      const added = editCases(memory, { kind: "cases", action: "create", title: cmd.title }, now);
      if (!added.next?.cases) return added;
      const { last, entries } = added.next.cases;
      const review = new Date(Date.parse(today) + cmd.days * 86400000).toISOString().slice(0, 10);
      return {
        text: "Vorgang " + last + " ist privat gespeichert. Am " + date(review) +
          " erscheint einmalig ein neutraler Hinweis im aktivierten Morgenbriefing. „Fällige Vorgänge“ zeigt dann deine Frage. Zum Entfernen „Vorgang " + last + " löschen“.",
        next: next(entries.map(item => item.id === last ? { ...item, review, once: true } : item), last),
      };
    }
    case "showGoal":
    case "append":
    case "step": {
      const item = book.entries.find(i => i.id === cmd.id);
      if (!item?.steps) return { text: "Dieses Ziel finde ich nicht. " + goalHelp };
      if (cmd.action === "showGoal") return { text: goalSummary(item) };
      if (item.closed) return { text: "Das Ziel ist abgeschlossen. Zum Ändern „Ziel " + item.id + " wieder öffnen“." };
      let steps = item.steps;
      if (cmd.action === "append") {
        if (steps.length + cmd.titles.length > 10 || cmd.titles.some(t => !t || t.length > 100 || unsafe.test(t)))
          return { text: "Nimm bis zu zehn kurze Schritte ohne Zugangsdaten. Ich habe nichts ergänzt." };
        const titles = [...steps.map(s => s.title), ...cmd.titles].map(t => t.toLowerCase());
        if (new Set(titles).size !== titles.length) return { text: "Ein Schritt ist doppelt. Ich habe nichts ergänzt." };
        steps = [...steps, ...cmd.titles.map(title => ({ title }))];
      } else {
        const step = steps[cmd.number - 1];
        if (!step || !!step.done === cmd.done) return { text: goalSummary(item) };
        steps = steps.map(s => s === step ? { ...s, done: cmd.done ? today : undefined } : s);
      }
      const updated = { ...item, steps };
      return { text: goalSummary(updated), next: next(book.entries.map(i => i === item ? updated : i)) };
    }
    case "templates": return { text: templateHelp };
    case "template": {
      const plan = goalTemplate(cmd.name);
      if (!plan) return { text: templateHelp };
      const item = book.entries.find(i => i.id === cmd.id);
      if (!item?.steps || item.closed) return { text: "Dieses offene Ziel finde ich nicht. Schreib „Meine Ziele“." };
      const [name, titles] = plan;
      const missing = titles.filter(title => !item.steps?.some(step => step.title.toLowerCase() === title.toLowerCase()));
      if (!missing.length) return { text: "Alle Schritte dieser Vorlage sind bereits im Ziel." };
      if (item.steps.length + missing.length > 10)
        return { text: "Die ganze Vorlage passt nicht in dieses Ziel. Ich habe nichts ergänzt. Wähle einzelne Schritte:\n• " + missing.join("\n• ") };
      if (!cmd.apply) return { text: "Vorschlag für „" + item.title + "“\n• " + missing.join("\n• ") +
        "\n\nNoch nichts geändert. Mit „Ziel " + item.id + " Vorlage " + name + " übernehmen“ ergänzt du diese Schritte." };
      return editCases(memory, { kind: "cases", action: "append", id: item.id, titles: missing }, now);
    }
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
      const items = book.entries.filter(item => cmd.filter === "ziele" ? !!item.steps : cmd.filter === "fällige" ? due(item, today) : cmd.filter === "meine" || !!item.closed === (cmd.filter === "erledigte"));
      if (cmd.filter === "ziele") return { text: items.length ? items.map(i => "Ziel " + i.id + " · " + i.title +
        (i.closed ? " ✓" : " · " + i.steps!.filter(s => s.done).length + "/" + i.steps!.length)).join("\n") +
        "\n\nFür alle Schritte schreib „Ziel " + items[0].id + "“." : goalHelp };
      if (!items.length) return { text: "Keine passenden Vorgänge. Mit „Meine Vorgänge“ siehst du die ganze Liste." };
      const scheduled = items.find(i => i.review);
      const rows = items.map(i => "#" + i.id + " " + i.title + (i.closed
        ? " · erledigt am " + date(i.closed) : " · offen seit " + date(i.opened) + (i.review ? (i.once ? " · einmalig am " : " · nachfragen ab ") + date(i.review) : "")));
      return { text: "Deine Vorgänge in diesem Chat\n" + rows.join("\n") +
        "\n\nZum Ändern z. B. „Vorgang " + items[0].id + (items[0].closed ? " wieder öffnen" : " erledigt") +
        "“ oder „Vorgang " + items[0].id + " löschen“." +
        (scheduled ? " Zum Pausieren „Vorgang " + scheduled.id + " nachfragen aus“." : "") };
    }
    case "create": {
      const title = cmd.title;
      if (!title || title.length > 120 || unsafe.test(title)) return { text: help };
      const existing = book.entries.find(i => !i.closed && i.title.toLowerCase() === title.toLowerCase());
      if (existing) return { text: "Vorgang " + existing.id + " ist schon offen." };
      if (book.entries.length >= 16) return { text: "Lösche zuerst einen alten Vorgang. „Meine Vorgänge“ zeigt alle Nummern." };
      const id = book.last + 1;
      if ("goal" in cmd) {
        const item = { id, title, opened: today, steps: [] };
        return { text: "Nur in diesem Chat gespeichert. " + goalSummary(item), next: next([...book.entries, item], id) };
      }
      return { text: "Vorgang " + id + " ist nur für diese WhatsApp-Verbindung gespeichert. Schreib „Vorgang " + id +
        " erledigt“, sobald es so weit ist. Für eine Rückfrage im Morgenbriefing schreib „Vorgang " + id + " in 7 Tagen nachfragen“.", next: next([...book.entries, { id, title, opened: today }], id) };
    }
    case "review": {
      if (mode === 1 && cmd.days) return { text: "Rückfragen sind pausiert. Mit „Autonomie“ siehst du deine Einstellungen." };
      const item = book.entries.find(i => i.id === cmd.id);
      if (!item || (cmd.goal && !item.steps) || item.closed) return { text: "Diesen offenen Vorgang finde ich nicht. Schreib „Offene Vorgänge“." };
      if (cmd.days > 365) return { text: "Wähle bitte höchstens 365 Tage." };
      const review = cmd.days ? new Date(Date.parse(today) + cmd.days * 86400000).toISOString().slice(0, 10) : undefined;
      const text = review ? "Ab " + date(review) + " frage ich wöchentlich im Morgenbriefing nach. " +
        "Dafür muss „Morgenbriefing an“ aktiv sein. Zum Stoppen „Vorgang " + item.id + " nachfragen aus“."
        : "Für Vorgang " + item.id + " frage ich nicht mehr nach.";
      return { text, next: next(book.entries.map(i => i === item ? { ...i, review, once: undefined } : i)) };
    }
    case "edit": {
      const item = book.entries.find(i => i.id === cmd.id);
      if (!item || (cmd.goal && !item.steps)) return { text: "Diesen Vorgang finde ich nicht. Schreib „Meine Vorgänge“." };
      const label = (item.steps ? "Ziel " : "Vorgang ") + item.id;
      if (cmd.op === "löschen") return { text: label + " ist gelöscht.", next: next(book.entries.filter(i => i !== item)) };
      const close = cmd.op === "erledigt";
      if (close && item.steps?.some(step => !step.done)) return { text: "Es gibt noch offene Schritte. " + goalSummary(item) };
      if (!!item.closed === close) return { text: label + (close ? " ist schon erledigt." : " ist schon offen.") };
      return { text: label + (close ? " ist erledigt." : " ist wieder offen."),
        next: next(book.entries.map(i => i === item ? { ...i, review: undefined, once: undefined, closed: close ? today : undefined } : i)) };
    }
  }
}
