import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GuideHelper } from "@/components/ordilo/marketing/guide-helper";
import { checkSchoolDay } from "@/lib/schemas/school-check";
import { goalTemplate } from "@/lib/agent/goal-templates";
import { caseCommand } from "@/lib/agent/cases";
import { getGuide } from "../guides";

const day = {
  end: "11:30",
  lunch: "12:15",
  pickup: "15:00",
  care: false,
  person: false,
  allowed: false,
};
const status = () => screen.getByRole("status");
const click = (name: RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("does not infer supervision from lunch or from an agreed pickup", () => {
  for (const lunch of ["", "1130", "12:15"]) {
    const result = checkSchoolDay("Dienstag", {
      ...day,
      lunch,
      person: true,
      allowed: true,
    });
    expect(result.missing).toEqual(["Betreuung"]);
    expect(result.question).toContain("Wer übernimmt");
  }
  expect(checkSchoolDay("Dienstag", day).interval).toBe(45);
  expect(checkSchoolDay("Dienstag", { ...day, lunch: "1131" }).interval).toBe(
    1,
  );
  expect(
    checkSchoolDay("Montag", { ...day, end: "9:05", pickup: "0905", lunch: "" })
      .missing,
  ).toEqual(["Abholperson", "Abholerlaubnis"]);
});

it("rejects broken time ranges without producing text to copy", () => {
  for (const invalid of [
    { end: "115" },
    { end: "10:6" },
    { lunch: "13:60" },
    { pickup: "24:00" },
    { lunch: "11:00" },
    { lunch: "16:00" },
    { pickup: "1030" },
  ]) {
    const result = checkSchoolDay("Mittwoch", { ...day, ...invalid });
    expect(result.error).toBeTruthy();
    expect(result.question).toBeUndefined();
  }
});

it("keeps approvals independent across days and reopens them after a time change", () => {
  render(<GuideHelper kind="school" />);
  expect(status()).toHaveTextContent("45 Minuten");
  const [care, person, allowed] = screen.getAllByRole("checkbox");
  fireEvent.click(care);
  expect(screen.getByText(/Kannst du am Dienstag/)).toBeVisible();
  fireEvent.click(person);
  expect(screen.getByText(/Wie gebe ich für Dienstag/)).toBeVisible();
  fireEvent.click(allowed);
  expect(status()).toHaveTextContent("nach deinen Angaben geklärt");
  expect(screen.queryByText("Frage kopieren")).toBeNull();
  click(/^Montag/);
  expect(screen.getByLabelText("Schulschluss")).toHaveValue("");
  change("Schulschluss", "1200");
  change("Abholung", "1200");
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  expect(screen.getByText(/Kannst du am Montag um 12:00/)).toBeVisible();
  click(/^Dienstag, geklärt/);
  fireEvent.click(screen.getByLabelText(/Die Abholperson/));
  expect(screen.getByLabelText(/Mit Schule/)).not.toBeChecked();
  change("Abholung", "1510");
  expect(screen.getByLabelText(/Die Betreuung/)).not.toBeChecked();
  change("Schulschluss", "1520");
  expect(status()).toHaveTextContent("vor Schulschluss");
  expect(screen.queryByText("Frage kopieren")).toBeNull();
  click(/Zurücksetzen/);
  expect(screen.getByLabelText("Schulschluss")).toHaveValue("11:30");
  click(/^Montag/);
  expect(screen.getByLabelText("Schulschluss")).toHaveValue("");
});

it("copies only on request and clears the feedback when the question changes", async () => {
  const writeText = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error());
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<GuideHelper kind="school" />);
  expect(writeText).not.toHaveBeenCalled();
  click(/Frage kopieren/);
  expect(await screen.findByText(/Kopiert\./)).toBeVisible();
  expect(writeText).toHaveBeenCalledWith(
    expect.stringContaining("Am Dienstag endet der Unterricht um 11:30 Uhr"),
  );
  fireEvent.click(screen.getByLabelText(/Die Betreuung/));
  expect(screen.queryByText(/Kopiert\./)).toBeNull();
  click(/Frage kopieren/);
  expect(await screen.findByText(/von Hand/)).toBeVisible();
  click(/Zurücksetzen/);
  click(/Beispielzeiten löschen/);
  expect(screen.queryByText("Frage kopieren")).toBeNull();
  expect(writeText).toHaveBeenCalledTimes(2);
});

it("links to a real preview command that does not import a template", () => {
  render(<GuideHelper kind="school" />);
  const href = screen
    .getByRole("link", { name: /Vorlage „Einschulung“/ })
    .getAttribute("href");
  const section = getGuide("schulanfang-checkliste")!.sections.find(
    (s) => "#" + s.id === href,
  );
  const command = section?.body.match(/„(Ziel 1 Vorlage [^“]+)“/)?.[1];
  expect(caseCommand(command ?? "")).toMatchObject({
    action: "template",
    name: "Einschulung",
    apply: false,
  });
  expect(goalTemplate("Einschulung")?.[1]).toContain(
    "Nachmittagsbetreuung und Mittagessen organisieren",
  );
});
