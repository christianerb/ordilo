import { expect, it, vi } from "vitest";
import { fixtureTask } from "@/lib/ai/evals/agent-dialog";
import { firstStep, stepRequest } from "../first-step";
import { socialTurn } from "../voice";

const now = new Date("2026-07-11T22:15:00Z");
const day = "2026-07-12";
const item = (n: number, title: string) => fixtureTask(n, title, day);
const reads = (tasks: ReturnType<typeof fixtureTask>[]) => ({
  list: vi.fn().mockResolvedValue({ tasks, nextOffset: null }),
  get: vi.fn(),
});

it("uses the Berlin day, looks beyond the preview and skips finished or unrelated items", async () => {
  const selected = item(11, "Rucksack packen\n  um 7:00!");
  const source = reads([
    { ...item(1, "Tickets kaufen um 6 Uhr"), status: "done" },
    fixtureTask(2, "Fahrt um 3 Uhr", "2026-07-11"),
    item(3, "Licht um 00:14 ausschalten"),
    ...Array.from({ length: 7 }, (_, i) => item(i + 4, "Los um 8 Uhr")),
    selected,
  ]);
  const result = await firstStep(source, now);
  expect(result.text).toBe("Rucksack packen um 7:00!");
  expect(result.refs).toEqual({
    visible: [selected],
    more: true,
    filter: { from: day, through: day, match: null },
  });
  expect(source.get).not.toHaveBeenCalled();
});
it("prefers an undated time over a past time and leaves ambiguous clocks intact", async () => {
  const earlier = item(1, "Brief um 0:05 einwerfen");
  expect((await firstStep(reads([earlier, item(2, "Turnbeutel suchen")]), now)).text).toBe(
    "Turnbeutel suchen.",
  );
  expect((await firstStep(reads([earlier]), now)).text).toContain("schon vorbei");
  expect((await firstStep(reads([item(3, "Um 7 Uhr oder um 8 Uhr fahren?")]), now)).text).toBe(
    "Um 7 Uhr oder um 8 Uhr fahren?",
  );
});
it("does not confuse unreadable tasks with an empty list", async () => {
  const source = reads([]);
  source.list.mockResolvedValueOnce({ error: "ACTION_FAILED" });
  expect((await firstStep(source, now)).text).toContain("nicht an deine Aufgaben");
  expect((await firstStep(source, now)).text).toContain("nichts mehr");
});
it("does not turn a mixed request or crisis into a task suggestion", () => {
  expect(socialTurn("Ich hab grad zu viel im Kopf.")).toBe("overwhelmed");
  expect(socialTurn("Ich habe den Überblick verloren und brauche dringend Hilfe")).toBeUndefined();
  expect(stepRequest("Ja, bitte lösche das")).toBeUndefined();
  expect(stepRequest("Ok, aber was ist mit den anderen?")).toBeUndefined();
  expect(stepRequest("Nur eine Sache bitte.")).toBe("accept");
});
