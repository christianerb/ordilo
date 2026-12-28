// @vitest-environment node
import { expect, it } from "vitest";
import { agentGuides } from "../agent-guides";
import { getGuide } from "../guides";
import { quickRequest } from "@/lib/agent/quick";
import { parseProactiveCommand } from "@/lib/whatsapp/proactive";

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
  for (const text of reminders) {
    expect(quickRequest(text, "2026-12-10T12:00:00Z")?.kind, text).toBe(
      "reminder",
    );
  }
  for (const text of briefings) {
    expect(parseProactiveCommand(text), text).toBeDefined();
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
