import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { GuideHelper } from "@/components/ordilo/marketing/guide-helper";
import { departureInput, planDeparture } from "@/lib/schemas/departure";

const example = {
  closing: "16:30",
  handover: "10",
  buffer: "10",
  finish: "",
  route: { mode: "direct", travel: "40" },
};
const change = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("reserves time for the handover and buffer separately, including at midnight", () => {
  const plan = (closing: string) =>
    planDeparture(departureInput.parse({ ...example, closing }));
  expect(plan("16:30")).toEqual({
    kind: "ok",
    leave: "15:30",
    arrival: "16:10",
    atDoor: "16:20",
    margin: null,
  });
  expect(plan("01:00")).toMatchObject({ kind: "ok", leave: "00:00" });
  expect(plan("00:59")).toEqual({ kind: "previousDay" });
});
it("rejects invalid clock times and ambiguous durations", () => {
  for (const patch of [
    { closing: "24:00" },
    { finish: "15:70" },
    { buffer: "" },
    { buffer: "-10" },
    { handover: "2.5" },
    { handover: "1000" },
  ]) {
    expect(departureInput.safeParse({ ...example, ...patch }).success).toBe(
      false,
    );
  }
});
it("uses both walks and the scheduled trip, and flags shift conflicts", () => {
  render(<GuideHelper kind="departure" />);
  const result = screen.getByRole("status");
  expect(result).toHaveTextContent("15:30 Uhr");
  fireEvent.click(screen.getByRole("checkbox"));
  expect(result).toHaveTextContent("15:26 Uhr");
  expect(result).toHaveTextContent("16:06 Uhr");
  expect(screen.getByText(/Erinnere mich um 15:26/)).toBeVisible();
  expect(screen.getByRole("link", { name: /So funktioniert/ })).toHaveAttribute(
    "href",
    "/ratgeber/whatsapp-erinnerung-einstellen",
  );
  change(/Feierabend/, "1600");
  expect(result).toHaveTextContent("34 Minuten zu spät");
  expect(screen.queryByText(/Erinnere mich/)).toBeNull();
  change(/Feierabend/, "1526");
  expect(result).toHaveTextContent("direkt nach Feierabend");
  change(/Feierabend/, "1525");
  expect(result).toHaveTextContent("1 Minute.");
  fireEvent.click(screen.getByText("Zurücksetzen"));
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(screen.getByLabelText(/Feierabend/)).toHaveValue("");
  expect(screen.getByRole("status")).toHaveTextContent("15:30 Uhr");
});
it("checks the latest service, including the walk to the stop crossing midnight", () => {
  render(<GuideHelper kind="departure" />);
  fireEvent.click(screen.getByRole("checkbox"));
  const result = screen.getByRole("status");
  change(/Abfahrt laut/, "1538");
  expect(result).toHaveTextContent("15:30 Uhr");
  change(/Abfahrt laut/, "1539");
  expect(result).toHaveTextContent("1 Minute zu spät");
  expect(result).toHaveTextContent("spätestens 15:38 Uhr");
  expect(screen.queryByText(/Erinnere mich/)).toBeNull();
  change(/Abfahrt laut/, "0005");
  expect(result).toHaveTextContent("Vortag");
  change(/Abfahrt laut/, "");
  expect(screen.getByLabelText(/Abfahrt laut/)).toHaveAccessibleDescription(
    "Uhrzeit als HH:MM eingeben.",
  );
  expect(result).not.toHaveTextContent("Uhr");
  fireEvent.click(screen.getByRole("checkbox"));
  expect(result).toHaveTextContent("15:30 Uhr");
  change(/Gesamter Weg/, "-5");
  expect(screen.getByLabelText(/Gesamter Weg/)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(screen.queryByText(/Erinnere mich/)).toBeNull();
});
