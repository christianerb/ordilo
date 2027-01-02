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
it("links each tool once to its canonical guide", () => {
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
  }
  index.unmount();
});

it.each(Object.entries(helpers))(
  "renders the advertised %s worksheet in its guide",
  async (kind, label) => {
    const { slug } = guides.find((guide) => guide.helper === kind)!;
    const page = render(await GuidePage({ params: Promise.resolve({ slug }) }));
    expect(page.container.querySelector("section#helfer")).toHaveAccessibleName(
      label,
    );
    page.unmount();
  },
);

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
  fireEvent.change(search, { target: { value: "zzzz9876" } });
  expect(library.getByRole("status")).toHaveTextContent("Kein Treffer");
  fireEvent.change(search, { target: { value: "" } });
  expect(library.getAllByRole("article")).toHaveLength(guides.length);
});

it("finds the school handover in the magazine and from the parents' letter", async () => {
  const slug = "schulanfang-checkliste";
  const index = render(<GuidesPage />);
  const articles = within(
    index.container.querySelector<HTMLElement>("#artikel")!,
  );
  fireEvent.change(articles.getByRole("searchbox"), {
    target: { value: "Schulstart Abholerlaubnis" },
  });
  expect(
    articles.getByRole("link", { name: getGuide(slug)!.title }),
  ).toHaveAttribute("href", "/ratgeber/" + slug);
  index.unmount();

  const letter = render(
    await GuidePage({
      params: Promise.resolve({ slug: "kita-schulbriefe-organisieren" }),
    }),
  );
  const target = letter.container.querySelector(
    '#vier-fragen a[href$="#betreuung"]',
  );
  expect(target).toHaveAttribute("href", "/ratgeber/" + slug + "#betreuung");
  letter.unmount();

  const { container } = render(
    await GuidePage({ params: Promise.resolve({ slug }) }),
  );
  const handover = container.querySelector("#betreuung")!;
  expect(handover).toHaveTextContent(/11:30 Uhr.*12:15 Uhr.*45 Minuten/);
  expect(handover).toHaveTextContent("Wenn die Antwort fehlt");
  expect(container.querySelector("#ruecklaufzettel")).toHaveTextContent(
    "Frühdienst",
  );
  const graph = JSON.parse(
    container.querySelector('script[type="application/ld+json"]')!.textContent!,
  );
  const posting = graph["@graph"].find(
    (node: { "@type": string }) => node["@type"] === "BlogPosting",
  );
  expect(posting.abstract).toBe(getGuide(slug)!.answer);
  const sources = handover.querySelectorAll('a[href^="https://"]');
  expect(sources).toHaveLength(2);
  for (const link of sources)
    expect(posting.citation).toContain(link.getAttribute("href"));
});

it.each([
  ["familienrat-ablauf", "familienrat", "Unser Familienrat in 15 Minuten"],
  ["familienkalender-organisieren", "schliesstage", "Fünf Schließtage planen"],
  ["schulanfang-checkliste", "schulstart", "Unser Schulstart"],
  ["notfallordner-familie", "grosseltern", "Abholplan für Oma und Opa"],
])(
  "offers the same two-page worksheet on the index, in %s and in its metadata",
  async (slug, file, title) => {
    const path = "/ratgeber/vorlagen/" + file + ".pdf";
    const index = render(<GuidesPage />);
    const downloads = index.container.querySelector("#vorlagen")!;
    expect(downloads).toHaveTextContent(printables.length + " Vorlagen");
    expect(downloads.querySelectorAll("a[download]")).toHaveLength(
      printables.length,
    );
    expect(
      downloads.querySelector(`a[download][href="${path}"]`),
    ).toHaveTextContent(title);
    index.unmount();

    const { container } = render(
      await GuidePage({
        params: Promise.resolve({ slug }),
      }),
    );
    expect(
      container.querySelector(`article a[download][href="${path}"]`),
    ).toHaveTextContent("2 Seiten");
    const data = JSON.parse(
      container.querySelector('script[type="application/ld+json"]')!
        .textContent!,
    );
    expect(data["@graph"]).toContainEqual(
      expect.objectContaining({
        "@type": "BlogPosting",
        hasPart: expect.objectContaining({
          url: "https://ordilo.de" + path,
          encodingFormat: "application/pdf",
          name: title,
        }),
      }),
    );
  },
);

it("finds the grandparents' handover in the existing emergency guide and links straight to the shift example", async () => {
  const slug = "notfallordner-familie";
  const index = render(<GuidesPage />);
  const articles = within(
    index.container.querySelector<HTMLElement>("#artikel")!,
  );
  for (const value of ["Großeltern Kita Abholung", "Zeitcheck Schicht"]) {
    fireEvent.change(articles.getByRole("searchbox"), { target: { value } });
    expect(
      articles.getByRole("link", { name: getGuide(slug)!.title }),
    ).toHaveAttribute("href", "/ratgeber/" + slug);
  }
  index.unmount();

  const origin = render(
    await GuidePage({
      params: Promise.resolve({ slug: "mental-load-alleinerziehend" }),
    }),
  );
  const href = origin.container.querySelector("#bitte a")?.getAttribute("href");
  expect(href).toBe("/ratgeber/" + slug + "#ausnahme");
  origin.unmount();

  const { container } = render(
    await GuidePage({ params: Promise.resolve({ slug }) }),
  );
  const example = container.querySelector("section#ausnahme")!;
  expect(example).toHaveTextContent(/16:45 Uhr.*30 Minuten.*17:15 Uhr/);
  expect(example).toHaveTextContent(/Nur am 19. Januar.*26. Januar/);
  expect(example).toHaveTextContent("Wenn die Zusage fehlt");
  expect(
    container.querySelector('#aktuell a[href="#helfer"]'),
  ).toBeInTheDocument();
  expect(container.querySelector("#helfer")).toHaveAccessibleName(
    helpers.emergency,
  );

  const sources = container.querySelectorAll(
    '#grosseltern a[href^="https://"]',
  );
  expect(sources).toHaveLength(2);
  const metadata = JSON.parse(
    container.querySelector('script[type="application/ld+json"]')!.textContent!,
  );
  const posting = metadata["@graph"].find(
    (node: { "@type": string }) => node["@type"] === "BlogPosting",
  );
  for (const link of sources)
    expect(posting.citation).toContain(link.getAttribute("href"));
});
