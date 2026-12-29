import type { TaskAccess } from "@/lib/agent/contracts";
import { correctPlan as legacyPlan, type probes } from "./agent-routing";

type Expected = (typeof probes)[number]["expected"];
type Result = (Parameters<typeof legacyPlan>[1] & { taskAccess?: TaskAccess }) | undefined;

// agent-routing.ts is hashed as a whole into the recorded baseline and has to
// stay byte-identical until a new measurement. Later scoring rules live here.
export function correctPlan(expected: Expected, result: Result) {
  // Every task probe asks for a write. A read-only handoff misses the request.
  if (result?.taskAccess) return expected === "tasks" && result.taskAccess.propose;
  return legacyPlan(expected, result);
}
