// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../start/route";
import { greeting, weekReply, settingsUrl } from "@/lib/whatsapp/week";

afterEach(() => vi.unstubAllEnvs());

it("uses the on-page week if the business channel is unavailable", () => {
  vi.stubEnv("WHATSAPP_NUMBER", "");
  expect(GET().headers.get("location")).toBe("/#whatsapp");
});

it("starts a private-data-free story in the configured WhatsApp chat", () => {
  for (const [k, v] of Object.entries({
    APP_SECRET: "s".repeat(32),
    VERIFY_TOKEN: "t".repeat(32),
    ACCESS_TOKEN: "a".repeat(32),
    DATA_KEY: "b".repeat(64),
    NUMBER: "49123456789",
    PHONE_NUMBER_ID: "123",
    GRAPH_VERSION: "v23.0",
  }))
    vi.stubEnv("WHATSAPP_" + k, v);
  const response = GET();
  const url = new URL(response.headers.get("location")!);
  expect(response.status).toBe(307);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(url.origin + url.pathname).toBe("https://wa.me/49123456789");
  expect(url.searchParams.get("text")).toBe(greeting);
  const monday = weekReply(greeting)!;
  const tuesday = weekReply("", monday.buttons![0].id)!;
  const wednesday = weekReply("", tuesday.buttons![0].id)!;
  for (const [i, choice] of wednesday.buttons!.entries()) {
    const thursday = weekReply("", choice.id)!;
    const friday = weekReply("", thursday.buttons![0].id)!;
    expect(friday.text).toContain(i === 0 ? "Walskelett" : "Planetarium");
    expect(friday.text).toContain(settingsUrl);
    expect(friday.buttons).toBeUndefined();
    for (const entry of [monday, tuesday, wednesday, thursday, friday]) {
      expect(entry.text.length).toBeLessThan(1024);
      for (const b of entry.buttons ?? [])
        expect(b.title.length).toBeLessThanOrEqual(20);
    }
  }
  expect(weekReply("Private Angaben")).toBeUndefined();
  expect(weekReply("", "week:88:stars")).toBeUndefined();
});
