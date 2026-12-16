import { handleProposal } from "./handler";

export function POST(request: Request) {
  return handleProposal(request, "create");
}
