import "server-only";
import { calendarDates, parseGermanCalendarDate, unsupportedCalendarDate } from "@/lib/agent/calendar-request";
import type { FamilyGraph } from "@/lib/agent/family-graph";
import { mentionsName, resolveFamilyAssignee } from "@/lib/agent/family-names";
import type { SharedFamilyMemory } from "@/lib/agent/memory";
import { noteDisplay, noteSource } from "@/lib/family-memory/note-sources";

// A note is context, never a ride or a commitment. Resolve relative dates
// at publication. Legacy notes without a clock cannot prove a particular day.
export function sameDayNotes(memory: SharedFamilyMemory, graph: FamilyGraph, person: string, day: string) {
  const passenger = resolveFamilyAssignee(person, graph.members);
  if (passenger.status !== "matched") return [];
  const display = noteDisplay(memory, graph);
  const sourceFor = noteSource(memory);
  return memory.notes.filter(note => {
    const source = sourceFor(note);
    if (!source || !mentionsName(note, person) || unsupportedCalendarDate(note)) return false;
    const dates = calendarDates(note);
    return dates.length === 1 && parseGermanCalendarDate(dates[0][0], source.at) === day;
  }).slice(-3).map(note => "• " + display(note));
}
