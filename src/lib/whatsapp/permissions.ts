import "server-only";
import { conversationalPilot, taskCapabilities } from "@/lib/agent/capabilities";
import { profilesAllowed } from "./family";
import { archiveEnabled } from "./selected-archive";

export const calendarPrefix = /^(?:(verschiebe|lösche)\s+(?:den\s+)?)?termin\s+/iu;

export function calendarWrites(binding: string, recipient: string, scopes: readonly string[]) {
  return conversationalPilot(binding, recipient) && process.env.ORDILO_AGENT_CALENDAR_BINDING === binding &&
    process.env.ORDILO_AGENT_CALENDAR_WRITE_BINDING === binding &&
    scopes.includes("tasks.read") && scopes.includes("tasks.propose");
}

export function permissions(binding: string, recipient: string, scopes: readonly string[], consent: boolean) {
  const tasks = taskCapabilities(scopes);
  const chat = tasks.read && consent && conversationalPilot(binding, recipient);
  const lines = ["Deine Freigaben für diesen Chat", tasks.read ? "Ich darf offene Aufgaben lesen." : "Aufgaben lesen ist gesperrt."];
  if (!consent) lines.push("Für freie Texte fehlt die KI-Einwilligung.");
  if (consent && tasks.create) lines.push("Aufgaben lege ich erst nach deinem Klick an.");
  if (consent && (tasks.update || tasks.complete)) lines.push("Ändern und Abhaken musst du ebenfalls bestätigen.");
  if (chat) {
    lines.push(profilesAllowed(binding, recipient) ? "Ich darf Namen, Beziehungen und Geburtstage aus euren Familienprofilen lesen." : "Familienprofile sind gesperrt.");
    lines.push("Erinnerungen, einmalige Briefings und die Ablage von Dateien bestätigst du einzeln.");
    if (process.env.ORDILO_AGENT_WEB === "1") lines.push("Ich kann auf öffentlichen Seiten recherchieren.");
    if (process.env.ORDILO_AGENT_CALENDAR_BINDING === binding) lines.push("Ich darf die Kalenderbelegung prüfen.");
    if (calendarWrites(binding,recipient,scopes)) lines.push("Kalenderänderungen brauchen deine Bestätigung. Verschieben und Löschen geht nur für eigene Einzeltermine aus diesem Chat.");
  }
  lines.push(chat && archiveEnabled(binding) ? "Ich darf in einzeln freigegebenen eigenen Archivdokumenten suchen." : "Dein Archiv ist gesperrt.");
  lines.push("Logins und Buchungen sind gesperrt. Mit „Stopp“ trennst du WhatsApp.");
  return lines.join("\n");
}
