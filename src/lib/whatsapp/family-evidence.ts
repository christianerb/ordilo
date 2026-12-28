import "server-only";
import {routineEvidence} from "@/lib/agent/recall";
import type {Memory} from "@/lib/agent/memory";
import type {FamilyGraph} from "@/lib/agent/family-graph";
import type { KnowledgeGap } from "@/lib/agent/family-context";
import { mentionsName } from "@/lib/agent/family-names";
import { key } from "@/lib/agent/family-graph";
import { weekdays } from "@/lib/agent/briefing";
import { berlinDay } from "@/lib/berlin-date";
import { busyDays } from "@/lib/agent/availability";
import { calendarReadEnabled } from "@/lib/agent/capabilities";
import { archiveEnabled, memberSearch } from "./selected-archive";

type Search = Parameters<typeof memberSearch>;

export function nextOccurrence(day: string, today: string) {
  const target = weekdays.findIndex(name => name + "s" === day);
  if (target < 0) return;
  const date = new Date(today + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + (target - date.getUTCDay() + 7) % 7);
  return date.toISOString().slice(0,10);
}

// Evidence stays local. Calendar permission covers occupancy only, never titles or attendance.
export async function additionalEvidence(client: Search[0], config: Search[1], job: Search[2], owner: Search[3],
  to: string, current: string, gap: KnowledgeGap, local?:{graph:FamilyGraph;memory:Memory}) {
  if (local && owner.scopes.includes("tasks.read")) {
    const routine=routineEvidence(gap,local.graph,local.memory,new Date());
    if (routine) return {routine};
  }
  if (!owner.scopes.includes("tasks.read") || !calendarReadEnabled(job.binding)) return;
  const term = gap.field === "school" ? (gap.institution ?? "schule") : gap.activity;
  const tokens: string[] = key(current).match(/[\p{L}\p{M}]+/gu) ?? [];
  if (term && tokens.includes(key(term)) && archiveEnabled(job.binding)) {
    const hit = await memberSearch(client,config,job,owner,to,current,
      { anchor:gap.person, steps:[], terms:[term] });
    if (hit.archiveDoc && mentionsName(hit.text,gap.person)) return { document:hit };
  }
  if (gap.day) {
    const day = nextOccurrence(gap.day,berlinDay(new Date()));
    if (!day) return;
    const dates = await busyDays(client,owner.family,day,day);
    if (dates.length) return { occupancy:"Am " + day.split("-").reverse().join(".") +
      " steht etwas im Familienkalender. Für wen der Termin ist, sehe ich hier nicht." };
  }
}
