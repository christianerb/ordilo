import { z } from "zod";

// Stored only in encrypted contexts and requests. No appointment details or
// text are copied from the shared calendar to a request or a notification.
export const handoffLink = z.strictObject({
  id: z.uuid(),
  signature: z.string().length(64),
  origin: z.uuid(),
});
