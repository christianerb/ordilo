import { taskFormSchema } from "@ordilo/action-contract";
import { prepareTaskWrite } from "@/lib/actions/policy";
import { proposalInput } from "@/lib/actions/proposals";
import { requireUser } from "@/lib/auth/require-user";
import { createClient, getBearerToken } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!await getBearerToken() && request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const auth = await requireUser();
  if (auth.status) return Response.json(auth.json, { status: auth.status });
  const parsed = taskFormSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  const { requestKey, familyId, id, values: { tags, completed_at, ...values } } = parsed.data;
  const input = !id ? { action: "tasks.create", values }
    : values.status === "dismissed" && Object.keys(values).length === 1
      ? { action: "tasks.dismiss", id }
      : { action: "tasks.update", id, values };
  const { command } = prepareTaskWrite({ channel: "form" }, input);
  if (!command) return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  const { kind, patch } = proposalInput(command);
  const { data, error } = await (await createClient()).rpc("submit_task_form", {
    request_key: requestKey, family: familyId ?? null, target: id ?? null, kind, patch,
    labels: tags ?? null, completed: completed_at ?? null,
  });
  if (error || !data) return Response.json({ error: "ACTION_FAILED" }, { status: 500 });
  return Response.json(data, { status: data.task ? 200 : data.error === "NOT_FOUND" ? 404 :
    data.error === "CONFLICT" ? 409 : 400 });
}
