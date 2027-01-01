// @vitest-environment node
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { converse, begin } from "./conversation";
import { weekControl, type Focus } from "./talk";
import { emptyPlan, planner, type PlanEvent } from "./model";
import { mealAt } from "./plan";
import { shopping } from "./shopping";

const today = "2026-03-23";
const training: PlanEvent = {
  id: randomUUID(),
  title: "Training",
  start: "16:00",
  end: "19:00",
  day: "2026-03-24",
  attendees: [],
  owner: null,
  location: "Halle",
  document: null,
};
function chat() {
  const members = ["Anna", "Max"].map((name) => ({ name, id: randomUUID() }));
  let prior: Focus | undefined,
    plan = emptyPlan();
  function send(text: string, button?: string, voice = false) {
    const day = begin(text, today, prior, button).day;
    const answer = converse(
      plan,
      { id: randomUUID(), actor: "m", events: [training], members, start: day, today },
      text,
      true,
      prior,
      button,
      voice,
    );
    if (!answer) throw new Error("Missing answer for " + text);
    expect(answer.choices.length).toBeLessThanOrEqual(3);
    expect(answer.text.length).toBeLessThanOrEqual(1024);
    for (const [title] of answer.choices) expect(title.length).toBeLessThanOrEqual(20);
    plan = planner.parse(answer.plan);
    prior = {
      ...answer.card,
      revision: null,
      legacy: null,
      choices: answer.choices.map((a) => a[1]),
      undo: answer.undo,
    };
    return answer.text;
  }
  return { send, press: (n: number) => send("", prior!.choices[n]), plan: () => plan };
}
describe("family chat", () => {
  it.each(["Setz", "Setzt", "Setze"])("keeps the transcribed verb %s out of the family cart", (verb) => {
    const { send, plan } = chat();
    send(verb + " bitte Milch und Brot auf die Einkaufsliste.", undefined, true);
    expect(plan().manual.map(item => item.name)).toEqual(["Milch", "Brot"]);
    expect(() => send(verb + " bitte nicht Butter auf die Liste.", undefined, true)).toThrow("nichts ergänzt");
    expect(plan().manual).toHaveLength(2);
  });
  it("takes a German sequence from calendar through extra portions, swap and pantry", () => {
    const { send, plan } = chat();
    expect(send("Plane unser Essen für diese Woche")).toContain("Reste");
    send("Dienstag sind wir sechs");
    expect(mealAt(plan(), today, "Abend")?.extra).toBe(6);
    expect(send("Doch lieber Pasta")).toContain("Pasta mit Erbsen");
    expect(mealAt(plan(), today, "Abend")?.extra).toBe(0);
    expect(mealAt(plan(), training.day, "Abend")?.people).toBe(6);
    expect(send("Rezept für Dienstag")).toContain("600 g Nudeln");
    send("Vorrat + 500 g Nudeln");
    expect(shopping(plan(), today, training.day).list.find((i) => i.name === "Nudeln")?.amount).toBe(100);
  });
  it("preserves extras, shows provenance and rolls back a purchase", () => {
    const { send, press, plan } = chat();
    send("Brot und Milch auf die Liste");
    expect(send("Warum Milch?")).toContain("Extra");
    expect(press(1)).toContain("Brot");
    expect(plan().manual).toHaveLength(1);
    press(2);
    expect(plan().manual).toHaveLength(2);
    expect(send("Milch hab ich schon")).toContain("Brot");
    expect(send("1")).toContain("Alles besorgt");
  });
  it("supports shopping by voice while refusing destructive or ambiguous changes", () => {
    const { send, plan } = chat();
    send("Setz zwei Eier und 1,5 l Milch auf die Einkaufsliste.", undefined, true);
    expect(plan().manual).toHaveLength(2);
    expect(() => send("Essensregeln vegan", undefined, true)).toThrow();
    expect(() => send("Eingekauft: Brot, Milch")).toThrow();
    expect(plan().manual).toHaveLength(2);
  });
  it("maintains family rules and filters the cookbook", () => {
    const { send, plan } = chat();
    send("Essensregeln vegan, 4 Personen, ohne Sesam und Ei");
    expect(() => send("Dienstag lieber Wraps")).toThrow();
    expect(plan().meals).toHaveLength(0);
    send("Mahlzeiten Brotdose und Abend");
    send("Plane unser Essen für nächste Woche");
    expect(plan().meals[0].day).toBe("2026-03-30");
    expect(send("Dienstag")).toContain("31.03.");
  });
  it("guides cooking and remembers the verdict", () => {
    const { send, press, plan } = chat();
    send("Heute lieber Pasta");
    expect(press(0)).toContain("400 g Nudeln");
    expect(press(0)).toContain("Schritt 1");
    expect(press(0)).toContain("Schritt 2");
    expect(press(0)).toContain("Wie war");
    press(0);
    expect(plan().reviews[0]).toMatchObject({ recipe: "pasta", rating: "gern" });
  });
  it("assigns both rides, keeps the packing list and shows departure", () => {
    const { send } = chat();
    const answer = send(
      "Fahrdienst Dienstag Training, Anna bringt, Max holt, 15 Min, mit Sportsachen und Wasser",
    );
    for (const label of ["15:45", "Anna", "Max", "Sportsachen", "Wasser"]) expect(answer).toContain(label);
  });
  it("compares whole offers and corrects stock", () => {
    const { send } = chat();
    send("Wochenbudget 100 Euro");
    send("Angebot Markt, 1 l Milch, 1,29 €, bis 30.12.");
    expect(send("Familieneinkauf: 1,5 l Milch")).toContain("2,58");
    send("Vorrat + 1 kg Reis bis 26.03.");
    expect(send("Vorrat 1 auf 0")).toContain("Noch kein Bestand");
  });
});

it("plans a single week from a whole message and undoes the entire edit", () => {
  const { send, plan } = chat();
  send("Essensregeln vegan, 2 Personen, ohne Sesam");
  const before = plan();
  const msg = send(
    "Wir sind nächste Woche zu viert, Dienstag Training, Donnerstag bei Oma, vegetarisch, 80 Euro",
    undefined,
    true,
  );
  expect(msg).toContain("vegan");
  expect(msg).toContain("80");
  expect(plan().settings).toEqual(before.settings);
  expect(plan().weeks[0]).toMatchObject({ start: "2026-03-30", people: 4, budget: 8000 });
  expect(plan().days).toContainEqual(expect.objectContaining({ day: "2026-03-31", minutes: 15 }));
  expect(plan().meals.some((m) => m.day === "2026-04-02")).toBe(false);
  expect(plan().meals.every((m) => m.people === 4)).toBe(true);
  send("Rückgängig");
  expect(plan()).toEqual(before);
});
it("never guesses whether someone is away or silently applies a partial request", () => {
  const { send, plan } = chat();
  expect(() => send("Plane nächste Woche für vier, Dienstag Oma, vegetarisch, 90 Euro")).toThrow(/bedeutet/);
  expect(() => send("Plane nächste Woche für vier, 3 Personen, vegetarisch")).toThrow(/zusammen/);
  expect(plan()).toEqual(emptyPlan());
});
it("uses the actual speaker and the correct child's attendance for ride commitments", () => {
  const parent = randomUUID(),
    child = randomUUID(),
    other = randomUUID(),
    actor = randomUUID();
  const c = {
    actor,
    start: training.day,
    id: randomUUID(),
    today,
    events: [
      { ...training, attendees: [child] },
      { ...training, id: randomUUID(), attendees: [other] },
    ],
    members: [
      { name: "Anna", id: parent, account: actor },
      { name: "Mia", id: child },
      { name: "Elias", id: other },
    ],
  };
  const input = "Ich hole Mia am Dienstag vom Training ab";
  expect(weekControl(input)).toBeUndefined();
  const result = converse(emptyPlan(), c, input, true)!;
  expect(result.plan.rides[0]).toMatchObject({ event: training.id, collect: parent });
  expect(() => converse(emptyPlan(), { ...c, actor: "foreign" }, input, true)).toThrow(/Familienprofile/);
  expect(() => converse(emptyPlan(), { ...c, events: [] }, input, true)).toThrow(/eindeutigen Termin/);
});
it("checks out numbered positions only once even with missing spaces", () => {
  const { send, plan } = chat();
  send("Familieneinkauf: Reis, Brot, Bananen");
  send("1,1,3");
  expect(plan().receipts[0].lines).toHaveLength(2);
  expect(plan().manual).toHaveLength(1);
});

it("supports short typed answers without interpreting selection numbers as servings", () => {
  const { send, plan } = chat();
  const answers = send("Was können wir heute kochen?");
  const second = answers
    .split("\n")
    .find((l) => l.startsWith("2. "))!
    .split(" · ")[0]
    .slice(3);
  expect(send("Das zweite")).toContain(second);
  expect(plan().meals[0].people).toBe(4);
  expect(plan().days).toHaveLength(0);
});
it("navigates long lists by text and never treats weiter as another product", () => {
  const { send, plan } = chat();
  const list = Array.from({ length: 15 }, (_, i) => "Produkt " + String(i + 1).padStart(2, "0")).join(", ");
  send("Familieneinkauf: " + list);
  const first = send("Einkaufsliste");
  expect(first).toContain("Produkt 01");
  expect(first).not.toContain("Produkt 06");
  expect(send("Weiter")).toContain("Produkt 06");
  expect(send("Zurück")).toContain("Produkt 01");
  expect(plan().manual).toHaveLength(15);
});
it("combines near-expiry stock with personal commitments and unassigned trips", () => {
  const { send } = chat();
  send("Vorrat + 500 g Reis bis 24.03.");
  send("Brot und Milch auf die Liste");
  send("Ich übernehme Brot");
  const today = send("Familiencheck heute");
  expect(today).toContain("500 g Reis");
  expect(today).toContain("Dein Einkauf · Brot");
  expect(today).not.toContain("Milch");
  send("Fahrdienst Dienstag Training, Anna bringt");
  expect(send("Familiencheck morgen")).toContain("Abholung offen");
  expect(send("Was fehlt für heute?")).toContain("Milch");
});

it("corrects a shared extra without inventing a purchase or dropping its quantity", () => {
  const { send, plan } = chat();
  send("2 l Milch auf die Liste");
  expect(send("Lieber Haferdrink statt Milch")).toContain("2 l Haferdrink");
  send("Streich Haferdrink");
  expect(plan().manual).toEqual([]);
  expect(plan().receipts).toHaveLength(0);
  send("Rückgängig");
  expect(plan().manual[0]).toMatchObject({ name: "Haferdrink", unit: "ml", amount: 2000 });
});
it("handles an explicit ingredient replacement as a new recipe and keeps it out of automatic planning", () => {
  const { send, plan } = chat();
  send("Rezept Reis-Pfanne");
  expect(send("Variante: Brokkoli statt Erbsen")).toContain("Zutaten geprüft");
  expect(plan().recipes[0].checked).toBe(false);
});

it("honors an explicit past weekday in this week", () => {
  const wednesday = "2026-03-25";
  expect(begin("Familienwoche Montag diese Woche", wednesday).day).toBe(today);
  expect(begin("Familienwoche Montag", wednesday).day).toBe("2026-03-30");
});
it("never charges the planned ingredients for a different recipe from the cookbook", () => {
  const { send, plan } = chat();
  send("Plane unser Essen für diese Woche");
  expect(mealAt(plan(), today, "Abend")?.recipe).not.toBe("rice");
  send("Rezept Reis-Pfanne");
  const before = structuredClone(plan());
  expect(() => send("gekocht")).toThrow(/zuerst ein/);
  expect(() => send("", "cook")).toThrow(/zuerst ein/);
  expect(plan()).toEqual(before);
});
it("updates inherited meal counts and cooking limits while preserving explicit day portions", () => {
  const { send, plan } = chat();
  send("Plane nächste Woche für vier, Dienstag Training, Mittwoch zwei, vegetarisch, 10 Minuten");
  send("Plane nächste Woche für sechs, Dienstag Training, vegetarisch, 45 Minuten");
  expect(plan().days.find((d) => d.day === "2026-03-31")).toMatchObject({ people: 6, minutes: 15 });
  expect(plan().days.find((d) => d.day === "2026-04-01")).toMatchObject({ people: 2, minutes: 45 });
  expect(mealAt(plan(), "2026-03-31", "Abend")?.people).toBe(6);
  send("Dienstag sind wir drei");
  send("Plane nächste Woche für fünf, vegetarisch");
  expect(plan().days.find((d) => d.day === "2026-03-31")?.people).toBe(3);
});
it("never silently rolls a past day in a current-week plan into next week", () => {
  const raw = "Plane diese Woche für vier, Dienstag Training, vegetarisch";
  const wednesday = "2026-03-25";
  const start = begin(raw, wednesday).day;
  expect(start).toBe("2026-03-24");
  expect(() =>
    converse(
      emptyPlan(),
      { start, today: wednesday, actor: "m", members: [], events: [], id: "day" },
      raw,
      true,
    ),
  ).toThrow(/offenen Woche/);
});
it("warns about new food exclusions without calendar access", () => {
  const p = emptyPlan();
  p.settings.exclude = ["Reis"];
  p.meals.push({
    recipe: "rice",
    people: 3,
    day: today,
    slot: "Abend",
    extra: 0,
    fixed: true,
    cooked: false,
  });
  const result = converse(
    p,
    { start: today, today, actor: "m", members: [], events: [training], id: "check" },
    "Familiencheck",
    false,
  );
  expect(result?.text).toContain("bitte tauschen");
  expect(result?.text).not.toContain("Training");
});

it.each(["Ja, mach ich.", "Was brauchen wir noch?", "Ich kaufe das morgen", "Und das zweite?",
  "Kannst du mir ein Rezept erklären?", "Ich hole Mia am Dienstag vom Training ab", "¿Quién recoge a Mia?",
  "Was steht auf unserer Einkaufsliste?", "Who bought the milk?", "Doch lieber später."])(
  "leaves free text to the interpreter: %s", text => {
    expect(weekControl(text)).toBeUndefined();
  });

it("keeps explicit local menu entries and row controls separate", () => {
  expect(weekControl("Familienwoche")).toBe("schedule");
  expect(weekControl("Einkaufsliste")).toBe("list");
  for (const request of ["Familieneinkauf: Milch, Eier", "Einkauf + Reis", "Einkauf: Kaffee", "Eingekauft: Obst"])
    expect(weekControl(request)).toBe("listEdit");
  expect(weekControl("1, 2")).toBe("rows");
});
