import { handleProposal, type ProposalRoute } from "../handler";

export function GET(request: Request, route: ProposalRoute) {
  return handleProposal(request, "get", route);
}
