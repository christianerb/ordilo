import "server-only";
import { z } from "zod";
import { taskReads, taskWrites } from "@/lib/actions/registry";

export function taskCapabilities(grants: readonly string[]) {
  const read = grants.includes(taskReads["tasks.list"].scope);
  const propose = grants.includes("tasks.propose");
  return {
    read,
    create: propose && taskWrites["tasks.create"].external,
    update: read && propose && taskWrites["tasks.update"].external,
    complete: read && propose && taskWrites["tasks.complete"].external,
  };
}

// Every WhatsApp family agent capability is enabled by default for active
// bindings with app-level AI consent. Environment variables act as kill-switches
// ("0" or "") or optional allowlists (comma-separated binding UUIDs).
export function bindingFeatureEnabled(setting: string | undefined, binding: string) {
  if (!z.uuid().safeParse(binding).success) return false;
  if (setting === undefined) return true;
  const trimmed = setting.trim();
  if (!trimmed || trimmed === "0") return false;
  if (trimmed === "1" || trimmed === "*") return true;
  return trimmed.split(",").some(id => id.trim() === binding);
}

export function whatsappPilot(binding: string) {
  if (process.env.ORDILO_AGENT_WHATSAPP === "0") return false;
  return bindingFeatureEnabled(process.env.ORDILO_AGENT_WHATSAPP_BINDINGS, binding);
}

// Never use this as a substitute for checking current channel authority.
export function extendedPilot(binding: string, recipient: string) {
  if (!whatsappPilot(binding) || !/^[1-9]\d{6,14}$/.test(recipient)) return false;
  const allow = process.env.ORDILO_WHATSAPP_PILOT_RECIPIENT;
  if (allow === undefined) return true;
  return allow.trim() === recipient;
}

export function conversationalPilot(binding: string, recipient: string) {
  if (process.env.ORDILO_AGENT_LOOP === "0") return false;
  return extendedPilot(binding, recipient);
}

export function webSearchEnabled() {
  return process.env.ORDILO_AGENT_WEB !== "0";
}

export function cardTranslationEnabled() {
  return process.env.ORDILO_TRANSLATE_CARDS !== "0";
}

export function messageFragmentsEnabled() {
  return process.env.ORDILO_WHATSAPP_FRAGMENTS !== "0";
}

export function familyReadFeatureEnabled(binding: string) {
  return bindingFeatureEnabled(process.env.ORDILO_AGENT_FAMILY_READ_BINDING, binding);
}

export function learningFeatureEnabled(binding: string) {
  return bindingFeatureEnabled(process.env.ORDILO_AGENT_LEARNING_BINDING, binding);
}

export function learningWorkerEnabled() {
  const setting = process.env.ORDILO_AGENT_LEARNING_BINDING;
  return setting === undefined || (setting.trim() !== "" && setting.trim() !== "0");
}

export function proactiveFeatureEnabled(binding: string) {
  return bindingFeatureEnabled(process.env.ORDILO_AGENT_PROACTIVE_BINDING, binding);
}

// Evaluation and delivery are both opt-in, for named pilot bindings only.
export function initiativeMode(binding: string) {
  const phase = process.env.ORDILO_AGENT_INITIATIVE_MODE;
  const ids = process.env.ORDILO_AGENT_INITIATIVE_BINDINGS?.split(",").map(id => id.trim());
  if (!ids?.includes(binding) || !proactiveFeatureEnabled(binding) || !whatsappPilot(binding)) return;
  if (phase === "shadow" || phase === "briefing" || phase === "active") return phase;
}

export function calendarReadEnabled(binding: string) {
  return bindingFeatureEnabled(process.env.ORDILO_AGENT_CALENDAR_BINDING, binding);
}

export function calendarWriteFeatureEnabled(binding: string) {
  return calendarReadEnabled(binding) && bindingFeatureEnabled(process.env.ORDILO_AGENT_CALENDAR_WRITE_BINDING, binding);
}
