import { fireEvent, render, within } from "@testing-library/react";
import { expect, it } from "vitest";
import GuidesPage from "@/app/ratgeber/page";
import GuidePage from "@/app/ratgeber/[slug]/page";
import { getGuide } from "../guides";

const slug = "familienkalender-organisieren";

it("finds the existing calendar for both daycare and after-school closures", () => {
  const { container } = render(<GuidesPage />);
  const library = within(container.querySelector<HTMLElement>("#artikel")!);
  for (const value of ["Kita Schließtage planen", "Hort Frühdienst"]) {
    fireEvent.change(library.getByRole("searchbox"), { target: { value } });
    expect(
      library.getByRole("link", { name: getGuide(slug)!.title }),
    ).toHaveAttribute("href", "/ratgeber/" + slug);
  }
});

it("keeps pending requests out of the confirmed coverage in the five-day example", async () => {
  const { container } = render(
    await GuidePage({ params: Promise.resolve({ slug }) }),
  );
  const rows = Array.from(
    container.querySelectorAll("#schliesswoche tbody tr"),
  );
  expect(rows).toHaveLength(5);
  const gaps = rows.map((row) => row.lastElementChild?.textContent);
  expect(gaps).toEqual([
    "nichts",
    "nichts",
    "6:30 bis 7:15 Uhr",
    "nichts",
    "14:10 bis 14:30 Uhr",
  ]);
  expect(container.querySelector("#nachhaken")).toHaveTextContent(
    /4\. Juni, 12 Uhr.*4\. August.*7:15 Uhr bestätigt/,
  );
  expect(
    container.querySelector('a[href="#schliesstage"]'),
  ).toBeInTheDocument();
  expect(
    getGuide("mental-load-alleinerziehend")?.sections.some((section) =>
      section.body.includes("/ratgeber/" + slug + "#schliesstage"),
    ),
  ).toBe(true);
});
