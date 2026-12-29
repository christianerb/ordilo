import {berlinDay} from "@/lib/berlin-date";
import {singleClockTime} from "./task-clock";
import {displayTitle} from "./tasks";
import type {FamilyEvent} from "./family-events";
import {replyStyle} from "./voice";
import type {Preferences} from "./memory";

const clock=new Intl.DateTimeFormat("de-DE",{timeZone:"Europe/Berlin",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export type Slot={day:string;at:string;language?:string};

export function futureSlot(slot:Slot,now:Date) {
  const today=berlinDay(now);
  return slot.day>today || (slot.day===today && slot.at>clock.format(now));
}

// Be conservative when the time unit applies to multiple numbers.
export function pointTime(title:string) {
  const clean=title.normalize("NFKC");
  if (/\b\d{1,2}(?::\d{2})?\s*(?:uhr\s*)?(?:[–—−\-/,]|\p{L}{1,10})\s*\d{1,2}(?::\d{2})?\b/iu.test(clean)) return;
  return singleClockTime(clean);
}

// A proposal is not an event. Only compare its own slot, never unrelated overlaps.
export function planningHint(slot:Slot,titles:string[],routines:string[],calendar:FamilyEvent[],
  prefs:Preferences,now:Date,localize?:(source:"calendarConflict"|"routineConflict"|"taskConflict")=>string) {
  if (!futureSlot(slot,now)) return;
  const timed=(value:string)=>pointTime(value)===slot.at;
  const calHit=calendar.find(e=>e.day===slot.day && e.kind==="calendar" && e.start<=slot.at && slot.at<e.end);
  const routineHit=!calHit ? routines.find(timed) : undefined;
  const taskHit=!calHit && !routineHit ? titles.find(timed) : undefined;
  if (localize) {
    if (calHit) return localize("calendarConflict");
    if (routineHit) return localize("routineConflict");
    if (taskHit) return localize("taskConflict");
    return;
  }
  const source=calHit
    ? (calHit.kind==="calendar" && calHit.title
      ? `„${displayTitle(calHit.title)}“ (${calHit.start}–${calHit.end} Uhr) im Kalender`
      : "ein Termin im Kalender")
    : routineHit ? `die Routine „${displayTitle(routineHit)}“`
    : taskHit ? `die Aufgabe „${displayTitle(taskHit)}“`
    : undefined;
  if (!source) return;
  const style=replyStyle(prefs);
  if (style.direct || style.compact) return "Um "+slot.at+" Uhr steht schon "+source+" an.";
  return "Mir fällt gerade auf, dass bei euch um "+slot.at+" Uhr schon "+source+" ansteht.";
}
