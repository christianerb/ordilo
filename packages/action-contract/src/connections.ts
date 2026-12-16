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
