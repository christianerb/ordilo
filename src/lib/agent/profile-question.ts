import "server-only";
import { PlanningError } from "./run";

// Reparse only the person. No public tools or writes on a private profile fallback.
export async function profilePerson(actor: string, text: string, topic: "birthday" | "school") {
  const { runLoop } = await import("./loop");
  const { masked } = await import("./conversation");
  return runLoop(actor, {
    allowFamily: true, reads: {}, message: JSON.stringify({ current: masked(text) }),
    instructions: topic === "birthday"
      ? "Extract the exact personal name for a birthday lookup via familyRead. Exclude filler words. If ambiguous, finish."
      : "Use familyPath only for an explicit relationship chain or a relative of a named anchor. Resolve only the school field. Otherwise finish.",
  }).catch(() => { throw new PlanningError("Private profile unavailable"); });
}
