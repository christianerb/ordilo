import { z } from "zod";

// Preserve a single document identifier, never a user-controlled return URL.
// /dokumente applies the signed-in user's ordinary document access checks.
export function documentLink(input: unknown) {
  const id = z.uuid().safeParse(input);
  if (!id.success) return;
  const query = "?doc=" + id.data;
  return { query, path: "/dokumente" + query };
}
