import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { LandingPage } from "../landing-page";
import { APP_STORE_URL } from "@/lib/marketing";

describe("LandingPage", () => {
  it("offers the live iPhone app and keeps the browser entry available", () => {
    render(<LandingPage />);

    const cta = screen.getByTestId("landing-cta-hero");
    expect(cta.textContent).toContain("WhatsApp einrichten");
    expect(cta.getAttribute("href")).toBe("#verbinden");
    expect(
      screen
        .getByRole("link", { name: "Kostenlos im App Store laden" })
        .getAttribute("href"),
    ).toBe(APP_STORE_URL);
    expect(
      screen
        .getByRole("link", { name: "Im Browser starten" })
        .getAttribute("href"),
    ).toMatch(/^\/login(\?|$)/);
  });

  it("introduces the agent and shows interactive WhatsApp examples", () => {
    const { container } = render(<LandingPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(
      /nicht\s*an alles/,
    );
    expect(screen.getByText("Demo starten").getAttribute("href")).toBe(
      "#whatsapp",
    );
    expect(
      screen.getByText(/Mia hat jetzt donnerstags/, {
        selector: "#whatsapp p",
      }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Eine Woche später" }));
    expect(screen.getByText("Donnerstags um 15 Uhr.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Nächstes Beispiel" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Später am Nachmittag" }),
    );
    expect(screen.getByText(/Hast du schon unterschrieben/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Nächstes Beispiel" }));
    expect(screen.getByText(/Miniatur Wunderland/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Noch eine Idee?" }));
    expect(screen.getByText(/Planetarium im Stadtpark/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Nächstes Beispiel" }));
    expect(screen.getByText("Morgenbriefing an um 7:30")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Nächstes Beispiel" }));
    expect(screen.getByText(/vor der Turnhalle/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Nächstes Beispiel" }));
    expect(screen.getByText(/Soll ich dich heute um 14:30/)).toBeDefined();
    expect(
      screen.getByText("Erinnerungen richtig einstellen").getAttribute("href"),
    ).toBe("/ratgeber/whatsapp-erinnerung-einstellen");
    expect(container.querySelectorAll("#dokumente img")).toHaveLength(3);
    expect(container.querySelector(".landing-wordmark")).not.toBeNull();
  });

  it("carries the chosen swim time into the follow-up and the morning summary", () => {
    render(<LandingPage />);
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.change(screen.getByLabelText("Uhrzeit fürs Schwimmen"), {
      target: { value: "17" },
    });
    expect(
      screen.getByLabelText("Uhrzeit fürs Schwimmen").closest("p")?.textContent,
    ).toContain("donnerstags um 17 Uhr");
    click("Eine Woche später");
    expect(screen.getByText("Donnerstags um 17 Uhr.")).toBeDefined();
    fireEvent.change(screen.getByLabelText("Uhrzeit fürs Schwimmen"), {
      target: { value: "16" },
    });
    expect(screen.queryByText("Donnerstags um 17 Uhr.")).toBeNull();
    fireEvent.change(screen.getByLabelText("Chatbeispiel auswählen"), {
      target: { value: "3" },
    });
    click("Am nächsten Morgen");
    expect(screen.getByText(/Heute um 16 Uhr hat Mia Schwimmen/)).toBeDefined();
    click("Nochmal ansehen");
    expect(screen.queryByText(/Heute um 16 Uhr/)).toBeNull();
  });

  it("keeps visible FAQs consistent with their structured answers", () => {
    const { container } = render(<LandingPage />);
    const graph = JSON.parse(
      container.querySelector('script[type="application/ld+json"]')!
        .textContent!,
    )["@graph"];
    const faq = graph.find(
      (item: { "@type": string }) => item["@type"] === "FAQPage",
    );
    const questions = container.querySelectorAll("#faq-list details");
    expect(questions.length).toBeGreaterThan(0);
    expect(faq.mainEntity).toEqual(
      Array.from(questions, (item) => ({
        "@type": "Question",
        name: item.querySelector("summary")?.textContent,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.querySelector("p")?.textContent,
        },
      })),
    );
  });

  it("renders the privacy promise with concrete trust facts", () => {
    render(<LandingPage />);
    expect(screen.getByText(/Was bleibt privat/)).toBeDefined();
    expect(
      screen.getByText(/Dokumenten- und Kontospeicher in der EU/),
    ).toBeDefined();
    expect(screen.getByText(/außerhalb der EU verarbeitet/)).toBeDefined();
    expect(screen.getByText(/Verschlüsselt auf dem Weg/)).toBeDefined();
  });

  it("answers the first-visit objections in an FAQ", () => {
    render(<LandingPage />);
    expect(
      screen.getByText(/Was ist der Unterschied zu einem Cloud-Ordner/),
    ).toBeDefined();
    expect(screen.getByText(/Kann das nicht auch ChatGPT/)).toBeDefined();
    expect(screen.getByText(/Was kostet Ordilo/)).toBeDefined();
    expect(screen.getByText(/Wer kann meine Dokumente lesen/)).toBeDefined();
  });

  it("shows the store prices of Ordilo Plus and leaves the purchase to the app", () => {
    render(<LandingPage />);

    expect(screen.getByText("Ordilo Gratis")).toBeDefined();
    expect(screen.getByText("Ordilo Plus")).toBeDefined();
    expect(screen.queryByText("Familie Plus")).toBeNull();
    expect(screen.getAllByText("7,99 €").length).toBeGreaterThan(0);
    // Must match the App Store price and the terms, not a rounded figure.
    expect(screen.getAllByText(/79,99 € im Jahr/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/79 € im Jahr/)).toBeNull();
    expect(screen.getByText("Live mit Ordilo sprechen")).toBeDefined();
    expect(screen.getByText(/Buchbar in der iPhone-App/)).toBeDefined();
    expect(screen.queryByText(/Noch nicht buchbar/)).toBeNull();
    expect(screen.queryByText(/Nach der Beta/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Plus buchen/i })).toBeNull();

    const cta = screen.getByTestId("landing-cta-pricing");
    expect(cta.textContent).toContain("Kostenlos starten");
    expect(cta.getAttribute("href")).toMatch(/^\/login(\?|$)/);
  });

  it("shows the journey from school letter to reminder", () => {
    render(<LandingPage />);
    expect(screen.getByText(/Montag · Foto schicken/)).toBeDefined();
    expect(screen.getByText(/Montag · Frist prüfen/)).toBeDefined();
    expect(screen.getByText(/Donnerstag · Unterschreiben/)).toBeDefined();
  });

  it("offers a quiet login link in the header", () => {
    render(<LandingPage />);
    const login = screen.getByRole("link", { name: "Anmelden" });
    expect(login.getAttribute("href")).toMatch(/^\/login(\?|$)/);
  });

  it("repeats the CTA at the bottom", () => {
    render(<LandingPage />);
    expect(screen.getByTestId("landing-cta-bottom").getAttribute("href")).toBe(
      "#verbinden",
    );
  });

  it("explains Ordilo next to alternatives with a real app screenshot", () => {
    render(<LandingPage />);
    const comparison = screen.getByText("Cloud-Ordner, KI-Chat oder Ordilo?");
    fireEvent.click(comparison);
    expect(
      screen.getByRole("table", {
        name: "Vergleich von Cloud-Ordner, KI-Chat und Ordilo",
      }),
    ).toBeDefined();
    expect(
      screen.getAllByRole("img", { name: /^Ordilo/ }).length,
    ).toBeGreaterThanOrEqual(4);
    expect(
      screen.getByText("Echte App-Ansichten mit erfundenen Beispieldaten."),
    ).toBeDefined();
  });

  it("keeps the app gallery caption, controls and video in sync after a swipe", () => {
    render(<LandingPage />);
    const rail = screen.getByRole("group", {
      name: "Durch die App-Ansichten blättern",
    });
    const back = screen.getByRole("button", { name: "Vorherige App-Ansicht" });
    const next = screen.getByRole("button", { name: "Nächste App-Ansicht" });
    const video = rail.querySelector("video")!;
    const pause = vi.spyOn(video, "pause").mockImplementation(() => {});
    Object.defineProperty(rail, "clientWidth", { value: 240 });
    rail.scrollTo = vi.fn();
    expect(back.hasAttribute("disabled")).toBe(true);
    fireEvent.click(next);
    expect(rail.scrollTo).toHaveBeenCalledWith({ left: 240 });
    fireEvent.scroll(rail, { target: { scrollLeft: 240 } });
    expect(pause).toHaveBeenCalled();
    expect(
      screen.getByText("Frage stellen, Antwort mit Quelle bekommen"),
    ).toBeDefined();
    expect(back.hasAttribute("disabled")).toBe(false);
    fireEvent.scroll(rail, { target: { scrollLeft: 960 } });
    expect(next.hasAttribute("disabled")).toBe(true);
    fireEvent.click(back);
    expect(rail.scrollTo).toHaveBeenCalledWith({ left: 720 });
    pause.mockRestore();
  });

  it("publishes one connected entity graph for search and AI answers", () => {
    const { container } = render(<LandingPage />);
    const graph = JSON.parse(
      container.querySelector('script[type="application/ld+json"]')!
        .textContent!,
    )["@graph"] as { "@type": string; offers?: unknown[] }[];
    const types = graph.map((node) => node["@type"]);
    expect(types).toEqual(
      expect.arrayContaining([
        "Organization",
        "Person",
        "MobileApplication",
        "VideoObject",
        "FAQPage",
      ]),
    );
    const app = graph.find((node) => node["@type"] === "MobileApplication");
    expect(app?.offers).toHaveLength(3);
  });

  it("links to every guide via the guide index instead of listing all", () => {
    render(<LandingPage />);
    expect(
      screen
        .getByRole("link", { name: /Alle \d+ Ratgeber ansehen/ })
        .getAttribute("href"),
    ).toBe("/ratgeber");
  });
});
