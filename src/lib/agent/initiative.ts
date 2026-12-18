import {berlinDay} from "@/lib/berlin-date";
import {singleClockTime} from "./task-clock";
import type {FamilyEvent} from "./family-events";
import {replyStyle} from "./voice";
import type {Preferences} from "./memory";

const clock=new Intl.DateTimeFormat("de-DE",{timeZone:"Europe/Berlin",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export type Slot={day:string;at:string};

export function futureSlot(slot:Slot,now:Date) {
  const today=berlinDay(now);
  return slot.day>today || (slot.day===today && slot.at>clock.format(now));
}

// A proposal is not an event. Only compare its own slot, never unrelated overlaps.
export function planningHint(slot:Slot,titles:string[],routines:string[],calendar:FamilyEvent[],
  prefs:Preferences,now:Date) {
  if (!futureSlot(slot,now)) return;
  const timed=(value:string)=>singleClockTime(value)===slot.at;
  const source=calendar.some(e=>e.day===slot.day && e.kind==="calendar" && e.start<=slot.at && slot.at<e.end)
    ? "ein Termin im Kalender" : routines.some(timed) ? "eine Routine" : titles.some(timed) ? "eine offene Aufgabe" : undefined;
  if (!source) return;
  const style=replyStyle(prefs);
  if (style.direct || style.compact) return "Um "+slot.at+" Uhr steht schon "+source+" an.";
  return "Mir fällt gerade auf, dass bei euch um "+slot.at+" Uhr schon "+source+" ansteht.";
}
