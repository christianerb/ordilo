import { z } from "zod";
import { reminderTime } from "@/lib/agent/quick";

const clock = z.iso.time({ precision: -1 });

const callbackInput = z.object({
  day: z.enum(["heute", "morgen"]),
  by: clock,
  wait: z.enum(["5", "10", "15", "30"]),
  notice: z.enum(["closed", "update", "opening", "unknown"]),
  time: z.string(),
});

export function planCallback(input: z.input<typeof callbackInput>) {
  const parsed = callbackInput.safeParse(input);
  if (!parsed.success)
    return { error: "Gib eine gültige Uhrzeit für den Rückruf ein." } as const;

  const { day, by, wait, notice, time } = parsed.data;
  if (
    (notice === "opening" || notice === "update") &&
    !clock.safeParse(time).success
  ) {
    return {
      error:
        notice === "opening"
          ? "Trag die bestätigte Öffnungszeit ein."
          : "Trag die Uhrzeit der nächsten Kita-Info ein.",
    } as const;
  }

  const [hours, minutes] = by.split(":").map(Number);
  const total = hours * 60 + minutes + Number(wait);
  if (total >= 24 * 60) {
    return {
      error:
        "Das Nachhaken läge am Folgetag. Wähle eine frühere Uhrzeit oder eine kürzere Wartezeit.",
    } as const;
  }
  const followUp = [Math.floor(total / 60), total % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  const situation = {
    closed: `Die Kita bleibt ${day} den ganzen Tag geschlossen. Ich habe keine Vertretung.`,
    unknown: `Für ${day} ist noch keine Betreuung gesichert.`,
    update: `Die Kita meldet sich ${day} um ${time} Uhr wieder. Wann sie öffnet, ist noch unklar.`,
    opening: `Die Kita öffnet ${day} erst um ${time} Uhr. Ich brauche danach noch Zeit für die Übergabe und den Weg zur Arbeit.`,
  }[notice];

  return {
    followUp,
    message: `${situation} Können wir meinen Dienst ändern? Bitte ruft mich ${day} bis ${by} Uhr zurück. Falls ich nichts höre, melde ich mich um ${followUp} Uhr selbst.`,
    reminder: `Erinnere mich ${day} um ${followUp} Uhr an den Rückruf.`,
  };
}

// A request can be stale while the reminder to follow up is still useful.
export function requestWarning(
  { day, by, notice, time }: z.input<typeof callbackInput>,
  now: number,
) {
  if (day !== "heute") return;
  const current = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);
  if (by <= current)
    return "Die Rückrufzeit ist erreicht. Wähle eine spätere Zeit oder ruf selbst an.";
  if (notice === "update" && time <= current)
    return "Die Zeit für die nächste Kita-Info ist erreicht. Prüfe die Meldung der Kita und passe die Auswahl an.";
}

// Check at the moment of copying, even if the tab has been open for hours.
export function reminderWarning(day: string, followUp: string, now: number) {
  const [hour, minute] = followUp.split(":");
  const at = reminderTime(now, undefined, undefined, day, hour, minute);
  if (!at)
    return "An Tagen mit Zeitumstellung stellst du am besten einen Wecker.";
  const ahead = Date.parse(at) - now;
  if (ahead <= 30_000)
    return "Die Zeit ist vorbei oder zu knapp. Prüfe den Tag und die Uhrzeit.";
  if (ahead > 23 * 3_600_000)
    return "Das sind noch mehr als 23 Stunden. Kopiere den Text später oder stell einen Wecker.";
}
