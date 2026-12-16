// @vitest-environment node
import { expect, it } from "vitest";
import { screen } from "@/lib/mcp/consent";
import { GET } from "../font/route";

it("serves the consent font locally with scripts disabled", async () => {
  const response = screen("Ordilo", "");
  expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
  expect(response.headers.get("content-security-policy")).toContain("font-src 'self'");
  expect(await response.text()).toContain('url("/api/mcp/font")');
  const font = await GET();
  expect(font.headers.get("content-type")).toBe("font/ttf");
  expect((await font.arrayBuffer()).byteLength).toBeGreaterThan(0);
});
