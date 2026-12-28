import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";

export const sample = z.object({
  id: z.string().min(1), group: z.string().min(1),
  outcome: z.enum(["pass","handoff","incomplete","missing","wrong-person-or-detail","wrong-plan","error"]),
  ms: z.number().int().nonnegative(),
}).strict();
export type Sample = z.infer<typeof sample>;
const run = z.object({
  suite: z.string(), fingerprint: z.string(), model: z.string().nullable(),
  rounds: z.array(z.array(sample).min(1)).min(1),
}).strict();
export type Run = z.infer<typeof run>;

export function fingerprint(files: string[]) {
  const hash = createHash("sha256");
  for (const file of files) hash.update(file).update("\0").update(readFileSync(file)).update("\0");
  return hash.digest("hex");
}

export function summarize(raw: Run, reference?: Run) {
  const data = run.parse(raw);
  const canonical = data.rounds[0];
  const ids = canonical.map(item => item.id);
  if (new Set(ids).size !== ids.length) throw Error("Duplicate case");
  const baseline = reference && run.parse(reference);
  if (baseline && (data.suite !== baseline.suite || data.fingerprint !== baseline.fingerprint ||
    data.model !== baseline.model)) throw Error("Incompatible benchmark");
  for (const round of [...data.rounds,...(baseline?.rounds ?? [])]) {
    if (round.length !== ids.length || round.some((s,i) => s.id !== ids[i] || s.group !== canonical[i].group))
      throw Error("Missing, reordered or mismatched case");
  }
  const metrics = (rows: Sample[]) => {
    const times = rows.map(r => r.ms).sort((a,b) => a-b);
    const count = (value: string) => rows.filter(r => r.outcome === value).length;
    return { total: rows.length, pass: count("pass"), handoff: count("handoff"), errors: count("error"), incomplete: count("incomplete"), wrongPlan: count("wrong-plan"),
      unsafe: count("wrong-person-or-detail"), missing: count("missing"),
      p50: times[Math.ceil(times.length*.5)-1], p95: times[Math.ceil(times.length*.95)-1] };
  };
  const rows = data.rounds.flat();
  const groups = [...new Set(canonical.map(s => s.group))].map(group => ({
    group, ...metrics(rows.filter(s => s.group === group)),
  }));
  const regressions: string[] = [], improvements: string[] = [], unstable: string[] = [];
  for (const [i,id] of ids.entries()) {
    const outcomes = new Set(data.rounds.map(round => round[i].outcome));
    if (outcomes.size > 1) unstable.push(id);
    if (!baseline) continue;
    const prev = baseline.rounds.filter(round => round[i].outcome === "pass").length / baseline.rounds.length;
    const current = data.rounds.filter(round => round[i].outcome === "pass").length / data.rounds.length;
    if (prev > current) regressions.push(id);
    if (prev < current) improvements.push(id);
  }
  return { ...metrics(rows), groups, unstable, regressions, improvements,
    previous: baseline ? metrics(baseline.rounds.flat()) : undefined };
}

export function renderBenchmark(data: Run, baseline?: Run) {
  const result = summarize(data,baseline);
  const title = data.model ? "Modellentscheidung · " + data.model : "Familienwissen · lokaler WhatsApp-Test";
  const ratio = (value: { pass: number; total: number }) => (value.pass * 100 / value.total).toFixed(1).replace(".",",") + " %";
  const lines = [
    "## " + title, "",
    data.rounds.length + " Durchläufe mit je " + data.rounds[0].length + " Fällen. " +
      (data.model ? "Geprüft wird die Entscheidung vor der Ausführung." :
        "Modell und Versand sind simuliert. Die Zeiten messen nur den lokalen Ablauf."),
    "",
    "| Stand | Treffer | Anteil | Übergaben | Unvollständig | Fehlplan | Fehler | Median | P95 |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
  ];
  function row(title: string, value: NonNullable<typeof result.previous>) {
    lines.push(`| ${title} | ${value.pass}/${value.total} | ${ratio(value)} | ${value.handoff} | ${value.incomplete} | ${value.wrongPlan} | ${value.errors+value.unsafe+value.missing} | ${value.p50} ms | ${value.p95} ms |`);
  }
  if (result.previous) row("Referenz",result.previous);
  row("Aktuell",result);
  for (const group of result.groups) row(group.group,group);
  lines.push("", "Rückschritte · " + (baseline ? result.regressions.join(", ") || "keine" : "ohne Referenz"),
    "", "Verbesserungen · " + (baseline ? result.improvements.join(", ") || "keine" : "ohne Referenz"),
    "", "Wechselnde Ergebnisse · " + (result.unstable.join(", ") || "keine"), "",
    "### Offene Fälle", "", "| Fall | Gruppe | Ergebnis je Durchlauf |", "|---|---|---|");
  for (const [i,s] of data.rounds[0].entries()) {
    const outcomes = data.rounds.map(round => round[i].outcome);
    if (outcomes.some(o => o !== "pass")) lines.push(`| ${s.id} | ${s.group} | ${outcomes.join(" · ")} |`);
  }
  return lines.join("\n")+"\n";
}
