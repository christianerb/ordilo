// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { briefingRequest } from "@/lib/agent/briefing";
import { quickRequest } from "@/lib/agent/quick";
import { researchCommand } from "../background";
import { calendarWrites, permissions } from "../permissions";
import { scheduledBriefing } from "../reminders";

afterEach(() => vi.unstubAllEnvs());

describe("Ordilo pilot scenarios", () => {
  const received = "2026-12-31T23:10:00Z";
  it("keeps the spoken pickup time and Berlin date without scheduling a reminder", () => {
    expect(quickRequest("Aufgabe für heute, um 15 Uhr Hanna abholen.",received)).toMatchObject({
      kind: "direct", intent: { action: "create", due: "2027-01-01", title: "um 15 Uhr Hanna abholen" },
    });
  });
  it("keeps a planned day separate from a scheduled briefing", () => {
    expect(briefingRequest("Plane meinen Tag für morgen",received)).toEqual({ planning: true, day: "2027-01-02" });
    expect(scheduledBriefing("Plane meinen Tag für morgen",received)).toBeUndefined();
    expect(scheduledBriefing("Schick mir das Morgenbriefing um 7 Uhr",received)).toMatchObject({
      at: "2027-01-01T06:00:00.000Z", briefing: "2027-01-01",
    });
  });
  it.each(["2027-03-28T00:10:00Z","2027-10-31T00:10:00Z"])("avoids ambiguous Berlin times on %s", now => {
    expect(scheduledBriefing("Morgenbriefing um 02:30 Uhr",now)).toBeNull();
  });
  it("keeps research plus a request to write outside fast task dispatch", () => {
    const input = "Recherchiere im Hintergrund die Herbstferien und trag sie ein";
    expect(researchCommand(input)).toBe("start");
    expect(quickRequest(input,received)).toBeUndefined();
    expect(briefingRequest(input,received).day).toBeUndefined();
  });

  it.each(["disabled","recipient","binding","loop","consent","propose","read","writeFlag","calendarFlag","enabled"])(
    "requires every permission before offering calendar changes (%s)", variant => {
      const binding = randomUUID();
      const recipient = "49123456789";
      vi.stubEnv("ORDILO_AGENT_WHATSAPP",variant === "disabled" ? "0" : "1");
      vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS",variant === "binding" ? randomUUID() : binding);
      vi.stubEnv("ORDILO_AGENT_LOOP",variant === "loop" ? "0" : "1");
      vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT",variant === "recipient" ? "" : recipient);
      vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING",variant === "calendarFlag" ? "" : binding);
      vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING",variant === "writeFlag" ? "" : binding);
      const scopes = ["tasks.read","tasks.propose"].filter(scope => scope !== "tasks."+variant);
      const answer = permissions(binding,recipient,scopes,variant !== "consent");
      expect(answer.includes("Kalenderänderungen")).toBe(variant === "enabled");
      expect(answer).not.toContain(recipient);
      expect(answer).not.toContain(binding);
      expect(calendarWrites(binding,recipient,scopes)).toBe(["enabled","consent"].includes(variant));
    });
});
