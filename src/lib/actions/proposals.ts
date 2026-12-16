import type { TaskWrite } from "@ordilo/action-contract";
import type { Database } from "@/types/database";
import { taskValues } from "./tasks/write";

export type ProposalArgs = Database["public"]["Functions"]["task_proposal"]["Args"];

// The database supplies invariant creation defaults. The submitted preview
// contains only editable values, or the exact status transition.
export function proposalInput(command: TaskWrite) {
  return {
    kind: command.action,
    ...("id" in command ? { target: command.id } : {}),
    patch: "values" in command ? command.values : taskValues(command),
  };
}
