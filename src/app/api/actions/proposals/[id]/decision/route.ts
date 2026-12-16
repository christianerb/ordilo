import { handleProposal, type ProposalRoute } from "../../handler";

export function POST(request: Request, route: ProposalRoute) {
  return handleProposal(request, "decision", route);
}
