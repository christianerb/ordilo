export async function submitTask(values: object, id?: string, familyId?: string, requestKey = crypto.randomUUID() as string) {
  const body = JSON.stringify({ requestKey, familyId, id, values });
  const send = () => fetch("/api/actions/tasks", {
    method: "POST", headers: { "Content-Type": "application/json" }, body,
  });
  const response = await send().catch(send);
  return { error: !response.ok };
}
