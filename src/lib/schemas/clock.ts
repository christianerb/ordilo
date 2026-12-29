import { z } from "zod";

/** Wall-clock time as HH:MM, 00:00 to 23:59. */
export const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);
