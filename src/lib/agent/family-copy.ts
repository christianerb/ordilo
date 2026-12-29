import { activityLabels } from "./family-activities";
import { key } from "./family-graph";
import { cardCopy, fillCopy } from "./card-copy";
import type { ProfileForm } from "./turn";
import type { Focus } from "./family-focus";
import { routineDays } from "./family-context";

// Common locales have local copy even on a cold start or an offline follow-up.
// The remaining locales use the same verified static UI catalog as task cards.
const local = {
  en: {
    limited: "I can’t independently verify whether this is still current.",
    missingSchool: "I don’t know which school {name} attends.",
    missingDaycare: "I don’t know which daycare {name} attends.",
    birth: "{name} was born on {date}.", school: "{name} attends {school}.",
    oneYear: "{name} is {age} year old.", years: "{name} is {age} years old.",
    routine: "{name} · {activity} every {day} at {time}.",
    swimming: "Swimming", training: "Training", football: "Football", music: "Music", ballet: "Ballet",
    sport: "Sports", piano: "Piano", tennis: "Tennis", judo: "Judo", handball: "Handball",
    riding: "Horse riding", gymnastics: "Gymnastics", dancing: "Dance", guitar: "Guitar", choir: "Choir",
    basketball: "Basketball", hockey: "Hockey", fencing: "Fencing", trumpet: "Trumpet", violin: "Violin",
    flute: "Flute", rowing: "Rowing", volleyball: "Volleyball", climbing: "Climbing",
  },
  es: {
    limited: "No puedo comprobar de forma independiente si esto sigue siendo así.",
    missingSchool: "No sé a qué escuela va {name}.",
    missingDaycare: "No sé a qué guardería va {name}.",
    birth: "{name} nació el {date}.", school: "{name} va a {school}.",
    oneYear: "{name} tiene {age} año.", years: "{name} tiene {age} años.",
    routine: "{name} · {activity} cada {day} a las {time}.",
    swimming: "Natación", training: "Entrenamiento", football: "Fútbol", music: "Música", ballet: "Ballet",
    sport: "Deporte", piano: "Piano", tennis: "Tenis", judo: "Judo", handball: "Balonmano",
    riding: "Equitación", gymnastics: "Gimnasia", dancing: "Baile", guitar: "Guitarra", choir: "Coro",
    basketball: "Baloncesto", hockey: "Hockey", fencing: "Esgrima", trumpet: "Trompeta", violin: "Violín",
    flute: "Flauta", rowing: "Remo", volleyball: "Voleibol", climbing: "Escalada",
  },
} satisfies Record<string, typeof activityLabels & Record<"limited" | "missingSchool" | "missingDaycare" | "birth" | "school" | "oneYear" | "years" | "routine", string>>;

async function copy(language: string, actor?: string) {
  const lang = language.split("-")[0].toLowerCase();
  if ((lang === "en" || lang === "es") && Intl.getCanonicalLocales([language]).length)
    return { labels: local[lang], locale: language };
  return cardCopy("family", language, actor);
}

// Match only complete, unambiguous records from the local reader. The
// translator only sees the static catalogue. Names, places and dates stay local.
export async function familyCopy(text: string, focus: Focus, actor?: string, form?: ProfileForm): Promise<string> {
  const language = focus.language;
  if (!language || text.includes("\n")) return text;
  const german = /^de(?:-|$)/i.test(language);
  if (german && !form || !german && process.env.ORDILO_TRANSLATE_CARDS === "0") return text;
  if (focus.gap) {
    // Preserve more specific gaps and follow-up questions from the local reader.
    const gap = focus.field === "school" && /^Welche (Schule|Kita) (.+) besucht, weiß ich nicht\.$/u.exec(text);
    if (!gap || key(gap[2]) !== focus.person || german) return text;
    const catalog = await copy(language, actor).catch(() => undefined);
    if (!catalog || catalog.locale === "de") return text;
    return fillCopy(gap[1] === "Kita" ? catalog.labels.missingDaycare : catalog.labels.missingSchool, { name: gap[2] });
  }
  // The authorized education reader returns a bare institution, not a
  // sentence. Its evidence is bound to the current member by focusFor.
  if (focus.field === "school" && focus.evidence?.kind === "school") {
    if (form !== "verify" || !focus.display || key(focus.display) !== focus.person ||
        focus.institution === "kita" || !/^[\p{L}][\p{L}\p{M}\p{N} .’'\-]{0,99}\.$/u.test(text)) return text;
    const catalog = await copy(language, actor).catch(() => undefined);
    if (!catalog || (!german && catalog.locale === "de")) return text;
    return text + " " + catalog.labels.limited;
  }
  const birthday = focus.field === "birthday" && /^(.+) hat am (\d\d)\.(\d\d)\.(\d{4}) Geburtstag\.$/u.exec(text);
  const age = focus.field === "age" && /^(.+) ist (\d+) Jahre? alt\.$/u.exec(text);
  const school = focus.field === "school" && /^(.+) besucht (?:die |das |den )?([^.!?]+)\.$/u.exec(text);
  const routine = focus.field === "routine" && /^(.+) hat (\p{L}+) um (\d{1,2})(?::(\d\d))? Uhr ([\p{L} -]+)\.$/u.exec(text);
  const match = birthday || age || school || routine;
  if (!match || key(match[1]) !== focus.person) return text;
  const catalog = await copy(language, actor).catch(() => undefined);
  if (!catalog || (!german && catalog.locale === "de")) return text;
  const { labels, locale } = catalog;
  function present(full: string, value?: string) {
    if (form === "verify") return (german ? text : full) + " " + labels.limited;
    if (form === "brief" && value) return value;
    return german ? text : full;
  }
  if (birthday) {
    const [, name, day, month, year] = birthday;
    const iso = [year, month, day].join("-");
    const birth = new Date(iso + "T12:00Z");
    if (!Number.isFinite(birth.valueOf()) || birth.toISOString().slice(0, 10) !== iso) return text;
    const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC", calendar: "gregory" }).format(birth);
    return present(fillCopy(labels.birth, { name, date }), date);
  }
  if (age) return present(fillCopy(age[2] === "1" ? labels.oneYear : labels.years, { name: age[1], age: age[2] }));
  if (school) return present(fillCopy(labels.school, { name: school[1], school: school[2] }), school[2]);
  if (routine) {
    const [, name, weekday, hours, minutes = "00", activity] = routine;
    const index = routineDays.indexOf(weekday);
    if (index < 0 || +hours > 23 || +minutes > 59) return text;
    const local = new Date(Date.UTC(2024, 0, index + 1, +hours, +minutes));
    const day = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(local);
    const time = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" }).format(local);
    const key = (Object.keys(activityLabels) as (keyof typeof activityLabels)[])
      .find(k => activityLabels[k].toLowerCase() === activity.toLowerCase());
    return present(fillCopy(labels.routine, { name, day, time, activity: key ? labels[key] : activity }));
  }
  return text;
}
