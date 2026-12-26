import { z } from "zod";

export const sourceId = z.enum(["gmail", "google-calendar", "outlook", "outlook-calendar"]);
export type Source = z.infer<typeof sourceId>;
export const labels: Record<Source, string> = {
  gmail: "Gmail", "google-calendar": "Google Kalender",
  outlook: "Outlook Mail", "outlook-calendar": "Outlook Kalender",
};
export const availability = z.object({ linked: sourceId.array(), available: sourceId.array() });
