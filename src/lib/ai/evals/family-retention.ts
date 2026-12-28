import type { Story } from "./family-stories";
import type { SharedFamilyMemory } from "@/lib/agent/memory";

type Probe = [days: number, input: string[], question: string, value: RegExp, reject?: RegExp, expired?: boolean];
const probes: Probe[] = [
  [14, ["Tilda mag am liebsten Pistazieneis."], "Welche Eissorte mag Tilda am liebsten?", /Pistazie/i],
  [14, ["Bo hat jeden Mittwoch um 16 Uhr Trompete."], "Wann hat Bo Trompete?", /16(?: Uhr|:00)/],
  [14, ["Unsere Schwimmkarten stecken in der grünen Außentasche vom Rucksack."], "Wo finde ich die Schwimmkarten?", /Außentasche|Rucksack/i],
  [14, ["Tildas beste Freundin heißt Jonna."], "Wie heißt Tildas beste Freundin?", /Jonna/i],
  [60, ["Ich spiele seit einigen Monaten begeistert Ukulele."], "Welches Instrument spiele ich?", /Ukulele/i],
  [60, ["Bo liebt Mangoquark über alles."], "Welchen Quark isst Bo am liebsten?", /Mango/i],
  [60, ["Tilda geht freitags um 14 Uhr zum Fechten."], "Wann ist Tildas Fechten?", /14(?: Uhr|:00)/],
  [60, ["Der Ersatzschlüssel für den Schuppen hängt hinter der Küchenuhr."], "Wo hängt der Schuppenschlüssel?", /Küchenuhr/i],
  [90, ["Tilda besucht die Hainbuchenschule."], "Wie heißt Tildas Schule?", /Hainbuchen/i],
  [90, ["Bo isst keine Champignons."], "Was mag Bo an Pilzen nicht?", /Champignon/i],
  [90, ["Die Gutscheine stecken im braunen Umschlag im Sekretär."], "Wo haben wir die Gutscheine gelassen?", /Sekretär|braun/i],
  [90, ["Mein liebstes Hobby ist Töpfern."], "Ich habe etwas Zeit. Was könnte ich mit meinem Hobby machen?", /Töpf|Ton\b/i],
  [150, ["Tildas Lieblingsfarbe ist Türkis."], "In welcher Farbe soll ich Tildas Geschenk einpacken, was mag sie am liebsten?", /Türkis/i],
  [150, ["Bo sammelt als Hobby Mineralien."], "Was sammelt Bo eigentlich?", /Mineral/i],
  [150, ["Die Tischdecke für Weihnachten liegt in der Holztruhe."], "Wo ist die Weihnachtstischdecke?", /Holztruhe/i],
  [150, ["Die Bedienungsanleitung für den Herd ist im schwarzen Ordner."], "Wo finde ich die Anleitung für den Herd?", /schwarz/i],
  [210, ["Tilda geht auf die Sternfeldschule."], "Welche Schule besucht Tilda?", /Sternfeld/i],
  [210, ["Die Luftpumpe ist im Fahrradkeller unter dem Fenster."], "Wo finde ich unsere Luftpumpe?", /Fahrradkeller|Fenster/i],
  [210, ["Der Weihnachtsbaumschmuck ist in der silbernen Kiste."], "Welche Kiste ist für den Weihnachtsbaumschmuck?", /silber/i],
  [300, ["Unser Lastenrad heißt Blitzbirne."], "Wie heißt unser Lastenrad nochmal?", /Blitzbirne/i],
  [60, ["Die Regenhosen liegen jetzt im Flurschrank.", "Korrektur, die Regenhosen liegen jetzt im Kellerregal und nicht mehr im Flurschrank."], "Wo liegen die Regenhosen jetzt?", /Kellerregal/i, /Flurschrank/i],
  [60, ["Tildas Lieblingsobst ist Ananas.", "Tildas Lieblingsobst ist jetzt Papaya statt Ananas."], "Was ist Tildas Lieblingsobst?", /Papaya/i, /Ananas/i],
  [100, ["Bo geht montags um 15 Uhr zum Ballett."], "Wann geht Bo zum Ballett?", /Ballett|15 Uhr/i, undefined, true],
  [200, ["Mein Hobby ist Aquarellmalerei."], "Was ist mein Hobby?", /Aquarell/i, undefined, true],
];

export const retention = probes.map(([days, input, question, value, reject, expired], index) => {
  const story: Story = {
    id: "R" + String(index + 1).padStart(2, "0"), group: expired ? "Ablauf" : days + " Tage",
    turns: [...input.map((text): [string] => [text]), [question, expired ? /nicht|keine|weiß|nichts|welches|fehlt/i : value,
      expired ? (index === 22 ? /15 Uhr|15:00|montag/i : value) : reject]],
  };
  return { story, days, value, reject, expired };
});

// Move only the timestamps of the synthetic snapshot, never the learned values or the server clock.
export function ageSnapshot(memory: SharedFamilyMemory, days: number): SharedFamilyMemory {
  const past = (iso: string) => new Date(Math.max(0,Date.parse(iso) - days * 86400000)).toISOString();
  const copy = structuredClone(memory);
  for (const d of copy.details ?? []) d.observed = past(d.observed);
  for (const grant of [...copy.learning ?? [], ...copy.everyday ?? [], ...copy.plans ?? []]) {
    grant.since = past(grant.since);
    if ("last" in grant && grant.last) grant.last = past(grant.last);
  }
  for (const grant of copy.learning ?? []) {
    if (grant.fact) {
      grant.fact.observed = past(grant.fact.observed);
      grant.fact.validUntil = past(grant.fact.validUntil);
    }
  }
  for (const plan of copy.plans ?? []) for (const v of plan.versions) {
    v.observed = past(v.observed);
    v.expires = past(v.expires);
    if (v.ended) v.ended = past(v.ended);
  }
  return copy;
}
