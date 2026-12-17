import "server-only";
import { z } from "zod";
import { whatsappConfig } from "@/lib/whatsapp/config";
import { conversationalPilot } from "@/lib/agent/capabilities";
import { getVerifiedAdmin } from "./access";

// Report only fixed labels. Do not fetch account data or expose identifiers.
export async function pilotWarnings() {
  if (!await getVerifiedAdmin()) return null;
  const warnings: string[] = [];
  if (!whatsappConfig()) warnings.push("Die WhatsApp-Konfiguration ist unvollständig.");
  const env = process.env;
  const ids = env.ORDILO_AGENT_WHATSAPP_BINDINGS?.split(",").map(value => value.trim()) ?? [];
  const recipient = env.ORDILO_WHATSAPP_PILOT_RECIPIENT ?? "";
  if (ids.length !== 1 || !conversationalPilot(ids[0],recipient)) {
    warnings.push("Der Gesprächspilot ist aus oder nicht auf genau eine Verbindung eingestellt.");
  }
  if (env.ORDILO_AGENT_CALENDAR_WRITE_BINDING &&
      (env.ORDILO_AGENT_CALENDAR_WRITE_BINDING !== env.ORDILO_AGENT_CALENDAR_BINDING ||
       !ids.includes(env.ORDILO_AGENT_CALENDAR_WRITE_BINDING))) {
    warnings.push("Kalenderfreigaben passen nicht zur Testverbindung.");
  }
  if ((env.ORDILO_AGENT_ARCHIVE_BINDING || env.ORDILO_AGENT_ARCHIVE_IDS) &&
      (!ids.includes(env.ORDILO_AGENT_ARCHIVE_BINDING ?? "") ||
       !z.array(z.uuid()).min(1).max(20).safeParse(env.ORDILO_AGENT_ARCHIVE_IDS?.split(",")).success)) {
    warnings.push("Prüfe die Archivfreigabe und die Auswahl der Dokumente.");
  }
  return warnings;
}
