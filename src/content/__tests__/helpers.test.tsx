import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { GuideHelper } from "@/components/ordilo/marketing/guide-helper";
import { noticeDate } from "@/components/ordilo/marketing/document-helpers";

it("counts thinking rather than assigning a diagnosis and clears the answers", () => {
  render(<GuideHelper kind="mental" />);
  const click = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole("button", { name }));
  click("Offen");
  expect(screen.getByRole("status")).toHaveTextContent("1 von 8");
  click("Zurück");
  expect(screen.getByRole("button", { name: "Offen" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  click("Offen");
  for (let i = 1; i < 8; i++) click("Ich");
  expect(screen.getByRole("status")).toHaveTextContent("8 von 8");
  expect(screen.getByText(/Klärt zuerst „Elternpost/)).toBeVisible();
  click(/Elternpost .* ändern/);
  click("Geteilt");
  expect(screen.getByText(/Was würde dich bei „Termine/)).toBeVisible();
  expect(
    screen.getByRole("button", { name: /Elternpost .* ändern/ }),
  ).toHaveTextContent("Geteilt");
  fireEvent.click(screen.getByText("Zurücksetzen"));
  expect(screen.getByRole("status")).toHaveTextContent("0 von 8");
});
it("rotates the selected chores across the household", () => {
  render(<GuideHelper kind="cleaning" />);
  const initial = screen.getByRole("status").textContent;
  fireEvent.click(screen.getByText("Für nächste Woche tauschen"));
  expect(screen.getByRole("status").textContent).not.toEqual(initial);
  fireEvent.click(screen.getByLabelText("Bad putzen"));
  expect(screen.getByRole("status")).not.toHaveTextContent("Bad putzen");
});
it("includes the selected sections in the printable checklist", () => {
  render(<GuideHelper kind="emergency" />);
  fireEvent.click(screen.getByLabelText("Kinder"));
  expect(screen.getByText(/Abholberechtigte/)).toBeInTheDocument();
});
it("keeps long entries in the printable week", () => {
  render(<GuideHelper kind="week" />);
  fireEvent.change(screen.getByLabelText("Montag"), {
    target: { value: "Tasche zum Sport" },
  });
  expect(screen.getByText("Tasche zum Sport")).toHaveClass("print:block");
});
it("adds mixed billing cycles in cents and rejects negative input", () => {
  render(<GuideHelper kind="fees" />);
  fireEvent.change(screen.getByLabelText("Abo 1 in Euro"), {
    target: { value: "9,99" },
  });
  fireEvent.click(screen.getByText("Abo hinzufügen"));
  fireEvent.change(screen.getByLabelText("Abo 2 in Euro"), {
    target: { value: "24" },
  });
  fireEvent.change(screen.getByLabelText("Abbuchung 2"), {
    target: { value: "Jahr" },
  });
  expect(screen.getByRole("status")).toHaveTextContent("143,88 € pro Jahr");
  fireEvent.change(screen.getByLabelText("Abo 1 in Euro"), {
    target: { value: "-1" },
  });
  expect(screen.getByRole("status")).toHaveTextContent("positiven Betrag");
});
it("counts actual calendar days over leap days and DST", () => {
  expect(noticeDate("2028-03-01", "1")).toBe("29. Februar 2028");
  expect(noticeDate("2026-03-30", "2")).toBe("28. März 2026");
  expect(noticeDate("2026-02-29", "1")).toBeUndefined();
  expect(noticeDate("2026-03-31", "1.5")).toBeUndefined();
});
it("distinguishes retention guidance from obligations", () => {
  render(<GuideHelper kind="archive" />);
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "kontoauszug" },
  });
  expect(screen.getByRole("status")).toHaveTextContent("1 Treffer");
  expect(screen.getByText(/^Empfehlung/)).toBeInTheDocument();
});
it("explains examples without a public file upload", () => {
  const { container } = render(<GuideHelper kind="letter" />);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
  expect(screen.getByText(/Platz ist noch offen/)).toBeInTheDocument();
  expect(container.querySelector('input[type="file"]')).toBeNull();
});
