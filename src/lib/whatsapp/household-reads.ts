import "server-only";
import { z } from "zod";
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
