/** Fixed story shared by the public page and the WhatsApp welcome flow.
 * No contact data, model calls, memories or account changes. */
export const greeting = "Hallo Ordilo! Zeig mir eine Woche mit Mia.";
export const settingsPath = "/familie/einstellungen?whatsapp=1";
export const settingsUrl = "https://ordilo.de" + settingsPath;

export function familyWeek(animals: boolean) {
  return [
    {
      day: "Montag",
      time: "16:42",
      art: "schulbrief",
      message: "Bis wann muss ich unterschreiben?",
      reply:
        "Bis Mittwoch. Soll ich dich morgen um 7 Uhr an den Zettel erinnern?",
      next: "Ja, erinner mich",
    },
    {
      day: "Dienstag",
      time: "07:00",
      art: "erinnerung",
      message: "",
      reply:
        "Guten Morgen! Denk an deine Unterschrift für den Waldtag. Dann kann Mia den Zettel gleich mitnehmen.",
      next: "Weiter zum Mittwoch",
    },
    {
      day: "Mittwoch",
      time: "18:21",
      art: "familie",
      message:
        "Was können wir Samstag in Hamburg machen? Mia würde gern mitentscheiden.",
      reply: "Was mag Mia besonders?",
      next: "Donnerstag",
    },
    {
      day: "Donnerstag",
      time: "12:04",
      art: "kalender",
      message: "Hast du eine Idee für draußen?",
      reply: animals
        ? "Wie wär’s mit dem Wildgehege im Klövensteen? Dort kann Mia mit etwas Glück Wildschweine sehen."
        : "Geht doch auf Planetenreise im Stadtpark. Nehmt einen Ball als Sonne mit und legt die Planeten mit Kieseln aus.",
      next: "Weiter zum Freitag",
    },
    {
      day: "Freitag",
      time: "17:36",
      art: "regen",
      message: "Morgen regnet’s. Schau mal online, was drinnen geht.",
      reply: animals
        ? "Mia mag doch Tiere. Im Zoologischen Museum Hamburg könnt ihr sogar ein Walskelett sehen. Soll ich die Öffnungszeiten prüfen?"
        : "Für Mia passt das Planetarium Hamburg. Dort gibt es Sternenshows für Kinder. Soll ich nach freien Vorstellungen schauen?",
      next: "Woche von vorn",
    },
  ];
}

export function weekReply(text: string, button?: string) {
  const match = /^week:([1-4]):(animals|stars)$/.exec(button ?? "");
  if (!match && text !== greeting) return;
  const index = Number(match?.[1] ?? 0);
  const preference = match?.[2] ?? "animals";
  const entry = familyWeek(preference === "animals")[index];
  const intro =
    index === 0
      ? "Willkommen! Wir begleiten Mia und ihre Familie von Montag bis Freitag. Dafür brauchst du kein Konto. Bitte schick noch keine persönlichen Daten. https://ordilo.de/datenschutz\n\n"
      : "";
  const attachment = index === 0 ? "📄 Waldtag · Rückgabe bis Mittwoch\n" : "";
  const question = entry.message ? "Mias Papa: " + entry.message + "\n" : "";
  return {
    private: false,
    text:
      intro +
      entry.day +
      " · " +
      entry.time +
      "\n" +
      attachment +
      question +
      "Ordilo: " +
      entry.reply +
      "\n\nFür deine Familie einrichten: " +
      settingsUrl,
    buttons:
      index === 2
        ? [
            { id: "week:3:animals", title: "Tiere" },
            { id: "week:3:stars", title: "Sterne" },
          ]
        : index < 4
          ? [
              {
                id: "week:" + (index + 1) + ":" + preference,
                title:
                  index === 0 ? entry.next : familyWeek(true)[index + 1].day,
              },
            ]
          : undefined,
  };
}
