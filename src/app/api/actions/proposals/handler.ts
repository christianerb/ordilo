import {
  proposalCreateSchema, proposalDecisionSchema, proposalIdSchema, proposalReviseSchema,
  type ProposalError,
} from "@ordilo/action-contract";
import { requireUser } from "@/lib/auth/require-user";
import { createClient, getBearerToken } from "@/lib/supabase/server";
import { executeProposal } from "@/lib/actions/execute";
import { proposalInput, type ProposalArgs } from "@/lib/actions/proposals";

export type ProposalRoute = { params: Promise<{ id: string }> };
const statuses = { INVALID_INPUT: 400, NOT_FOUND: 404, CONFLICT: 409, ACTION_FAILED: 500 };

function failure(error: ProposalError) {
  return Response.json({ error }, { status: statuses[error] });
}

export async function handleProposal(
  request: Request,
  operation: "create" | "get" | "revise" | "decision",
  route?: ProposalRoute,
) {
  if (operation !== "get" && !await getBearerToken() &&
      request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const auth = await requireUser();
  if (auth.status) return Response.json(auth.json, { status: auth.status });

  const body: unknown = operation === "get" ? null : await request.json().catch(() => null);
  let args: ProposalArgs;
  if (operation === "create") {
    const parsed = proposalCreateSchema.safeParse(body);
    if (!parsed.success) return failure("INVALID_INPUT");
    args = { operation, family: parsed.data.familyId, ...proposalInput(parsed.data.command) };
  } else {
    const id = proposalIdSchema.safeParse((await route?.params)?.id);
    if (!id.success) return failure("INVALID_INPUT");
    const proposal = id.data;
    if (operation === "revise") {
      const parsed = proposalReviseSchema.safeParse(body);
      if (!parsed.success) return failure("INVALID_INPUT");
      args = { operation, proposal, ...proposalInput(parsed.data.command) };
    } else if (operation === "decision") {
      const parsed = proposalDecisionSchema.safeParse(body);
      if (!parsed.success) return failure("INVALID_INPUT");
      args = { operation: parsed.data.decision, proposal };
    } else {
      args = { operation, proposal };
    }
  }

  const result = await executeProposal(await createClient(), args);
  if (result.error) return failure(result.error);
  return Response.json(result.data, { headers: { "Cache-Control": "private, no-store" } });
}
