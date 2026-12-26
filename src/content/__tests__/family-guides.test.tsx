import { render, within } from "@testing-library/react";
import { expect, it } from "vitest";
import GuidesPage from "@/app/ratgeber/page";
import GuidePage from "@/app/ratgeber/[slug]/page";
import { familyGuides } from "../family-guides";
import { guides, getGuide } from "../guides";
import { helpers } from "../helpers";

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
    expect(
      within(index.container.querySelector<HTMLElement>("#helfer")!).getByRole(
        "link",
        { name: label },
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
