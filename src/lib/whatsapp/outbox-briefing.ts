import "server-only";
import { calendarReadEnabled, conversationalPilot } from "@/lib/agent/capabilities";
import { channelTaskReads } from "@/lib/channels/tasks";
import type { Config } from "./config";
import { loadTaskAssignees } from "./family";
import { authority, type Backend, type DropReason, type Job } from "./job";
import type { Outbound } from "./outbox-checks";

// A scheduled briefing is composed at sending time from current data.
export async function fillBriefing(client: Backend, config: Config, job: Job, output: Outbound): Promise<DropReason | undefined> {
  if (!output.briefing) return;
  const current = await authority(client, job);
  if (!job.binding || !current?.scopes.includes("tasks.read") || !output.reminder || !output.deferred ||
      !output.expires || !conversationalPilot(job.binding, output.to)) return "briefing";
  const { dailyBriefing } = await import("@/lib/agent/briefing");
  const { briefingCalendar } = await import("@/lib/agent/availability");
  const { memoryStore } = await import("./memory");
  const routines = await memoryStore(client, config, { ...job, binding: job.binding }, current).routines(output.briefing, output.to);
  const calendarRead = calendarReadEnabled(job.binding);
  const dayCal = calendarRead ? () => briefingCalendar(client, current.family, output.briefing!) : undefined;
  const channel = { provider: "whatsapp" as const, binding: job.binding, digest: job.subject };
  const reads=channelTaskReads(client,channel);
  if (output.watch) {
    const { watchHint }=await import("@/lib/agent/watch");
    const hint=await watchHint(output.briefing,reads,routines.items,new Date(output.expires),dayCal);
    console.info("whatsapp.watch",{outcome:hint?"conflict":"quiet"});
    if (!hint) return "quiet";
    output.text=hint;
  } else {
    const briefing=await dailyBriefing(
      output.briefing,reads,routines.items,dayCal,false,new Date(),routines.preferences,
      { birthdays: routines.birthdays, plans: routines.plans, resolveTaskAssignees: taskIds => loadTaskAssignees(client, current.family, taskIds) },
    );
    output.text=briefing.text;
    try {
      const {weekBriefing}=await import("./family-planner");
      const extra=await weekBriefing(client,{...job,binding:job.binding},current,output.to,output.briefing,calendarRead);
      if(extra && output.text.length+extra.text.length<4000){
        output.text+="\n\n"+extra.text;
        output.weekVersion=extra.weekVersion;
      }
    } catch { /* Optional family meals must not block an existing briefing. */ }
  }
  output.conversational = true;
  output.calendarRead = calendarRead;
  output.familyRevision = routines.familyRevision;
  output.memoryRevision = routines.revision;
  output.familyMemoryRevision = routines.familyMemoryRevision;
  output.contextRevision = routines.contextRevision;
}
