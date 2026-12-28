import { family100 } from "./family-100";

// Aggregate only fixture categories, IDs and wall-clock timings. Never include chat content.
export function familyReport(scores: string[], times: number[]) {
  if (scores.length !== family100.length || times.length !== scores.length) throw Error("Incomplete family run");
  const rows = family100.map(({ group }, i) => ({ group, id: i + 1, ms: times[i], score: scores[i] }));
  const lines = [
    "### Familienwissen · 100 signierte Testfragen",
    "Lokale Laufzeit mit simuliertem Modell und Versand. Eine Modellübergabe bleibt unbewertet.",
    "",
    "| Gruppe | Treffer | Modell | Sonstige | Median | P95 | Offene IDs |",
    "|---|---:|---:|---:|---:|---:|---|",
  ];
  for (const group of [...new Set(rows.map(r => r.group)), "Gesamt"]) {
    const subset = rows.filter(r => group === "Gesamt" || r.group === group);
    const sorted = subset.map(r => r.ms).sort((a,b) => a-b);
    const quantile = (p: number) => sorted[Math.ceil(sorted.length * p)-1];
    const open = subset.filter(r => r.score !== "pass");
    const handoff = open.filter(r => r.score === "handoff").length;
    lines.push(`| ${group} | ${subset.length-open.length}/${subset.length} | ${handoff} | ${open.length-handoff} | ${quantile(.5)} ms | ${quantile(.95)} ms | ${open.map(r => r.id).join(", ") || "–"} |`);
  }
  return lines.join("\n") + "\n";
}
