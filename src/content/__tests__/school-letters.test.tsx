import { fireEvent, render, within } from "@testing-library/react";
import { expect, it } from "vitest";
import GuidesPage from "@/app/ratgeber/page";
import GuidePage from "@/app/ratgeber/[slug]/page";
import { getGuide } from "../guides";

const slug = "kita-schulbriefe-organisieren";

it("finds the same guide for a reply or a sample school letter", () => {
  const { container } = render(<GuidesPage />);
  const library = within(container.querySelector<HTMLElement>("#artikel")!);
  for (const value of ["Elternbrief Rückmeldung", "Musterbrief Kita"]) {
    fireEvent.change(library.getByRole("searchbox"), { target: { value } });
    expect(
      library.getByRole("link", { name: getGuide(slug)!.title }),
    ).toHaveAttribute("href", "/ratgeber/" + slug);
  }
});

it("links the exercise to its solutions and keeps payment separate from the return deadline", async () => {
  const { container } = render(
    await GuidePage({ params: Promise.resolve({ slug }) }),
  );
  const letters = container.querySelector("#musterbriefe")!;
  expect(letters.querySelectorAll("strong")).toHaveLength(3);
  expect(letters.querySelector("a")).toHaveAttribute(
    "href",
    "/ratgeber/" + slug + "#loesungen",
  );
  const solutions = container.querySelector("#loesungen");
  expect(solutions).toHaveTextContent(/Dienstag um 18 Uhr.*Wir kommen nicht/);
  expect(solutions).toHaveTextContent(/8:30 Uhr durch 8:10 Uhr/);
  expect(solutions).toHaveTextContent(/Original.*Freitag.*überweisen/);
  expect(container.querySelector("#beispiel")).toHaveTextContent(
    /22. Januar.*25. Januar.*Zahlungsfrist ist noch offen/,
  );
});
