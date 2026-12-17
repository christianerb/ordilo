import { z } from "zod";
import { berlinDay } from "@/lib/berlin-date";

export const topicSchema = z.strictObject({
  name: z.string().min(1).max(48),
  status: z.string().min(1).max(240),
  day: z.iso.date(),
});

type Topic = z.infer<typeof topicSchema>;
const key = (name: string) => name.trim().normalize("NFC").toLowerCase().replace(/\s+/gu," ");

export function topicCommand(text: string) {
  if (/^(?:meine themen|welche themen hast du dir gemerkt)[?!.]*$/iu.test(text)) return { kind: "topics" } as const;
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
  const existing = topics.find(t => key(t.name) === key(command.name));
  if (command.kind === "checkpoint") {
    const record = topicSchema.safeParse({ name: command.name, status: command.status, day: berlinDay(now) });
    if (!record.success || !/^\p{L}[\p{L} -]*$/u.test(command.name) ||
      /[\p{Cc}\p{Cf}]|passwort|kennwort|\bpin\b|token|geheim|code|\d{4,}|api[- ]?key/iu.test(command.name+" "+command.status)) {
      return { text: "Nimm einen kurzen Themennamen aus Buchstaben und bis zu 240 Zeichen ohne Codes oder Zugangsdaten." };
    }
    if (!existing && topics.length >= 5) return { text: "Du hast fünf Themen gespeichert. Welches soll ich vergessen?" };
    return { text: "Stand gemerkt. Mit „Weiter mit "+command.name+"“ knüpfen wir hier wieder an.",
      updated: [...topics.filter(t => t !== existing), record.data] };
  }
  if (!existing) return { text: "Dazu habe ich keinen Stand gespeichert. Mit „Meine Themen“ siehst du die Liste." };
  if (command.kind === "forgetTopic") return { text: "Den gespeicherten Stand habe ich gelöscht.", updated: topics.filter(t => t !== existing) };
  return { text: "Zu „"+existing.name+"“ hast du am "+existing.day.split("-").reverse().join(".")+" festgehalten\n„"+existing.status+"“\nWas möchtest du als Nächstes angehen?" };
}
