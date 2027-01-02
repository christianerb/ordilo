import { fireEvent, render, within } from "@testing-library/react";
import { expect, it } from "vitest";
import GuidesPage from "@/app/ratgeber/page";
import GuidePage from "@/app/ratgeber/[slug]/page";
import { getGuide } from "../guides";

const slug = "mental-load-alleinerziehend";

it("finds the evening pickup change in the existing single-parent guide", () => {
  const { container } = render(<GuidesPage />);
  const library = within(container.querySelector<HTMLElement>("#artikel")!);
  fireEvent.change(library.getByRole("searchbox"), {
    target: { value: "Alleinerziehend Kita Abholung" },
  });
  expect(library.getByRole("link", { name: getGuide(slug)!.title }))
    .toHaveAttribute("href", "/ratgeber/" + slug);
});

it("follows the shift guide to the decision, including a late reply and no backup", async () => {
  const origin = getGuide("wochenplanung-berufstaetige-eltern")!;
  const href = "/ratgeber/" + slug + "#abholung";
  expect(origin.sections.find(({ id }) => id === "allein")?.body).toContain(href);

  const { container } = render(await GuidePage({ params: Promise.resolve({ slug }) }));
  for (const id of ["abholung", "nachrichten", "entscheidung", "ohne-hilfe"]) {
    expect(container.querySelector(`a[href="#${id}"]`)).toBeInTheDocument();
    expect(container.querySelector(`section#${id}`)).toBeInTheDocument();
  }
  expect(container.querySelector("#abholung")).toHaveTextContent(/16:15 Uhr.*15:53 Uhr/);
  expect(container.querySelector("#nachrichten")).toHaveTextContent(/16:05 Uhr.*16:30 Uhr.*18:30 Uhr/);
  const decision = container.querySelector("#entscheidung")!;
  expect(decision).toHaveTextContent(/16:10 Uhr.*20 Minuten/);
  expect(decision).toHaveTextContent(/18:45 Uhr.*Du brauchst nicht zu kommen/);
  expect(decision.querySelector('a[href="#ohne-hilfe"]')).toBeInTheDocument();
  expect(container.querySelector("#ohne-hilfe")).toHaveTextContent(/15:50 Uhr.*16:02 Uhr.*13 Minuten/);
  const source = "https://www.kinderkinder.dguv.de/aufsichtspflicht/";
  expect(decision.querySelector(`a[href="${source}"]`)).toBeInTheDocument();
  expect(getGuide(slug)!.sources.some(({ url }) => url === source)).toBe(true);
});
