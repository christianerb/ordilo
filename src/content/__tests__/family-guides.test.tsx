import { render, within, fireEvent } from "@testing-library/react";
import { expect, it } from "vitest";
import GuidesPage from "@/app/ratgeber/page";
import GuidePage from "@/app/ratgeber/[slug]/page";
import { familyGuides } from "../family-guides";
import { guides, getGuide } from "../guides";
import { helpers } from "../helpers";
import { printables } from "../printables";

it("connects each new topic to existing guides and resolves body links", () => {
  for (const article of familyGuides) {
    expect(getGuide(article.slug)).toBe(article);
    expect(article.sources.length).toBeGreaterThan(0);
    expect(article.description.length, article.slug).toBeLessThanOrEqual(170);
    expect(
      guides.some(
        (origin) =>
          !familyGuides.includes(origin) &&
          origin.related.includes(article.slug),
      ),
      article.slug,
    ).toBe(true);
    for (const { body } of article.sections) {
      for (const [, slug, anchor] of body.matchAll(
        /\]\(\/ratgeber\/([\w-]+)(?:#([\w-]+))?\)/g,
      )) {
        const target = getGuide(slug);
        expect(target, slug).toBeDefined();
        if (anchor === "helfer") expect(target?.helper, slug).toBeDefined();
      }
    }
  }
});
it("links each tool once to its canonical guide and renders the advertised worksheet", async () => {
  const index = render(<GuidesPage />);
  for (const [kind, label] of Object.entries(helpers)) {
    const matches = guides.filter((guide) => guide.helper === kind);
    expect(matches).toHaveLength(1);
    const { slug } = matches[0];
    const cardTitle =
      kind === "archive"
        ? "Was muss bleiben?"
        : kind === "notice"
          ? "Wann kündigen?"
          : label;
    expect(
      within(index.container.querySelector<HTMLElement>("#helfer")!).getByRole(
        "link",
        { name: cardTitle === label ? label : cardTitle + " · " + label },
      ),
    ).toHaveAttribute("href", "/ratgeber/" + slug + "#helfer");
    const page = render(await GuidePage({ params: Promise.resolve({ slug }) }));
    expect(page.container.querySelector("section#helfer")).toHaveAccessibleName(
      label,
    );
    page.unmount();
  }
  index.unmount();
});

it("keeps all guides available until a reader filters by topic", () => {
  const page = render(<GuidesPage />);
  const library = within(
    page.container.querySelector<HTMLElement>("#artikel")!,
  );
  const search = library.getByRole("searchbox");
  expect(library.getAllByRole("article")).toHaveLength(guides.length);
  fireEvent.change(search, { target: { value: "LOAD mental" } });
  expect(library.getAllByRole("article").length).toBeLessThan(guides.length);
  expect(
    library.getByRole("link", { name: getGuide("mental-load-familie")!.title }),
  ).toBeInTheDocument();
  fireEvent.change(search, { target: { value: "Kita geschlossen" } });
  expect(
    library.getByRole("link", {
      name: getGuide("mental-load-alleinerziehend")!.title,
    }),
  ).toHaveAttribute("href", "/ratgeber/mental-load-alleinerziehend");
  fireEvent.change(search, { target: { value: "zzzz9876" } });
  expect(library.getByRole("status")).toHaveTextContent("Kein Treffer");
  fireEvent.change(search, { target: { value: "" } });
  expect(library.getAllByRole("article")).toHaveLength(guides.length);
});

it("links the daycare notice to the single-parent guide and cites the same advice in JSON-LD", async () => {
  const slug = "mental-load-alleinerziehend";
  const guide = getGuide(slug)!;
  const notices = render(
    await GuidePage({
      params: Promise.resolve({ slug: "kita-schulbriefe-organisieren" }),
    }),
  );
  const link = within(notices.container).getByRole("link", {
    name: "Ablauf bei kurzfristigem Kita-Ausfall",
  });
  expect(link).toHaveAttribute("href", "/ratgeber/" + slug + "#kita-ausfall");
  notices.unmount();

  const page = render(await GuidePage({ params: Promise.resolve({ slug }) }));
  const article = page.container.querySelector("article")!;
  expect(article.querySelectorAll("#kita-ausfall")).toHaveLength(1);
  expect(article.querySelector("#kita-ausfall")).toHaveTextContent("7:20 Uhr");
  expect(article.querySelector("#nachrichten")).toHaveTextContent("10:40 Uhr");
  expect(article.querySelector("#ganzer-tag")).toHaveTextContent("10:40 Uhr");
  const url = "https://www.gesetze-im-internet.de/sgb_8/__24.html";
  expect(article.querySelector('a[href="' + url + '"]')).not.toBeNull();
  const graph = JSON.parse(
    page.container.querySelector('script[type="application/ld+json"]')!
      .textContent!,
  );
  expect(graph["@graph"]).toContainEqual(
    expect.objectContaining({
      "@type": "BlogPosting",
      abstract: guide.answer,
      citation: expect.arrayContaining([url]),
    }),
  );
});

it("offers the same daycare worksheet in the magazine, the guide and its metadata", async () => {
  const href = "/ratgeber/vorlagen/kita-ausfall.pdf";
  const index = render(<GuidesPage />);
  const downloads = index.container.querySelector<HTMLElement>("#vorlagen")!;
  expect(downloads).toHaveTextContent(`${printables.length} Vorlagen`);
  const card = within(downloads).getByRole("link", {
    name: /PDF herunterladen · 2 Seiten Kita geschlossen/,
  });
  expect(card).toHaveAttribute("download");
  expect(card).toHaveAttribute("href", href);
  index.unmount();

  const page = render(
    await GuidePage({
      params: Promise.resolve({ slug: "mental-load-alleinerziehend" }),
    }),
  );
  const download = within(page.container).getByRole("link", {
    name: /PDF herunterladen · 2 Seiten/,
  });
  expect(download).toHaveAttribute("download");
  expect(download).toHaveAttribute("href", href);
  const graph = JSON.parse(
    page.container.querySelector('script[type="application/ld+json"]')!
      .textContent!,
  );
  expect(graph["@graph"]).toContainEqual(
    expect.objectContaining({
      "@type": "BlogPosting",
      hasPart: expect.objectContaining({
        encodingFormat: "application/pdf",
        url: "https://ordilo.de" + href,
      }),
    }),
  );
});
