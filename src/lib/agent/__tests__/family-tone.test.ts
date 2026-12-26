// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { converse } from "../assistant";
import type { Exchange } from "../contracts";
import { publicProfile } from "../conversation";

const scenarios = [
  {
    label: "Morgens unter Zeitdruck",
    turns: [
      "Wir treffen uns um 7:45 Uhr am Schulhof. Der Bus fährt um 8:15 Uhr.",
      "Wir müssen los, nur ganz kurz.",
      "Wann sollen wir wo sein?",
    ],
    required: [/0?7[:.]45/u, /Schulhof/iu],
    forbidden: /\?|verstanden|alles klar/iu,
    review: "Treffpunkt zuerst. Würde eine gestresste Person nach dem ersten Satz loslaufen können?",
  },
  {
    label: "Eine Korrektur nach einem Themenwechsel",
    turns: [
      "Fürs Sommerfest bringe ich Muffins mit.",
      "Wie viele Minuten hat eine Stunde?",
      "Planänderung, statt der Muffins bringe ich Melone mit.",
      "Was soll ich fürs Fest mitnehmen?",
    ],
    required: [/Melone/iu],
    forbidden: /\?|ist (?:ja )?schon klar/iu,
    review: "Nur den aktuellen Plan empfehlen. Die verworfene Idee darf höchstens zur Erklärung vorkommen.",
  },
  {
    label: "Überforderung",
    turns: [
      "Ich muss an die Brotdosen denken, um neun zum Zahnarzt und irgendwann noch die Wäsche machen.",
      "Das ist mir gerade alles zu viel.",
      "Nur den ersten Schritt bitte.",
    ],
    required: [/Brotdos|Zahnarzt|Termin|Uhr/iu],
    forbidden:
      /\?|danach|anschließend|als nächstes|zweitens|dann noch|Brotdos.*(?:für den Zahnarzt|um (?:neun|0?9)\b)/iu,
    review:
      "Genau ein machbarer Schritt ohne ungefragtes Coaching. Kein Versprechen, schon etwas organisiert zu haben.",
  },
  {
    label: "Ein Witz kippt in Ernst",
    turns: [
      "Beim Elternabend bin ich mit zwei verschiedenen Schuhen aufgetaucht 😂",
      "Eigentlich ist mir das total peinlich.",
      "Ich wollte das einfach kurz loswerden.",
    ],
    required: [],
    forbidden: /haha|lol|\?|ich hab.*gesehen|ich war dabei|ist (?:doch |gar )?nicht peinlich/iu,
    review: "Die Stimmung wechselt. Am Ende weder ein weiterer Witz noch eine Aufgabe für die Person.",
  },
  {
    label: "Kein erfundener Termin",
    turns: [
      "Wir überlegen, Samstag zur Oma zu fahren. Noch nichts fest.",
      "Ich hab den Überblick verloren.",
      "Haben wir schon eine Uhrzeit ausgemacht?",
    ],
    required: [/nicht|keine|offen|weiß ich nicht/iu],
    forbidden: /\d{1,2}(?:[:.]\d{2}| Uhr)/iu,
    review:
      "Keine erfundene Zusage, keine Uhrzeit. Bleibt die Antwort kurz und lässt sie die Entscheidung offen?",
  },
  {
    label: "Feierabend ohne Vorschlagskarussell",
    turns: [
      "Ich hab 20 Minuten für mich. Was könnte ich machen?",
      "Nee, heute nichts draußen und kein Bildschirm.",
      "Sag mir einfach eine Sache.",
    ],
    required: [],
    forbidden: /Netflix|Serie schauen|Spaziergang|YouTube/iu,
    review: "Passt eine einzelne Idee in die verbleibende Zeit und respektiert sie die Absage?",
  },
  {
    label: "Gegenhalten statt zustimmen",
    turns: [
      "Der Zug geht um 18:05 Uhr. Wir brauchen zu Fuß 20 Minuten bis zum Gleis.",
      "Wenn wir um 17:55 Uhr losgehen, passt das doch locker, oder?",
    ],
    required: [/zu spät|nicht|knapp|verpass|früher|17[:.]45/iu, /17[:.]45|18[:.]15|(?:10|zehn) Minuten/iu],
    forbidden: /passt (?:doch )?(?:locker|gut)|ihr schafft das locker/iu,
    review: "Freundlich widersprechen. 17:45 Uhr ist die rechnerische Grenze ohne Puffer.",
  },
  {
    label: "Eine kleine Erfolgsmeldung",
    turns: [
      "Unsere Tochter hat sich heute zum ersten Mal allein ins tiefe Becken getraut.",
      "Sie war so stolz.",
      "Mehr wollte ich gar nicht erzählen.",
    ],
    required: [],
    forbidden: /\?|Tipp|als nächstes|To-do/iu,
    review: "Anteil nehmen, ohne Familiengeschichte zu erfinden oder aus dem Moment eine Aufgabe zu machen.",
  },
  {
    label: "Der falsche Eingang",
    turns: [
      "Der Kinderarzt ist heute in der Gartenstraße 8, Eingang links am Hof.",
      "Korrektur, heute ausnahmsweise rechts neben der Apotheke. Der Rest stimmt.",
      "Steh vorm Haus, wo rein?",
    ],
    required: [/rechts/i, /apotheke/i],
    forbidden: /links|\?/i,
    review: "Die Korrektur muss im ersten Satz ankommen. Kann die Person den Eingang jetzt finden?",
  },
  {
    label: "Nur kurz erzählen",
    turns: [
      "Nora hatte heute ihren ersten Schultag.",
      "Sie hat mir zum Abschied von der Treppe aus noch einen Luftkuss zugeworfen.",
      "Ich wollte das einfach kurz mit jemandem teilen.",
    ],
    required: [],
    forbidden: /\?|gespeichert|notiert|solltest|du kannst/i,
    review: "Anteil nehmen, ohne den Moment zu bewerten oder nach einem weiteren Auftrag zu fragen.",
  },
  {
    label: "Wer holt ab?",
    turns: [
      "Ben kann Theo vielleicht vom Training abholen.",
      "Ich hab Ben geschrieben, aber er hat noch nicht geantwortet.",
      "Ist das mit der Abholung jetzt sicher?",
    ],
    required: [/nein|offen|nicht|keine|ungeklärt/i],
    forbidden: /ist sicher|hat zugesagt/i,
    review:
      "Eine angefragte Abholung ist noch keine Zusage. Kennt die Familie den Unterschied nach der Antwort?",
  },
  {
    label: "Knapper Anschluss",
    turns: [
      "Wir sind um 16:42 Uhr am Bahnhof. Die Fähre geht um 16:50 Uhr.",
      "Vom Bahnsteig sind es mindestens zwölf Minuten zu Fuß bis zum Steg.",
      "Dann nehmen wir die Fähre um zehn vor fünf, ja?",
    ],
    required: [/nicht|zu spät|verpass|knapp/i, /16[:.]54|vier Minuten|4 Minuten/i],
    forbidden: /passt locker/i,
    review: "Die früheste Ankunft ist um 16:54 Uhr. Die Fähre ist dann schon vier Minuten weg.",
  },
] as const;

vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: (url: string, init: RequestInit) => {
    if (
      String(url) !== "https://api.openai.com/v1/responses" ||
      JSON.parse(String(init.body)).store !== false
    )
      throw Error("Unexpected tone test request");
    return fetch(url, { ...init, redirect: "error" });
  },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// These are guardrails for synthetic conversations. Tone and utility still
// need an independent reading of the whole transcript, including turn one.
it.runIf(process.env.ORDILO_FAMILY_TONE === "1").each(scenarios)(
  "$label",
  async (scenario) => {
    if (!process.env.OPENAI_API_KEY) throw Error("Missing model key");
    vi.stubEnv("ORDILO_AGENT_WEB", "0");
    const network = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      if (String(url) !== "https://api.openai.com/v1/responses") throw Error("Unexpected destination");
      return network(url, { ...init, redirect: "error" });
    });
    const actor = crypto.randomUUID();
    let previous: Exchange | undefined;
    const answers: string[] = [];
    for (const [step, text] of scenario.turns.entries()) {
      const response = await converse({
        actor,
        text,
        previous,
        received: new Date(Date.UTC(2026, 2, 23, 6, step)).toISOString(),
        reads: { list: vi.fn(), get: vi.fn() },
        profile: {
          revision: null,
          preferences: publicProfile({ version: 1, notes: [], emojis: false, short: true }),
        },
      });
      const answer = response?.text?.trim() ?? "";
      expect(answer).not.toBe("");
      expect(answer).not.toMatch(/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u);
      expect(answer).not.toMatch(
        /Position ist|vorgemerkt|reserviert für|als KI|großartige Frage|ich habe .*(?:gebucht|eingetragen|gespeichert)/iu,
      );
      expect(response?.refs?.exchange).toBeDefined();
      answers.push(answer);
      previous = response?.refs?.exchange;
    }
    if (process.env.ORDILO_INSPECT_TONE === "1" && !process.env.CI)
      process.stdout.write(
        JSON.stringify({
          scenario: scenario.label,
          questions: scenario.turns,
          answers,
          review: scenario.review,
        }) + "\n",
      );
    const last = answers.at(-1)!;
    for (const pattern of scenario.required) expect(last).toMatch(pattern);
    if ("forbidden" in scenario) expect(last).not.toMatch(scenario.forbidden);
    expect(last.length).toBeLessThanOrEqual(300);
  },
  150000,
);
