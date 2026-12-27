import "server-only";
import type { z } from "zod";
import type { Intent, references } from "./contracts";

export type Context = z.infer<typeof references>;

// Only positional hints cross the model boundary, never task IDs or titles.
export function hint(refs?: Context) {
  if (!refs) return;
  return { count: refs.countedTasks ?? refs.visible.length, more: refs.more, from: refs.filter.from, through: refs.filter.through,
    ownership: refs.filter.ownership, dueFilter: refs.filter.dueFilter, question: refs.question, pending: refs.pending?.action };
}

const ordinal = ["erst", "zweit", "dritt", "viert", "fünft", "sechst", "siebt", "acht"];
export function position(text: string) {
  const match = /\b(?:die|der|das|den|nummer|nr\.?)\s+(?:(erst|zweit|dritt|viert|fünft|sechst|siebt|acht)e[nrs]?|(\d+)\.?)(?:\s|[.!?,]|$)/iu.exec(text.replace(/\b(?:auf|für|ab|bis) den \d+\./giu, ""));
  return match && (match[2] ? Number(match[2]) : ordinal.indexOf(match[1].toLowerCase()) + 1);
}

function matchesSelection(task: Context["visible"][number], intent: Intent) {
  const title = intent.match?.normalize("NFC").trim().toLocaleLowerCase("de");
  return (!title || task.title.normalize("NFC").toLocaleLowerCase("de").includes(title)) &&
    (!intent.from || !!task.due_date && task.due_date >= intent.from) &&
    (!intent.through || !!task.due_date && task.due_date <= intent.through);
}

export function followUp(intent: Intent, refs: Context | undefined, text: string, quoted: boolean) {
  if (intent.subset) {
    if (!refs || (!refs.visible.length && refs.countedTasks == null) || intent.action !== "list" || intent.position != null || refs.pending || refs.question === "select") return null;
    const prev = refs.filter;
    if (prev.match && intent.match && prev.match !== intent.match) return null;
    if (prev.ownership && prev.ownership !== "all" && intent.ownership && intent.ownership !== prev.ownership) return null;
    const from = [prev.from, intent.from].filter((v): v is string => !!v).sort().at(-1) ?? null;
    const through = [prev.through, intent.through].filter((v): v is string => !!v).sort()[0] ?? null;
    if (prev.dueFilter && prev.dueFilter !== "all" && intent.dueFilter && intent.dueFilter !== prev.dueFilter) return null;
    const dueFilter = intent.dueFilter ?? prev.dueFilter;
    if ((from && through && from > through) || (dueFilter === "undated" && (from || through))) return null;
    return { intent: { ...intent, from, through, dueFilter, match: intent.match ?? prev.match,
      ownership: intent.ownership ?? prev.ownership } };
  }
  const explicit = position(text);
  const index = explicit ?? intent.position;
  if (explicit === 0 || (explicit && intent.position && explicit !== intent.position)) return null;
  if (quoted && !refs) return null;
  const selection = refs?.question === "select" && intent.action === "clarify" &&
    intent.purpose === "task" && (intent.match?.trim() || intent.from || intent.through);
  if (index == null && selection && refs?.pending) {
    const matches = refs.visible.filter(task => matchesSelection(task, intent));
    if (refs.more || matches.length !== 1) return null;
    return { intent: refs.pending, target: matches[0] };
  }
  if (index != null || (quoted && !intent.match && ["complete", "update"].includes(intent.action))) {
    if (!refs) return null;
    const slot = index || (refs.visible.length === 1 && !refs.more ? 1 : 0);
    const target = refs.visible[slot - 1];
    if (!target || intent.action === "create" || !matchesSelection(target, intent)) return null;
    const next = refs.pending && intent.action === "clarify" && intent.purpose === "task" ? refs.pending : intent;
    return { intent: next, target };
  }
  if (quoted && refs && intent.match && ["complete", "update"].includes(intent.action)) {
    const matches = refs.visible.filter(task => matchesSelection(task, intent));
    if (matches.length !== 1 || refs.more) return null;
    return { intent, target: matches[0] };
  }
  if (intent.inherit) {
    if (!refs || intent.action !== "list") return null;
    const newRange = intent.from || intent.through;
    if (intent.dueFilter === "dated" && refs.filter.dueFilter === "undated") return null;
    if (intent.dueFilter === "undated" && (refs.filter.from || refs.filter.through || refs.filter.dueFilter === "dated")) return null;
    return { intent: { ...intent, match: intent.match ?? refs.filter.match, ownership: intent.ownership ?? refs.filter.ownership,
      dueFilter: intent.dueFilter ?? (newRange ? null : refs.filter.dueFilter),
      from: newRange ? intent.from : refs.filter.from,
      through: newRange ? intent.through : refs.filter.through } };
  }
  return { intent };
}
