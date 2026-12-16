import { proposalErrorSchema, proposalResultSchema } from "@ordilo/action-contract";
import type { ActionContext } from "./context";
import type { ProposalArgs } from "./proposals";

export async function executeProposal(client: ActionContext["client"], args: ProposalArgs) {
  const { data, error } = await client.rpc("task_proposal", args);
  if (error || !data) return { error: "ACTION_FAILED" } as const;
  if ("error" in data) {
    const code = proposalErrorSchema.safeParse(data.error);
    return { error: code.success ? code.data : "ACTION_FAILED" } as const;
  }
  const result = proposalResultSchema.safeParse(data);
  if (!result.success) return { error: "ACTION_FAILED" } as const;
  return { data: result.data } as const;
}
