import { norm, WeekError, type Planner, weekDays, shortDate } from "./model";
import { type Context } from "./actions";
import { split, localDate, foods, type Intent } from "./groceries";
import { names, when } from "./talk";
import { schoolMember } from "./school";
import { logistics } from "./plan";
const pattern = new RegExp("^stundenplan (.+?) (" + names.join("|") + ")s? (.+)$", "iu");
const show = (n: string) => "*" + n + "*";
export function schoolChat(
  p: Planner,
  c: Context,
  text: string,
  day: string,
  calendar: boolean,
): Intent | undefined {
  if (
    !/^(?:pausenbrot|stundenplan|schulfrei|schulferien für|ferien für|wann (?:haben wir|sind wir) (?:alle )?frei|vorbereitung |einladung )/iu.test(
      text,
    )
  )
    return;
  if (!calendar) throw new WeekError("Für eure Woche brauche ich Zugriff auf den Familienkalender.");
  const t = norm(text);
  if (/^pausenbrot(?: (?:für )?(?:diese|nächste) woche)?(?: planen)?$/u.test(t))
    return { view: "meals", cmd: { type: "schoolLunch" } };
  const schedule = pattern.exec(text);
  if (schedule) {
    const member = schoolMember(c.members, schedule[1]);
    if (norm(schedule[3]) === "löschen")
      return { view: "calendar", cmd: { type: "forgetSchool", member, day } };
    const m =
      /^(?:von )?(\d\d?:\d\d)(?:\s*[-–]\s*| bis )(\d\d?:\d\d)(?: Uhr)?[:, ]+(.+?)(?:, mit (.+))?$/iu.exec(
        schedule[3],
      );
    if (!m)
      throw new WeekError(
        "Zum Beispiel „Stundenplan Mia Montag 8:00–13:15, Mathe und Sport, mit Turnbeutel und Wasser“.",
      );
    return {
      view: "calendar",
      cmd: {
        type: "school",
        value: {
          member,
          from: day,
          start: m[1].padStart(5, "0"),
          end: m[2].padStart(5, "0"),
          subjects: split(m[3]),
          pack: split(m[4] ?? ""),
        },
      },
    };
  }
  const holiday =
    /^(?:schulfrei(?: für)?|(?:schul)?ferien für) (.+?) (?:vom |von |am )?([\d.]+)(?: bis ([\d.]+))?( löschen)?$/iu.exec(
      text,
    );
  if (holiday) {
    const member = schoolMember(c.members, holiday[1]);
    const from = localDate(holiday[2], c.today);
    const until = holiday[3] ? localDate(holiday[3], from) : from;
    return {
      view: "calendar",
      cmd: { type: "holiday", value: { member, from, until }, remove: !!holiday[4] },
    };
  }
  const prep =
    /^(?:vorbereitung|einladung) (?:am )?\p{L}+ (.+?), (?:besorg(?:en|e)? |kauf(?:en|e)? |auf die liste )(.+)$/iu.exec(
      text,
    );
  if (prep) {
    const events = c.events.filter((e) => e.day === day && norm(e.title).includes(norm(prep[1])));
    if (events.length !== 1) throw new WeekError("Bitte nenne einen eindeutigen Termin und den Tag.");
    const reason = (shortDate(day) + " · " + events[0].title).slice(0, 86);
    return { view: "shopping", cmd: { type: "add", items: foods(prep[2]), reason } };
  }
  if (/^wann /u.test(t))
    return {
      view: "calendar",
      only: true,
      note:
        show("Gemeinsame Zeit im Familienkalender") +
        "\n" +
        weekDays(day)
          .map(
            (d) =>
              when(d) +
              " · " +
              (logistics(p, c.events, c.members, d).free.join(", ") || "kein freies Zeitfenster"),
          )
          .join("\n") +
        "\nAb 60 Minuten zwischen 8 und 20 Uhr. Private Kalender sind nicht enthalten.",
      choices: [
        ["Fahrdienst", "calendar"],
        ["Essen", "meals"],
      ],
    };
  if (!/^stundenplan(?:$| )/u.test(t)) return;
  const query = t
    .slice(11)
    .trim()
    .replace(/^(?:diese|nächste) woche$/u, "");
  const child = query ? schoolMember(c.members, query) : null;
  if (!c.members.length) throw new WeekError("Für Stundenpläne brauche ich Zugriff auf die Familienprofile.");
  const rows = weekDays(day).flatMap((d) => {
    const info = logistics(
      p,
      c.events,
      c.members.filter((m) => !child || m.id === child),
      d,
    );
    return [
      ...info.away,
      ...info.schedule
        .filter((e) => e.schoolPack)
        .map((e) => {
          const name = c.members.find((m) => m.id === e.attendees[0])?.name;
          return name + " · " + e.start + "–" + e.end + " " + e.title;
        }),
    ].map((row) => when(d) + " · " + row);
  });
  return {
    view: "calendar",
    only: true,
    note:
      show("Stundenplan") +
      "\n" +
      (rows.join("\n") || "Kein Unterricht eingetragen.") +
      "\n„Stundenplan Mia Montag 8:00–13:15, Mathe und Sport, mit Turnbeutel“",
    choices: [
      ["Heute öffnen", "calendar"],
      ["Morgen", "tomorrow"],
    ],
  };
}
