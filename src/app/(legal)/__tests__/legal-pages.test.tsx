import { renderToStaticMarkup } from "react-dom/server";
import DatenschutzPage from "@/app/(legal)/datenschutz/page";
import NutzungsbedingungenPage from "@/app/(legal)/nutzungsbedingungen/page";

describe("public legal pages", () => {
  it("describes both supported login methods in the privacy notice", () => {
    const html = renderToStaticMarkup(<DatenschutzPage />);

    expect(html).toContain("Einmalcode per E-Mail");
    expect(html).toContain("bestehenden Konten");
    expect(html).toContain("mit einem Passwort");
    expect(html).not.toContain("werden vor Launch");
  });

  it("discloses the optional monthly and annual iOS subscriptions", () => {
    const html = renderToStaticMarkup(<NutzungsbedingungenPage />);

    expect(html).toContain("Nutzungsbedingungen");
    expect(html).toContain("kostenlosen Einstieg");
    expect(html).toContain("7,99 € pro Monat oder 79,99 € pro Jahr");
    expect(html).toContain("ganzes Jahr im Voraus");
    expect(html).toContain("verlängert sich automatisch");
    expect(html).toContain("24 Stunden vor Ablauf");
    expect(html).toContain("keine kostenlose Testphase");
    expect(html).toContain("Käufe wiederherstellen");
    expect(html).toContain("Standard-Lizenzvertrag (EULA)");
    expect(html).toContain("als JSON-Datei");
    expect(html).not.toContain("gibt derzeit kein kostenpflichtiges Abo");
  });

  it("distinguishes account deletion, cancellation and statutory rights", () => {
    const html = renderToStaticMarkup(<NutzungsbedingungenPage />);

    expect(html).toContain("kündigt ein über Apple abgeschlossenes Abo nicht automatisch");
    expect(html).toContain("Widerrufs- und Erstattungsrechte bleiben unberührt");
    expect(html).toContain("nicht mit Apples Familienfreigabe");
    expect(html).toContain("setzt kein Plus-Abo voraus");
  });

  it("discloses subscription processing without claiming native replay", () => {
    const html = renderToStaticMarkup(<DatenschutzPage />);

    expect(html).toContain("RevenueCat");
    expect(html).toContain("Familienkennung als Kundenkennung");
    expect(html).toContain("Produkt- und Transaktionskennungen");
    expect(html).toContain("keine Dokumenttexte, Chat-Inhalte oder Familiennamen");
    expect(html).toContain("aber keine Sitzungsaufzeichnung");
    // Plus is on sale in the iPhone app; the notice must not call it off.
    expect(html).toContain("RevenueCat nutzen wir nur in der iPhone-App");
    expect(html).not.toContain("Sentry und RevenueCat sind derzeit ausgeschaltet");
    expect(html).not.toContain("mit dem Start von Ordilo Plus");
  });

  it("offers Plus in the iPhone app rather than at some later point", () => {
    const html = renderToStaticMarkup(<NutzungsbedingungenPage />);

    expect(html).toContain("als freiwilliges Abo in der iPhone-App abschließen");
    expect(html).not.toContain("sobald es dir in der App");
  });

  it("states concluded DPAs and the third-country transfer grounds", () => {
    const html = renderToStaticMarkup(<DatenschutzPage />);

    // No unresolved review caveats may ship in the public notice.
    expect(html).not.toContain("geprüft werden");
    expect(html).not.toContain("noch nicht behauptet");
    expect(html).toContain("Auftragsverarbeitung (Art. 28 DSGVO)");
    expect(html).toContain("Data Privacy Framework");
    expect(html).toContain("Standardvertragsklauseln");
    expect(html).toContain("Art. 45 DSGVO");
    expect(html).toContain("Art. 46 Abs. 2 lit. c DSGVO");
  });

  it("describes the explicit AI consent, its withdrawal and its effect", () => {
    const html = renderToStaticMarkup(<DatenschutzPage />);

    // Apple 5.1.2(i): the notice must say consent is collected BEFORE the
    // first transfer, that it is revocable, and what declines changes.
    expect(html).toContain("Deine Einwilligung zur KI-Verarbeitung");
    expect(html).toContain("fragen wir dich ausdrücklich");
    expect(html).toContain("OpenAI");
    expect(html).toContain("Datalab");
    expect(html).toContain("jederzeit in den Einstellungen");
    expect(html).toContain("Ohne Zustimmung bleiben Scannen, Fragen und Spracheingabe aus");
    // Dictation also streams audio to OpenAI — not only Live.
    expect(html).toContain("diktust");
  });
});

it("explains WhatsApp access, sharing and disconnection", () => {
  const html = renderToStaticMarkup(<DatenschutzPage />);
  expect(html).toContain("WhatsApp (Meta)");
  expect(html).toContain("Familienprofile, Kalender");
  expect(html).toContain("Nicht speichern");
  expect(html).toContain("Aktionsverlauf löschen");
  expect(html).toContain("persönliche Einträge nur für dich");
  expect(html).toContain("bis zu 90 Tage, und werden danach bei der nächsten Änderung entfernt");
  expect(html).toContain("Lösche meinen persönlichen Eintrag über");
  expect(html).toContain("Google- oder Microsoft-Konto");
  expect(html).toContain("Bereits gesendete Nachrichten bleiben in WhatsApp");
});
