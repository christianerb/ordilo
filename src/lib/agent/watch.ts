import { berlinDay, nextBerlinMidnight } from "@/lib/berlin-date";
import { conflictingTimes, familyEvents, type FamilyEvent } from "./family-events";
import { taskTools, type TaskReads } from "./tasks";

const clock = new Intl.DateTimeFormat("de-DE", {
  timeZone:"Europe/Berlin",hourCycle:"h23",hour:"2-digit",minute:"2-digit",
});

export function watchDispatch(at:Date) {
  const local=clock.format(at);
  return local >= "08:00" && local < "20:00";
}

export function watchWindow(at:Date) {
  const local=clock.format(at);
  const end=local==="20:00" && at.getUTCSeconds()===0 && at.getUTCMilliseconds()===0;
  return local>="08:01" && (local<"20:00" || end) && watchDispatch(new Date(at.getTime()-30000));
}

// Daytime in Berlin always has the same offset as the following midnight.
export function watchTime(received:string,day:string|undefined,hour:string,minute?:string) {
  const start=Date.parse(received);
  const target=day?.toLowerCase()==="morgen"?nextBerlinMidnight(start):start;
  const at=new Date(nextBerlinMidnight(target)-((24-Number(hour))*60-Number(minute??0))*60000);
  if (watchWindow(at)) return at.toISOString();
}

export function upcomingClash(day:string,titles:string[],routines:string[],due:Date,calendar:FamilyEvent[]=[]) {
  if (day!==berlinDay(due) || !watchWindow(due)) return;
  const seen=new Set<string>();
  const distinct=(title:string)=>{
    const key=title.normalize("NFC").trim().toLowerCase().replace(/\s+/gu," ");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const events=familyEvents(day,titles.filter(distinct),routines.filter(distinct),calendar);
  return conflictingTimes(events).find(time=>time>clock.format(due));
}

export async function watchHint(
  day:string,
  reads:TaskReads,
  routines:string[],
  due:Date,
  calendar?: () => Promise<FamilyEvent[] | { dates: string[]; events: FamilyEvent[] }>,
  includeDueTasks = false,
) {
  const [titles, calResult] = await Promise.all([
    taskTools(reads,true).dayTitles(day),
    calendar?.().catch(() => [] as FamilyEvent[]),
  ]);
  if (!titles) throw Error("Day unavailable");
  const slots = !calResult ? [] : Array.isArray(calResult) ? calResult : calResult.events;
  const time=upcomingClash(day,titles,routines,due,slots);
  if (time) return "Heute um "+time+" Uhr steht bei euch mehr als eine Sache an. Falls das knapp wird, schreib mir „Plan meinen Tag für heute“. Dann schauen wir zusammen drauf.";
  if (includeDueTasks && titles.length && day === berlinDay(due) && watchWindow(due)) {
    return "Für heute ist noch etwas offen. Schreib mir „Was steht heute an?“, wenn du die Liste sehen willst.";
  }
}
