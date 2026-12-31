import "server-only";
import { calendarReadEnabled, calendarWriteFeatureEnabled, conversationalPilot, taskCapabilities, webSearchEnabled } from "@/lib/agent/capabilities";
import { profilesAllowed } from "./family";
import { archiveEnabled, archiveRestricted } from "./selected-archive";

export const calendarPrefix = /^(?:(verschiebe|lösche)\s+(?:den\s+)?)?termin\s+/iu;

export function calendarWrites(binding: string, recipient: string, scopes: readonly string[]) {
  return conversationalPilot(binding, recipient) && calendarWriteFeatureEnabled(binding) &&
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
    lines.push("Gesendete PDFs und Fotos lege ich automatisch für eure Familie ab. Erinnerungen und einmalige Briefings bestätigst du einzeln.");
    if (profilesAllowed(binding, recipient)) {
      lines.push("Familienanfragen gehen an die genannte Person. Mit aktiven Familienhinweisen bekommst du Anfragen und Antworten direkt.");
      if (scopes.includes("tasks.propose")) lines.push("Eine Kita-Mail geht nur nach deinem Klick an den bestätigten Kontakt.");
    }
    if (webSearchEnabled()) lines.push("Ich kann auf öffentlichen Seiten recherchieren.");
    if (calendarReadEnabled(binding)) lines.push("Ich darf eure Termine im Familienkalender lesen.");
    if (calendarWrites(binding,recipient,scopes)) lines.push("Kalenderänderungen brauchen deine Bestätigung. Bei einer Terminübergabe bestätigen beide. Verschieben und Löschen geht nur für eigene Einzeltermine aus diesem Chat.");
  }
  lines.push(chat && archiveEnabled(binding)
    ? (archiveRestricted()
      ? "Ich darf in einzeln freigegebenen Archivdokumenten suchen."
      : "Ich darf in euren bestätigten Familiendokumenten suchen (ohne Zugangsdaten).")
    : "Dein Archiv ist gesperrt.");
  lines.push("Logins und Buchungen sind gesperrt. Mit „Stopp“ trennst du WhatsApp.");
  return lines.join("\n");
}
