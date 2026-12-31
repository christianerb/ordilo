import { afterEach, expect, it } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import GuidePage from "@/app/ratgeber/[slug]/page";
import { HandoverCheck } from "@/components/ordilo/marketing/handover-check";
import { checkHandover } from "@/lib/schemas/handover-check";
import { getGuide } from "../guides";

const plan = {
  shift: "1645",
  travel: "30",
  care: "17:00",
  from: "16:50",
  until: "1730",
  confirmed: false,
};

afterEach(cleanup);

it.each([
  ["0", -15],
  ["14", -1],
  ["15", 0],
  ["16", 1],
  ["30", 15],
] as const)(
  "compares a journey of %s minutes with the end of care",
  (travel, gap) => {
    expect(checkHandover({ ...plan, travel }).gap).toBe(gap);
  },
);

it("keeps every unconfirmed minute open, including both sides of a partial confirmation", () => {
  const confirmed = { ...plan, confirmed: true };
  expect(checkHandover(plan).open).toEqual([[1020, 1035]]);
  expect(checkHandover(confirmed)).toMatchObject({
    open: [],
    buffer: 15,
    handover: 10,
  });
  expect(
    checkHandover({ ...confirmed, from: "1700", until: "17:15" }),
  ).toMatchObject({ open: [], buffer: 0, handover: 0 });
  expect(
    checkHandover({ ...confirmed, from: "1705", until: "1710" }).open,
  ).toEqual([
    [1020, 1025],
    [1030, 1035],
  ]);
  expect(checkHandover({ ...confirmed, until: "17:00" }).open).toEqual([
    [1020, 1035],
  ]);
  expect(checkHandover({ ...confirmed, from: "17:15" }).open).toEqual([
    [1020, 1035],
  ]);
});

it("rejects wrong or overnight times instead of silently wrapping them", () => {
  for (const changes of [
    { shift: "23:30" },
    { shift: "24:15" },
    { care: "17:60" },
    { travel: "" },
    { travel: "-1" },
    { travel: "2.5" },
  ]) {
    const result = checkHandover({ ...plan, ...changes });
    expect(result.error).toBeTruthy();
    expect(result.arrival).toBeUndefined();
  }
  for (const from of ["", "17:61", "1730", "19:00"]) {
    const result = checkHandover({ ...plan, from, confirmed: true });
    expect(result.error).toBeTruthy();
    expect(result.open).toEqual([[1020, 1035]]);
  }
});

it("reopens the whole gap after a time change and never carries over a sample confirmation", () => {
  render(<HandoverCheck />);
  const status = screen.getByRole("status");
  const confirm = screen.getByRole("checkbox");
  expect(status).toHaveTextContent("15 Minuten offen");
  fireEvent.click(confirm);
  expect(status).toHaveTextContent("15 Minuten Reserve");
  const start = screen.getByLabelText("Vertretung von");
  fireEvent.change(start, { target: { value: "1705" } });
  fireEvent.blur(start);
  expect(start).toHaveValue("17:05");
  expect(confirm).not.toBeChecked();
  expect(status).toHaveTextContent("15 Minuten offen");
  fireEvent.click(confirm);
  expect(status).toHaveTextContent("5 Minuten offen");
  expect(status).toHaveTextContent("von 17:00 bis 17:05 Uhr");
  fireEvent.change(screen.getByLabelText("Weg in Minuten"), {
    target: { value: "15" },
  });
  expect(status).toHaveTextContent("ohne Puffer");
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.change(screen.getByLabelText("Weg in Minuten"), {
    target: { value: "16" },
  });
  expect(screen.getByRole("checkbox")).toBeDisabled();
  expect(status).toHaveTextContent("1 Minute offen");
  fireEvent.click(screen.getByText("Zeiten löschen"));
  expect(screen.getByLabelText("Schichtende")).toHaveValue("");
  fireEvent.click(screen.getByText("Beispiel laden"));
  expect(screen.getByRole("checkbox")).not.toBeChecked();
});

it("keeps the worksheet, the emergency folder and the reminder instructions reachable", async () => {
  const { container } = render(
    await GuidePage({
      params: Promise.resolve({ slug: "notfallordner-familie" }),
    }),
  );
  const section = container.querySelector<HTMLElement>("#zeitcheck")!;
  expect(within(section).getByRole("status")).toHaveTextContent("17:15");
  expect(
    container.querySelector('#ausnahme a[href="#zeitcheck"]'),
  ).toBeInTheDocument();
  expect(container.querySelector("#helfer")).toHaveAccessibleName(
    "Notfallmappe zum Ausdrucken",
  );
  expect(
    container.querySelector(
      'a[download][href="/ratgeber/vorlagen/grosseltern.pdf"]',
    ),
  ).toBeInTheDocument();
  const slug = "whatsapp-erinnerung-einstellen";
  expect(
    container.querySelector(
      '#ausnahme a[href="/ratgeber/' + slug + '#beispiele"]',
    ),
  ).toBeInTheDocument();
  expect(getGuide(slug)?.sections.some(({ id }) => id === "beispiele")).toBe(
    true,
  );
});
