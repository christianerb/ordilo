import { type Planner, type Member, shortDate } from "./model";

export function who(members: Member[], viewer: string, actor: string) {
  if (actor === viewer) return "Du";
  if (actor === "guest") return "Gast";
  const linked = members.find((m) => m.account === actor);
  return linked?.name ?? "Familienmitglied";
}
export function activity(p: Planner, members: Member[], viewer: string) {
  return p.changes.map((c) => ({
    day: c.day,
    by: who(members, viewer, c.actor),
    description: c.description,
  }));
}
export function recent(p: Planner, members: Member[], viewer: string) {
  const rows = activity(p, members, viewer).slice(-8).reverse();
  return rows.length
    ? rows.map((r) => shortDate(r.day) + " " + r.by + " · " + r.description).join("\n")
    : "Noch keine gemeinsamen Änderungen.";
}
export function claim(p: Planner, today: string, key: string) {
  return p.claims.find((c) => c.key === key && c.through >= today);
}
