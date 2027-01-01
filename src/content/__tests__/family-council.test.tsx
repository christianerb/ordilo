import { fireEvent, render, within } from "@testing-library/react";
import { expect, it } from "vitest";
import GuidesPage from "@/app/ratgeber/page";
import GuidePage from "@/app/ratgeber/[slug]/page";
import { GuideHelper } from "@/components/ordilo/marketing/guide-helper";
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

function council() {
  const page = render(<GuideHelper kind="council" />);
  const button = (name: string) => page.getByRole("button", { name });
  const choose = (name: string) => fireEvent.click(button(name));
  const answer = (question: RegExp, name: string) => {
    const group = page.getByRole("group", { name: question });
    fireEvent.click(within(group).getByRole("button", { name }));
  };
  return { page, button, choose, answer, result: () => page.getByRole("status") };
}

it("keeps a request for help separate from silently checking and from both examples", () => {
  const { button, choose, answer, result } = council();
  choose("Von selbst");
  answer(/im Kopf/, "Nein");
  expect(result()).not.toHaveTextContent("Für eure nächste Abmachung");
  answer(/Hilfe gebeten/, "Ja");
  expect(result()).toHaveTextContent("was schon allein gelang");
  expect(result()).toHaveTextContent("nicht nachprüfen");
  choose("Dienstag");
  expect(result()).toHaveTextContent("Kim musste den Anfang machen");
  expect(result()).not.toHaveTextContent("was schon allein gelang");
  choose("Donnerstag");
  expect(result()).toHaveTextContent("Knoten");
  expect(result()).not.toHaveTextContent("Kim musste den Anfang machen");
  choose("Unser Fall");
  expect(button("Von selbst")).toHaveAttribute("aria-pressed", "true");
  expect(result()).toHaveTextContent("was schon allein gelang");
  answer(/im Kopf/, "Ja");
  expect(result()).toHaveTextContent("stilles Nachprüfen");
  expect(result()).not.toHaveTextContent("nicht nachprüfen");
});

it("distinguishes a skipped occasion from a missed start and clears stale answers", () => {
  const { page, choose, answer, result } = council();
  choose("Nicht angefangen");
  answer(/im Kopf/, "Unklar");
  answer(/Hilfe gebeten/, "Unklar");
  expect(result()).toHaveTextContent("ersten Handgriff");
  expect(result()).toHaveTextContent("Lasst offen");
  choose("Kein Anlass");
  expect(result()).toHaveTextContent("nächsten passenden Anlass");
  expect(page.queryByRole("group", { name: /Hilfe gebeten/ })).toBeNull();
  choose("Bild oder Routine");
  expect(result()).not.toHaveTextContent("Für eure nächste Abmachung");
  answer(/im Kopf/, "Ja");
  answer(/Hilfe gebeten/, "Nein");
  expect(result()).toHaveTextContent("Behaltet den Hinweis");
  choose("Jemand erinnerte");
  expect(result()).toHaveTextContent("Beim Abräumen");
  choose("Donnerstag");
  choose("Zurücksetzen");
  expect(result()).toHaveTextContent("Wählt zuerst");
  expect(page.getAllByRole("button", { pressed: true })).toHaveLength(1);
  expect(page.getByText(/Anleitung zur Erinnerung/)).toHaveAttribute(
    "href",
    "/ratgeber/whatsapp-erinnerung-einstellen#beispiele",
  );
});
