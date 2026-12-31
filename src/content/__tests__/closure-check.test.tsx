import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { GuideHelper } from "@/components/ordilo/marketing/guide-helper";
import { checkClosure, type Offer } from "@/lib/schemas/closure-check";

const offer = (from: string, until: string, confirmed = true) => ({
  from,
  until,
  confirmed,
});
const need = { from: "0630", until: "14:30" };
const check = (...offers: Offer[]) =>
  checkClosure({ free: false, need, offers });

it("counts only confirmed times and clips both ends to the time away", () => {
  expect(
    check(offer("0715", "1445"), offer("0620", "0715", false)),
  ).toMatchObject({
    missing: 45,
    gaps: [{ from: "06:30", until: "07:15" }],
  });
  expect(
    check(offer("0615", "1410"), offer("1410", "1445", false)),
  ).toMatchObject({ missing: 20 });
  expect(check(offer("1410", "1445"), offer("0615", "1410"))).toMatchObject({
    missing: 0,
    gaps: [],
  });
  expect(check(offer("0600", "0630"), offer("1430", "1700"))).toMatchObject({
    missing: 480,
  });
});

it("keeps separate gaps and merges overlap without counting minutes twice", () => {
  expect(check(offer("1100", "1300"), offer("7:00", "1000"))).toMatchObject({
    missing: 180,
    gaps: [
      { from: "06:30", until: "07:00" },
      { from: "10:00", until: "11:00" },
      { from: "13:00", until: "14:30" },
    ],
  });
  expect(check(offer("0700", "1400"), offer("0800", "0900"))).toMatchObject({
    missing: 60,
  });
  expect(check(offer("0659", "1315"), offer("1100", "1500"))).toMatchObject({
    missing: 29,
  });
});

it("distinguishes a day off from an empty day or incomplete times", () => {
  const day = { free: false, need: { from: "", until: "" }, offers: [] };
  expect(checkClosure(day).state).toBe("blank");
  expect(checkClosure({ ...day, free: true }).state).toBe("free");
  expect(
    checkClosure({ ...day, need: { from: "2130", until: "0430" } }),
  ).toEqual({ state: "invalid", field: 0 });
  for (const end of ["", "24:00", "1260", "0800", "07:59"]) {
    expect(check(offer("0600", "1500"), offer("0800", end))).toEqual({
      state: "invalid",
      field: 2,
    });
  }
});

it("preserves a separate week, invalidates a changed promise and resets both plans", () => {
  render(<GuideHelper kind="closure" />);
  const click = (name: RegExp) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const result = () => screen.getByRole("status");
  fill("Abfahrt", "0800");
  fill("Rückkehr", "1000");
  fill("Von · Betreuungszeit 1", "0800");
  fill("Bis · Betreuungszeit 1", "1000");
  expect(result()).toHaveTextContent("120 Min. offen");
  const box = () => screen.getByLabelText("Betreuungszeit 1 fest zugesagt");
  fireEvent.click(box());
  expect(result()).toHaveTextContent("Die ganze Zeit ist abgedeckt");
  fill("Bis · Betreuungszeit 1", "1045");
  expect(box()).not.toBeChecked();
  expect(result()).toHaveTextContent("120 Min. offen");
  click(/^Sams Woche$/);
  expect(result()).toHaveTextContent("Offen · 06:30 bis 07:15 Uhr");
  click(/^Freitag, 20 Min/);
  fireEvent.click(screen.getByLabelText("Betreuungszeit 2 fest zugesagt"));
  expect(result()).toHaveTextContent("Die ganze Zeit ist abgedeckt");
  expect(
    screen.getByRole("button", { name: /Mittwoch, 45 Min/ }),
  ).toBeInTheDocument();
  click(/^Meine Woche$/);
  expect(screen.getByLabelText("Abfahrt")).toHaveValue("0800");
  expect(result()).toHaveTextContent("120 Min. offen");
  click(/Zurücksetzen/);
  expect(screen.getByLabelText("Abfahrt")).toHaveValue("");
  click(/^Sams Woche$/);
  expect(
    screen.getByRole("button", { name: /Freitag, 20 Min/ }),
  ).toBeInTheDocument();
});
