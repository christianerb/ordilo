import { fireEvent, render, within } from "@testing-library/react";
import { expect, it } from "vitest";
import GuidesPage from "@/app/ratgeber/page";
import GuidePage from "@/app/ratgeber/[slug]/page";
import { getGuide } from "../guides";

const slug = "familienrat-ablauf";

it("finds the council template by the family question and the school example", () => {
  const { container } = render(<GuidesPage />);
  const library = within(container.querySelector<HTMLElement>("#artikel")!);
  for (const value of ["Familienrat mit Kindern", "Turnbeutel"]) {
    fireEvent.change(library.getByRole("searchbox"), { target: { value } });
    expect(
      library.getByRole("link", { name: getGuide(slug)!.title }),
    ).toHaveAttribute("href", "/ratgeber/" + slug);
  }
});

it("connects the five school days to the review and the reusable agreement", async () => {
  const { container } = render(
    await GuidePage({ params: Promise.resolve({ slug }) }),
  );
  const rows = Array.from(container.querySelectorAll("#turnbeutel tbody tr"));
  expect(rows.map((row) => row.firstElementChild?.textContent)).toEqual([
    "Mo",
    "Di",
    "Mi",
    "Do",
    "Fr",
  ]);
  expect(rows[1].lastElementChild).toHaveTextContent("Kim fragt Jo");
  expect(rows[3].lastElementChild).toHaveTextContent("Jo prüft");
  for (const id of ["turnbeutel", "rueckblick", "vorlage"]) {
    expect(container.querySelector(`a[href="#${id}"]`)).toBeInTheDocument();
    expect(container.querySelector(`section#${id}`)).toBeInTheDocument();
  }
  expect(
    container.querySelector('#vorlage a[href="/ratgeber/mental-load-familie#helfer"]'),
  ).toBeInTheDocument();
});
