import { z } from "zod";

export const weekdays = [
  "Montag",
  "Dienstag",
  "Mittwoch",
  "Donnerstag",
  "Freitag",
] as const;
export type SchoolDay = (typeof weekdays)[number];

// Numeric phone keyboards may not offer a colon. Reject invalid times instead of clamping.
export const schoolTime = z
  .string()
  .regex(/^(?:\d{4}|\d{1,2}:\d{2})$/)
  .transform((value) => {
    const digits = value.replace(":", "").padStart(4, "0");
    return digits.slice(0, 2) + ":" + digits.slice(2);
  })
  .pipe(z.iso.time({ precision: -1 }));

const input = z.object({
  end: schoolTime,
  lunch: z.union([z.literal(""), schoolTime]),
  pickup: schoolTime,
  care: z.boolean(),
  person: z.boolean(),
  allowed: z.boolean(),
});

export type SchoolPlan = z.input<typeof input>;

function minutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function checkSchoolDay(day: SchoolDay, plan: SchoolPlan) {
  const parsed = input.safeParse(plan);
  if (!parsed.success) {
    const field = parsed.error.issues[0].path[0];
    const title =
      field === "end"
        ? "Schulschluss"
        : field === "lunch"
          ? "Mittagessen"
          : "Abholung";
    return {
      error: `Prüfe die Uhrzeit für „${title}“. Gib zum Beispiel 1130 für 11:30 Uhr ein.`,
    } as const;
  }
  const { end, lunch, pickup, care, person, allowed } = parsed.data;
  if (pickup < end)
    return {
      error:
        "Die Abholung liegt vor Schulschluss. Prüfe beide Zeiten für diesen Tag.",
    } as const;
  if (lunch && (lunch < end || lunch > pickup)) {
    return {
      error:
        "Das Essen liegt außerhalb der Zeit zwischen Schulschluss und Abholung. Prüfe die Essenszeit oder lass sie für diesen Tag leer.",
    } as const;
  }

  const direct = pickup === end;
  const needsCare = !direct && !care;
  const missing = [
    ...(needsCare ? ["Betreuung"] : []),
    ...(!person ? ["Abholperson"] : []),
    ...(!allowed ? ["Abholerlaubnis"] : []),
  ];
  const interval = lunch ? minutes(lunch) - minutes(end) : null;
  const next = needsCare
    ? `Frag rechtzeitig bei Schule oder Betreuung nach. Bleibt die Antwort aus, kläre, wer um ${end} Uhr einspringen kann.`
    : !person
      ? "Bitte eine vertraute Person um eine feste Zusage für die Abholung."
      : !allowed
        ? "Kläre die Abholerlaubnis direkt mit Schule oder Betreuung."
        : "Trage die Abholung mit Treffpunkt in den Wochenplan ein. Besprich mit deinem Kind, wer es dort abholt.";
  const question = needsCare
    ? `Am ${day} endet der Unterricht um ${end} Uhr. Wer übernimmt die Kinder dann und wo treffen sie sich? Gilt die Betreuung bis ${pickup} Uhr schon in der ersten Schulwoche?`
    : !person
      ? `Kannst du am ${day} um ${pickup} Uhr abholen? Bitte sag mir bis zum Vorabend Bescheid. Den Treffpunkt stimmen wir direkt ab.`
      : !allowed
        ? `Wie gebe ich für ${day} um ${pickup} Uhr die Abholperson an? Was muss sie mitbringen?`
        : null;
  return { end, lunch, pickup, direct, interval, missing, next, question };
}
