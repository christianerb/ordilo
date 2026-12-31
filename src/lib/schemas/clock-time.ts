import { z } from "zod";

// Numeric phone keyboards may not offer a colon. Reject invalid times instead of clamping.
export const clockTime = z
  .string()
  .regex(/^(?:\d{4}|\d{1,2}:\d{2})$/)
  .transform((value) => {
    const digits = value.replace(":", "").padStart(4, "0");
    return digits.slice(0, 2) + ":" + digits.slice(2);
  })
  .pipe(z.iso.time({ precision: -1 }));

export function minutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
