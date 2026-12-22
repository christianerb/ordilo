import "server-only";
import { archiveEnabled } from "@/lib/whatsapp/selected-archive";
import { proactiveTemplates, whatsappConfig } from "@/lib/whatsapp/config";
import { z } from "zod";
import { getVerifiedAdmin } from "./access";

// Report only fixed labels. Do not fetch account data or expose identifiers.
export async function pilotWarnings() {
  if (!await getVerifiedAdmin()) return null;
  const warnings: string[] = [];
  if (!whatsappConfig()) warnings.push("Die WhatsApp-Konfiguration ist unvollständig.");
  const env = process.env;
  const templates = proactiveTemplates();
  const missing = [
    !templates.briefing && "Morgenbriefing",
    !templates.weekly && "Wochenbriefing",
    !templates.nudge && "Familienhinweise",
  ].filter(Boolean);
  if (missing.length) {
    warnings.push(`Für ${missing.join(", ")} fehlt die WhatsApp-Vorlage. Nach 24 Stunden ohne Nachricht ist dafür nur ein App-Hinweis möglich.`);
  }
  const restricted = env.ORDILO_AGENT_WHATSAPP_BINDINGS !== undefined &&
    !["1", "*"].includes(env.ORDILO_AGENT_WHATSAPP_BINDINGS.trim());
  const ids = env.ORDILO_AGENT_WHATSAPP_BINDINGS?.split(",").map(value => value.trim()).filter(Boolean) ?? [];
  const recipient = env.ORDILO_WHATSAPP_PILOT_RECIPIENT;
  if (env.ORDILO_AGENT_WHATSAPP === "0" || env.ORDILO_AGENT_LOOP === "0" ||
      (recipient !== undefined && !/^[1-9]\d{6,14}$/.test(recipient.trim())) ||
      (restricted && (ids.length === 0 || !ids.every(id => z.uuid().safeParse(id).success)))) {
    warnings.push("Der Gesprächsagent ist aus oder die Pilotfreigabe ist ungültig.");
  }
  if (restricted || env.ORDILO_WHATSAPP_PILOT_RECIPIENT !== undefined) {
    warnings.push("Der Familienassistent ist auf bestimmte Verbindungen oder eine Testnummer begrenzt.");
  }
  const read = env.ORDILO_AGENT_CALENDAR_BINDING;
  const write = env.ORDILO_AGENT_CALENDAR_WRITE_BINDING;
  if ((restricted && read && !ids.includes(read)) || (write && write !== "0" && read !== undefined && write !== read) || (restricted && write && write !== "0" && !ids.includes(write))) {
    warnings.push("Kalenderfreigaben passen nicht zur Testverbindung.");
  }
  if ((env.ORDILO_AGENT_ARCHIVE_BINDING || env.ORDILO_AGENT_ARCHIVE_IDS) &&
      !ids.some(archiveEnabled)) {
    warnings.push("Prüfe die Archivfreigabe und die Auswahl der Dokumente.");
  }
  return warnings;
}

// A read-only Graph request checks the mapping, not permission to send messages.
export async function metaNumberStatus() {
  if (!await getVerifiedAdmin()) return null;
  const config = whatsappConfig();
  if (!config) return null;
  const unavailable = "Meta konnte die Nummer nicht bestätigen. Prüfe Token, Leserechte und Nummern-ID.";
  try {
    const response = await fetch(
      `https://graph.facebook.com/${config.version}/${config.phoneId}?fields=display_phone_number`,
      {
        headers: { Authorization: `Bearer ${config.access}` },
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3500),
      },
    );
    if (!response.ok) return unavailable;
    const result = z.object({ display_phone_number: z.string().min(1) }).safeParse(await response.json());
    if (!result.success) return unavailable;
    return result.data.display_phone_number.replace(/\D/g, "") === config.number
      ? "Die Nummer bei Meta stimmt mit Ordilo überein. Versand und Zustellung sind damit noch nicht geprüft."
      : "Die Nummer bei Meta weicht von der Nummer in Ordilo ab. Prüfe die Verknüpfung vor dem Start.";
  } catch {
    return unavailable;
  }
}
