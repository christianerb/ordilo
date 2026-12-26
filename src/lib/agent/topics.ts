import { z } from "zod";
import { berlinDay, startOfBerlinDayBefore, startOfBerlinWeek } from "@/lib/berlin-date";

const checkpoint = z.strictObject({
  status: z.string().min(1).max(240),
  day: z.iso.date(),
});

export const topicSchema = checkpoint.extend({
  name: z.string().min(1).max(48),
  history: z.array(checkpoint).max(5).optional(),
});

type Topic = z.infer<typeof topicSchema>;
const key = (name: string) => name.trim().normalize("NFC").toLowerCase().replace(/\s+/gu," ");

export function topicCommand(text: string) {
  if (/^(?:meine themen|welche themen hast du dir gemerkt)[?!.]*$/iu.test(text)) return { kind: "topics" } as const;
  if (/^(?:was beschäftigt uns gerade|unsere themen im überblick)[?!.]*$/iu.test(text))
    return { kind: "topicOverview" } as const;
  const changes = /^was hat sich(?: (?:bei uns|bei unseren themen))?(?: (heute|seit gestern|diese woche|in den letzten (?:sieben|7) tagen))? geändert[?!.]*$/iu.exec(text);
  if (changes) return { kind: "topicChanges", period: changes[1]?.toLowerCase() } as const;
  const history = /^(?:zeige? (?:mir )?(?:den )?)?verlauf (?:zu|von|zum thema) ([\p{L} -]{1,48})[?!.]*$/iu.exec(text);
  if (history) return { kind: "topicHistory", name: history[1].trim() } as const;
  const progress = /^notiere? fortschritt (?:bei|zu|zum thema) ([^:]+):\s*(.*)$/iu.exec(text);
  if (progress) return { kind: "progress", name: progress[1].trim(), status: progress[2].trim() } as const;
  const save = /^(?:merk(?:e)? dir (?:zum|für das) thema|speichere? den stand (?:zu|für)) ([^:]+):\s*(.*)$/iu.exec(text);
  if (save) return { kind: "checkpoint", name: save[1].trim(), status: save[2].trim() } as const;
  const load = /^(?:weiter mit (?:dem thema )?|wo waren wir bei |wie ist der stand (?:bei|zu) )([\p{L} -]{1,48})[?!.]*$/iu.exec(text);
  if (load) return { kind: "resume", name: load[1].trim() } as const;
  const remove = /^vergiss (?:das )?thema ([\p{L} -]{1,48})[.!]*$/iu.exec(text);
  if (remove) return { kind: "forgetTopic", name: remove[1].trim() } as const;
}

type Command = NonNullable<ReturnType<typeof topicCommand>>;
export function topicTurn(topics: Topic[], command: Command, now: Date): { text: string; updated?: Topic[] } {
  if (command.kind === "topics") return { text: topics.length ?
    "Deine Themen\n"+topics.map(t => "• "+t.name).join("\n")+"\nMit „Weiter mit“ und dem Thema rufst du den Stand ab." :
    "Du hast noch keine Themen gespeichert. Schreib zum Beispiel „Merk dir zum Thema Urlaub: Zugzeiten prüfen“." };
  const dated = (item: z.infer<typeof checkpoint>) => item.day.split("-").reverse().join(".") + " · „" + item.status + "“";
  if (command.kind === "topicChanges") {
    const period = command.period ?? "in den letzten sieben Tagen";
    const start = period === "diese woche" ? startOfBerlinWeek(now.getTime()) :
      startOfBerlinDayBefore(now.getTime(), period === "heute" ? 0 : period === "seit gestern" ? 1 : 6);
    const since = berlinDay(new Date(start));
    const today = berlinDay(now);
    const rows = [...topics].reverse().filter(t => t.day >= since && t.day <= today).map(t => {
      // Only compare with an actual recorded baseline. Earlier entries can be missing or pruned.
      const before = [...(t.history ?? [])].reverse().find(item => item.day < since);
      return "• " + t.name + "\n" + (before ? "Vorher " + dated(before) + "\n" : "") + "Stand " + dated(t);
    });
    const window = since === today ? "heute" : "seit dem " + since.split("-").reverse().join(".");
    return { text: rows.length ? "Eure gespeicherten Themen " + window + "\n\n" + rows.join("\n\n") +
      "\n\nZwischenstände findest du mit „Verlauf zu“ und dem Thema." :
      "Für eure Themen habe ich " + window + " keine neuen Stände gespeichert." };
  }
  if (command.kind === "topicOverview") return { text: topics.length ?
    "Eure letzten gespeicherten Stände\n" + [...topics].reverse().map(t => t.name + " · " + dated(t)).join("\n") +
    "\n\nMit „Notiere Fortschritt bei " + topics.at(-1)!.name + ": …“ ergänzt du den Verlauf für die Familie." :
    "Noch keine Themen. Mit „Notiere Fortschritt bei Urlaub: Zug gebucht“ startest du einen Verlauf für die Familie." };
  const existing = topics.find(t => key(t.name) === key(command.name));
  if (command.kind === "checkpoint" || command.kind === "progress") {
    const record = topicSchema.safeParse({ name: command.name, status: command.status, day: berlinDay(now) });
    if (!record.success || !/^\p{L}[\p{L} -]*$/u.test(command.name) ||
      /[\p{Cc}\p{Cf}]|passwort|kennwort|\bpin\b|token|geheim|code|\d{4,}|api[- ]?key/iu.test(command.name+" "+command.status)) {
      return { text: "Nimm einen kurzen Themennamen aus Buchstaben und bis zu 240 Zeichen ohne Codes oder Zugangsdaten." };
    }
    if (!existing && topics.length >= 5) return { text: "Du hast fünf Themen gespeichert. Welches soll ich vergessen?" };
    if (command.kind === "progress") {
      if (existing?.status === record.data.status) return { text: "Das ist schon der aktuelle Stand." };
      if (existing) {
        const { day, status } = existing;
        record.data.history = [...(existing.history ?? []), { day, status }].slice(-5);
      }
      return { text: "Im Familiengedächtnis gespeichert. „Verlauf zu " + command.name +
        "“ zeigt bis zu sechs Stände. Mit „Vergiss das Thema " + command.name + "“ löschst du alle dazu.",
        updated: [...topics.filter(t => t !== existing), record.data] };
    }
    if (existing?.history?.length) record.data.history = existing.history;
    return { text: "Stand gemerkt. Mit „Weiter mit "+command.name+"“ knüpfen wir hier wieder an.",
      updated: [...topics.filter(t => t !== existing), record.data] };
  }
  if (!existing) return { text: "Dazu habe ich keinen Stand gespeichert. Mit „Meine Themen“ siehst du die Liste." };
  if (command.kind === "topicHistory") return { text: "Verlauf zu „" + existing.name +
    "“ (neuester zuerst)\n" + [existing, ...[...(existing.history ?? [])].reverse()].map(dated).join("\n") };
  if (command.kind === "forgetTopic") return { text: "Den gespeicherten Stand habe ich gelöscht.", updated: topics.filter(t => t !== existing) };
  return { text: "Zu „"+existing.name+"“ hast du am "+existing.day.split("-").reverse().join(".")+" festgehalten\n„"+existing.status+"“" };
}
