import { z } from "zod";

export const scopeSchema = z.enum(["tasks.read", "tasks.propose"]);
export const scopesSchema = z.array(scopeSchema).min(1).max(2).refine(v => new Set(v).size === v.length);
export const providerSchema = z.enum(["mcp", "whatsapp"]);
export const connectionListSchema = z.strictObject({
  whatsappEnabled: z.boolean().optional(),
  connections: z.array(z.strictObject({
    id: z.uuid(), label: z.string().max(80), channel: providerSchema,
    active: z.boolean(), requested: scopesSchema, grants: z.array(scopeSchema),
  })),
});
export type Connection = z.infer<typeof connectionListSchema>["connections"][number];
export type Scope = z.infer<typeof scopeSchema>;

export const connectionChange = z.discriminatedUnion("operation", [
  z.strictObject({ familyId: z.uuid(), operation: z.literal("allow"), id: z.uuid(), scopes: scopesSchema }),
  z.strictObject({ familyId: z.uuid(), operation: z.literal("revoke"), id: z.uuid() }),
]);

// Web and mobile grant the same bundled permissions.
export const whatsappAccess = {
  link: "Wenn du den Code sendest, sieht WhatsApp (Meta) deine Nummer und verarbeitet eure Nachrichten. Sende den Text innerhalb von 10 Minuten. Aktualisiere dann die Liste und prüfe deine Nummer. Teile den Code mit niemandem.",
  read: "Aufgaben lesen und den Familienassistenten nutzen",
  details: "Mit deiner KI-Einwilligung kann Ordilo auch Familienprofile, Termine und bestätigte Dokumente lesen. Gesendete PDFs und Fotos werden automatisch mit KI gelesen und für eure Familie gespeichert. Ordilo kann sich Infos aus Text und Sprache automatisch merken und mit deiner Familie teilen. Schreib „Privat:“ vor eine persönliche Textnotiz.",
  propose: "Aufgaben und Termine vorschlagen oder ändern. Du bestätigst direkt per Button in WhatsApp.",
  stop: "Schreib „Meine Freigaben“ für Details oder „Stopp“ zum Trennen. Bereits geteilte Infos bleiben in Ordilo.",
};

export function connectionPermission(channel: Connection["channel"], scope: Scope) {
  if (scope === "tasks.read") {
    return channel === "whatsapp"
      ? { title: whatsappAccess.read, description: whatsappAccess.details }
      : { title: "Aufgaben lesen", description: "Titel, Fristen und Status eurer Aufgaben lesen" };
  }
  return {
    title: "Änderungen vorschlagen",
    description: channel === "whatsapp" ? whatsappAccess.propose
      : "Aufgaben und Änderungen vorschlagen. Du bestätigst in Ordilo.",
  };
}
