import { norm, shortDate, shift, WeekError, type Planner, type PlanEvent, type Member } from "./model";

export function classes(p: Planner, day: string, members: Member[]) {
  const lessons = new Map<string, Planner["lessons"][number]>();
  const weekday = new Date(day).getUTCDay();
  for (const entry of p.lessons) {
    if (entry.from > day || new Date(entry.from).getUTCDay() !== weekday) continue;
    if ((lessons.get(entry.member)?.from ?? "") < entry.from) lessons.set(entry.member, entry);
  }
  const schedule: PlanEvent[] = [];
  const away: string[] = [];
  for (const m of members) {
    const holiday = p.holidays.find((h) => h.from <= day && h.until >= day && h.member === m.id);
    if (holiday) {
      away.push(m.name + " · schulfrei bis " + shortDate(holiday.until));
      continue;
    }
    const lesson = lessons.get(m.id);
    if (!lesson) continue;
    schedule.push({
      id: "school-" + m.id,
      day,
      start: lesson.start,
      end: lesson.end,
      title: "Schule · " + lesson.subjects.join(", "),
      owner: null,
      location: null,
      attendees: [m.id],
      document: null,
      schoolPack: lesson.pack,
    });
  }
  return { schedule, away };
}

export function changeSchool(
  p: Planner,
  members: Member[],
  today: string,
  action:
    | { type: "school"; value: Planner["lessons"][number] }
    | { type: "holiday"; value: Planner["holidays"][number]; remove: boolean }
    | { type: "forgetSchool"; member: string; day: string },
) {
  const member = action.type === "forgetSchool" ? action.member : action.value.member;
  const child = members.find((m) => m.id === member);
  if (!child) throw new WeekError("Dieses Familienprofil ist nicht mehr verfügbar.");
  if (action.type === "forgetSchool") {
    const weekday = new Date(action.day).getUTCDay();
    const same = (day: string) => new Date(day).getUTCDay() === weekday;
    p.lessons = p.lessons.filter((e) => e.member !== member || !same(e.from));
    p.rides = p.rides.filter((r) => r.event !== "school-" + member || !same(r.day));
    return "Dieser Wochentag ist für " + child.name + " aus dem Stundenplan entfernt.";
  }
  if (action.type === "school") {
    const v = action.value;
    if (v.end <= v.start || v.from < today)
      throw new WeekError("Bitte prüfe den ersten Schultag und die Unterrichtszeit.");
    p.lessons = p.lessons.filter((e) => e.member !== member || e.from !== v.from);
    p.lessons.push(v);
    return "Ab " + shortDate(v.from) + " wöchentlich für " + child.name + ".";
  }
  const v = action.value;
  if (v.until < v.from || v.until > shift(v.from, 180))
    throw new WeekError("Bitte prüfe Beginn und Ende der Schulferien.");
  const other = p.holidays.filter((h) => h.member !== member || h.from !== v.from || h.until !== v.until);
  if (action.remove && other.length === p.holidays.length)
    throw new WeekError("Diese Ferientage finde ich nicht. Bitte nenne denselben Zeitraum.");
  p.holidays = action.remove ? other : [...other, v];
  return (
    child.name +
    " · " +
    shortDate(v.from) +
    " bis " +
    shortDate(v.until) +
    (action.remove ? " wieder Unterricht." : " schulfrei. Fahrten zur Schule pausieren.")
  );
}
export function schoolMember(people: Member[], name: string) {
  const matches = people.filter((m) => norm(m.name) === norm(name));
  if (matches.length !== 1)
    throw new WeekError("Dafür brauche ich einen eindeutigen Namen aus den freigegebenen Familienprofilen.");
  return matches[0].id;
}
