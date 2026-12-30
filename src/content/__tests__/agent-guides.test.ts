// @vitest-environment node
import { expect, it } from "vitest";
import { agentGuides } from "../agent-guides";
import { getGuide } from "../guides";
import { masked } from "@/lib/agent/conversation";
import { scheduleCases } from "@/lib/ai/evals/initiative-cases";
import { scheduleOptOut } from "@/lib/whatsapp/proactive-schedule";

it("keeps the published WhatsApp examples usable by the agent", () => {
  const commands = agentGuides.flatMap((guide) =>
    guide.sections.flatMap(({ body }) =>
      body
        .split("\n")
        .filter((line) => line.startsWith("| "))
        .map((line) => line.split("|")[2].trim()),
    ),
  );
  const reminders = commands.filter((text) => text.startsWith("Erinnere mich"));
  const briefings = commands.filter((text) => /briefing/i.test(text));
  expect(reminders).toHaveLength(3);
  expect(briefings).toHaveLength(6);
  for (const text of reminders) expect(masked(text)).toBe(text);
  for (const text of briefings) {
    expect(masked(text)).toBe(text);
    if (!scheduleOptOut(text)) expect(scheduleCases.some(([input, expected]) => input === text && expected), text).toBe(true);
  }
});

it("resolves links inside the new articles", () => {
  for (const guide of agentGuides) {
    for (const { body } of guide.sections) {
      for (const [, slug] of body.matchAll(/\]\(\/ratgeber\/([\w-]+)\)/g)) {
        expect(getGuide(slug), slug).toBeDefined();
      }
    }
  }
});
