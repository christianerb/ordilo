import { berlinDay } from "@/lib/berlin-date";
import { conflictingTimes, familyEvents } from "./family-events";
import { taskTools, type TaskReads } from "./tasks";

const clock = new Intl.DateTimeFormat("de-DE", {
  timeZone:"Europe/Berlin",hourCycle:"h23",hour:"2-digit",minute:"2-digit",
});

export function watchWindow(at:Date) {
  const local=clock.format(at);
  return local >= "08:00" && local <= "20:00";
}

export function upcomingClash(day:string,titles:string[],routines:string[],due:Date) {
  if (day!==berlinDay(due) || !watchWindow(due)) return;
  const seen=new Set<string>();
  const distinct=(title:string)=>{
    const key=title.normalize("NFC").trim().toLowerCase().replace(/\s+/gu," ");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const events=familyEvents(day,titles.filter(distinct),routines.filter(distinct),[]);
  return conflictingTimes(events).find(time=>time>clock.format(due));
}

export async function watchHint(day:string,reads:TaskReads,routines:string[],due:Date) {
  const titles=await taskTools(reads,true).dayTitles(day);
  if (!titles) throw Error("Day unavailable");
  const time=upcomingClash(day,titles,routines,due);
  if (time) return "Heute um "+time+" Uhr steht bei euch mehr als eine Sache an. Falls das knapp wird, schreib mir „Plan meinen Tag“. Dann schauen wir zusammen drauf.";
}
