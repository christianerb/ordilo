import { GuideHelper } from "@/components/ordilo/marketing/guide-helper";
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

it("offers the same three-page workbook in the library, article and metadata", async () => {
  const path = "/ratgeber/vorlagen/elternbriefe.pdf";
  const index = render(<GuidesPage />);
  const selector = `a[download][href="${path}"]`;
  const links = index.container.querySelectorAll("#vorlagen " + selector);
  expect(links).toHaveLength(1);
  expect(links[0]).toHaveTextContent("Elternpost aus Kita und Schule");
  index.unmount();

  const { container } = render(
    await GuidePage({ params: Promise.resolve({ slug }) }),
  );
  expect(container.querySelector("article " + selector)).toHaveTextContent(
    "3 Seiten",
  );
  const data = JSON.parse(
    container.querySelector('script[type="application/ld+json"]')!.textContent!,
  );
  expect(data["@graph"]).toContainEqual(
    expect.objectContaining({
      "@type": "BlogPosting",
      hasPart: expect.objectContaining({
        url: "https://ordilo.de" + path,
        encodingFormat: "application/pdf",
      }),
    }),
  );
});

function setupCheck() {
  const view = render(<GuideHelper kind="mail" />);
  return {
    ...view,
    mode: (name: string) => fireEvent.click(view.getByRole("button", { name })),
    box: (name: RegExp) => view.getByRole("checkbox", { name }),
    status: view.getByRole("status"),
  };
}

it("keeps the parent's checklist separate from all three example letters", () => {
  const { mode, box, status, container } = setupCheck();
  expect(
    container.querySelector("textarea, input:not([type=checkbox])"),
  ).toBeNull();
  fireEvent.click(box(/^Antwort geben/));
  fireEvent.click(box(/^Empfang bestätigen/));
  fireEvent.click(box(/^Den Erhalt/));
  expect(status).toHaveTextContent("1 von 2 offen");
  expect(box(/^Die Antwort/)).not.toBeChecked();

  mode("Lesefest");
  expect(status).toHaveTextContent("2 von 2 offen");
  fireEvent.click(box(/19. Januar 2027, 18 Uhr/));
  mode("Bauernhof");
  expect(box(/8:30 Uhr durch 8:10 Uhr/)).not.toBeChecked();
  expect(box(/7:45 Uhr/)).toBeVisible();
  mode("Klassenfahrt");
  expect(box(/Original bis Freitag, 22. Januar/)).toBeVisible();
  expect(box(/25. Januar.*keine Zahlungsfrist/)).toBeVisible();
  expect(status).toHaveTextContent("3 von 3 offen");
  mode("Lesefest");
  expect(box(/19. Januar/)).toBeChecked();
  mode("Mein Brief");
  expect(box(/^Den Erhalt/)).toBeChecked();
  expect(box(/^Die Antwort/)).not.toBeChecked();
});

it("forgets removed steps, supports undo and resets every letter", () => {
  const { mode, box, status } = setupCheck();
  fireEvent.click(box(/Unterschrift abgeben/));
  fireEvent.click(box(/Offene Fragen/));
  expect(status).toHaveTextContent("Alle ausgewählten Schritte abgehakt");
  fireEvent.click(box(/Offene Fragen/));
  expect(status).toHaveTextContent("1 von 1 offen");
  fireEvent.click(box(/Offene Fragen/));
  fireEvent.click(box(/Unterschrift abgeben/));
  fireEvent.click(box(/Unterschrift abgeben/));
  expect(box(/Offene Fragen/)).not.toBeChecked();
  mode("Klassenfahrt");
  fireEvent.click(box(/Original bis Freitag/));
  mode("Zurücksetzen");
  expect(box(/Unterschrift abgeben/)).not.toBeChecked();
  mode("Klassenfahrt");
  expect(box(/Original bis Freitag/)).not.toBeChecked();
});
