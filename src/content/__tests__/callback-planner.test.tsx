import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GuideHelper } from "@/components/ordilo/marketing/guide-helper";
import { quickRequest } from "@/lib/agent/quick";
import {
  planCallback,
  reminderWarning,
  requestWarning,
} from "@/lib/schemas/callback";

const morning = {
  day: "heute",
  by: "09:00",
  wait: "10",
  notice: "update",
  time: "10:00",
} as const;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("produces a neutral reminder that the real chat parser understands", () => {
  for (const [day, date] of [
    ["heute", "28"],
    ["morgen", "29"],
  ] as const) {
    const plan = planCallback({ ...morning, day });
    expect(plan.followUp).toBe("09:10");
    expect(plan.message).toContain("Wann sie öffnet, ist noch unklar.");
    expect(plan.reminder).toBe(
      `Erinnere mich ${day} um 09:10 Uhr an den Rückruf.`,
    );
    expect(quickRequest(plan.reminder!, "2026-12-28T06:00:00Z")).toEqual({
      kind: "reminder",
      at: `2026-12-${date}T08:10:00.000Z`,
      subject: "den Rückruf",
    });
  }
});

it("carries minutes into the next hour and refuses invalid or overnight plans", () => {
  expect(planCallback({ ...morning, by: "08:55", wait: "15" }).followUp).toBe(
    "09:10",
  );
  for (const by of ["", "23:50", "24:00", "09:60"]) {
    expect(planCallback({ ...morning, by })).not.toHaveProperty("message");
  }
  for (const notice of ["unknown", "closed"] as const) {
    expect(planCallback({ ...morning, notice }).message).not.toContain("10:00");
  }
});

it("checks the 23-hour limit and short lead times in Berlin at copy time", () => {
  const now = Date.parse("2026-12-28T09:00:00Z");
  expect(reminderWarning("morgen", "09:00", now)).toBeUndefined();
  expect(reminderWarning("morgen", "09:01", now)).toMatch(/23 Stunden/);
  expect(reminderWarning("heute", "10:01", now + 30000)).toMatch(/knapp/);
  expect(reminderWarning("heute", "10:01", now)).toBeUndefined();
  expect(
    reminderWarning("morgen", "09:10", Date.parse("2026-03-28T18:00:00Z")),
  ).toMatch(/Zeitumstellung/);
});

it("never reuses an update as an opening time and clears stale copy on invalid input", () => {
  render(<GuideHelper kind="callback" />);
  const notice = screen.getByLabelText("Was meldet die Kita?");
  fireEvent.change(notice, { target: { value: "opening" } });
  const opening = screen.getByLabelText("Geöffnet ab");
  expect(opening).toHaveValue("");
  expect(screen.getByRole("status")).toHaveTextContent("Öffnungszeit");
  expect(screen.queryByText("Bitte kopieren")).toBeNull();
  fireEvent.change(opening, { target: { value: "10:30" } });
  expect(
    screen.getByText(/Die Kita öffnet heute erst um 10:30/),
  ).toHaveTextContent("Übergabe");
  fireEvent.change(notice, { target: { value: "closed" } });
  expect(screen.getByText(/den ganzen Tag geschlossen/)).not.toHaveTextContent(
    "10:30",
  );
  fireEvent.change(screen.getByLabelText("Rückruf bis"), {
    target: { value: "23:55" },
  });
  expect(screen.getByRole("status")).toHaveTextContent("Folgetag");
  expect(screen.queryByText("Erinnerungstext kopieren")).toBeNull();
  fireEvent.click(screen.getByText("Zurücksetzen"));
  expect(screen.getByLabelText("Nächste Info um")).toHaveValue("10:00");
});

it("copies only on request and explains an unavailable clipboard or expired time", async () => {
  const writeText = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error());
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const now = vi
    .spyOn(Date, "now")
    .mockReturnValue(Date.parse("2026-12-28T06:00:00Z"));
  render(<GuideHelper kind="callback" />);
  expect(writeText).not.toHaveBeenCalled();
  const copy = screen.getByText("Erinnerungstext kopieren");
  fireEvent.click(copy);
  expect(await screen.findByText(/Kopiert\./)).toBeVisible();
  expect(writeText).toHaveBeenCalledWith(
    "Erinnere mich heute um 09:10 Uhr an den Rückruf.",
  );
  now.mockReturnValue(Date.parse("2026-12-28T09:00:00Z"));
  fireEvent.click(copy);
  expect(screen.getByText(/vorbei oder zu knapp/)).toBeVisible();
  expect(writeText).toHaveBeenCalledTimes(1);
  now.mockReturnValue(Date.parse("2026-12-28T06:00:00Z"));
  fireEvent.click(screen.getByText("Bitte kopieren"));
  expect(await screen.findByText(/von Hand/)).toBeVisible();
});

it("flags a stale update in Berlin summer time without treating it as an opening", () => {
  const now = Date.parse("2026-07-01T08:00:00Z");
  const later = { ...morning, by: "10:15" };
  expect(requestWarning(later, now)).toMatch(/Kita-Info/);
  expect(requestWarning({ ...later, notice: "unknown" }, now)).toBeUndefined();
  expect(requestWarning({ ...later, day: "morgen" }, now)).toBeUndefined();
  expect(requestWarning({ ...later, by: "10:00" }, now)).toMatch(/Rückrufzeit/);
});

it("checks the request deadline separately from the follow-up when copying", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const now = vi
    .spyOn(Date, "now")
    .mockReturnValue(Date.parse("2026-12-28T07:50:00Z"));
  render(<GuideHelper kind="callback" />);
  const request = screen.getByText("Bitte kopieren");
  fireEvent.click(request);
  expect(await screen.findByText(/Kopiert\./)).toBeVisible();
  expect(writeText).toHaveBeenCalledWith(
    expect.stringContaining("heute bis 09:00 Uhr"),
  );

  now.mockReturnValue(Date.parse("2026-12-28T08:05:00Z"));
  fireEvent.click(request);
  expect(screen.getByText(/Rückrufzeit/)).toBeVisible();
  expect(writeText).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Erinnerungstext kopieren"));
  expect(await screen.findByText(/Kopiert\./)).toBeVisible();
  expect(writeText).toHaveBeenLastCalledWith(
    "Erinnere mich heute um 09:10 Uhr an den Rückruf.",
  );

  fireEvent.change(screen.getByLabelText("Tag"), {
    target: { value: "morgen" },
  });
  fireEvent.click(screen.getByText("Bitte kopieren"));
  expect(await screen.findByText(/Kopiert\./)).toBeVisible();
  expect(writeText).toHaveBeenLastCalledWith(
    expect.stringContaining("morgen bis 09:00 Uhr"),
  );
});
