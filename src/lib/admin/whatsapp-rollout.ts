import "server-only";
import { archiveEnabled } from "@/lib/whatsapp/selected-archive";
import { whatsappConfig } from "@/lib/whatsapp/config";
import { conversationalPilot } from "@/lib/agent/capabilities";
import { getVerifiedAdmin } from "./access";

// Report only fixed labels. Do not fetch account data or expose identifiers.
export async function pilotWarnings() {
  if (!await getVerifiedAdmin()) return null;
  const warnings: string[] = [];
  if (!whatsappConfig()) warnings.push("Die WhatsApp-Konfiguration ist unvollständig.");
  const env = process.env;
  const restricted = env.ORDILO_AGENT_WHATSAPP_BINDINGS !== undefined;
  const ids = env.ORDILO_AGENT_WHATSAPP_BINDINGS?.split(",").map(value => value.trim()).filter(Boolean) ?? [];
  const recipient = env.ORDILO_WHATSAPP_PILOT_RECIPIENT ?? "";
  if (env.ORDILO_AGENT_WHATSAPP === "0" || env.ORDILO_AGENT_LOOP === "0" ||
      (restricted && (ids.length !== 1 || !conversationalPilot(ids[0],recipient)))) {
    warnings.push("Der Gesprächspilot ist aus oder nicht auf genau eine Verbindung eingestellt.");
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
