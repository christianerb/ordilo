import "server-only";
import { z } from "zod";
import { occupied } from "@/lib/agent/availability";
import { berlinDay, nextBerlinMidnight, startOfBerlinDay } from "@/lib/berlin-date";
import type { createClient } from "@/lib/supabase/admin";
import { readWeek } from "@/lib/week/store";
import { weekDays } from "@/lib/week/model";
import { shopping } from "@/lib/week/shopping";

type Client = ReturnType<typeof createClient>;

export async function shoppingOverview(client: Client, job: {id:number;lease:string;received_at:string}, family:string, actor:string) {
  const {plan,revision,legacy} = await readWeek(client,{family,actor,channel:{job:job.id,claim:job.lease}});
  const today = berlinDay(new Date(job.received_at));
  const open = shopping(plan,today,weekDays(today)[6]).list.length;
  return {open,weekVersion:{revision,legacy,profiles:false}};
}

export async function completedCount(client:Client, family:string, day:string) {
  const noon = Date.parse(z.iso.date().parse(day) + "T12:00:00Z");
  const { count,error } = await client.from("tasks").select("id",{count:"exact",head:true})
    .eq("family_id",family).eq("confirmed",true).eq("status","done")
    .gte("completed_at",new Date(startOfBerlinDay(noon)).toISOString())
    .lt("completed_at",new Date(nextBerlinMidnight(noon)).toISOString());
  if (error || count == null) throw Error("Completion count unavailable");
  return count;
}

// Do not expose calendar titles to the model. Only filter by a literal
// substring supplied now or the exact filter previously checked for this user.
export async function matchingDays(client:Client,family:string,current:string,term:string,from:string,through:string,previousTerm?:string) {
  const normalize = (text:string) => text.normalize("NFC").toLocaleLowerCase("de");
  const needle = normalize(term.trim());
  if (needle.length < 4 || (!normalize(current).includes(needle) && normalize(previousTerm ?? "") !== needle)) throw Error("Missing calendar topic");
  const start = z.iso.date().parse(from);
  const end = z.iso.date().parse(through);
  const {data,error} = await client.from("calendar_events")
    .select("title,starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions")
    .eq("family_id",family).lte("starts_on",end).or("recurrence.neq.none,ends_on.gte."+start).limit(501);
  if (error || !data || data.length > 500) throw Error("Calendar unavailable");
  return occupied(data.filter(row => row.title && normalize(row.title).includes(needle)),start,end);
}
