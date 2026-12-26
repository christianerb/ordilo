import "server-only";
import { claim } from "./household";
import { createHash, createHmac } from "node:crypto";
import { berlinDay } from "@/lib/berlin-date";
import { type Db, type Access, Denied, Conflict, encode, decode } from "./store";
import { shopping } from "./shopping";
import { apply } from "./actions";
import { plain } from "./groceries";
import { quantity } from "./food";
import { WeekError } from "./model";

export function fingerprint(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export async function managePass(
  db: Db,
  a: Access,
  action: "issue" | "status" | "revoke",
  hash?: string,
  day?: string,
) {
  const { data, error } = await db.rpc("manage_week_pass", {
    p_actor: a.actor,
    p_family: a.family,
    p_job: a.channel?.job,
    p_claim: a.channel?.claim,
    p_action: action,
    p_hash: hash,
    p_day: day,
  });
  if (error) throw new Error("Cannot manage pass");
  if (!data) throw new Denied();
  return data;
}

type Mutation = { id: string; item: string };
export async function guestCart(db: Db, token: string, mutation?: Mutation) {
  const hash = fingerprint(token);
  const { data, error } = await db.rpc("week_pass_state", { p_hash: hash, p_operation: mutation?.id });
  if (error) throw new Error("Cart unavailable");
  if (!data) throw new Denied();
  const snapshot = decode(data.family, data);
  const today = berlinDay();
  const key = (value: unknown) => createHmac("sha256", token).update(JSON.stringify(value)).digest("hex");
  const rows = () =>
    shopping(snapshot.plan, today, data.through)
      .list.filter((i) => !claim(snapshot.plan, today, i.key))
      .map((i) => ({
        ticket: key([snapshot.revision, snapshot.legacy, today, i.key, i.amount, i.manual]),
        item: i,
      }));
  if (mutation && !snapshot.duplicate) {
    const match = rows().find((row) => row.ticket === mutation.item);
    if (!match) throw new Conflict();
    apply(
      snapshot.plan,
      { type: "buy", items: [plain(match.item)] },
      { actor: "guest", today, start: data.through, events: [], members: [], id: "guest-" + mutation.id },
    );
    const saved = await db.rpc("week_pass_state", {
      p_hash: hash,
      p_operation: mutation.id,
      p_sealed: encode(data.family, snapshot.plan),
      p_expected: snapshot.revision ?? undefined,
      p_legacy: snapshot.legacy ?? undefined,
    });
    if (saved.error) throw new Error("Cart save failed");
    if (!saved.data) throw new Denied();
    if (saved.data.conflict) throw new Conflict();
    if (saved.data.duplicate) return project(decode(data.family, saved.data));
    if (!saved.data.revision) throw new WeekError("Bitte lade die Liste neu.");
    snapshot.revision = saved.data.revision;
    snapshot.legacy = null;
  }
  function project(next: typeof snapshot) {
    Object.assign(snapshot, next);
    return {
      through: data!.through,
      expires: data!.expires,
      items: rows().map(({ ticket, item }) => ({ ticket, label: quantity(item), group: item.group })),
    };
  }
  return project(snapshot);
}
