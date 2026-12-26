import { afterEach, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PersonalSources } from "../personal-sources";

afterEach(() => vi.unstubAllGlobals());
it("lists configured scopes separately and can forget a source after configuration is removed", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ linked: ["gmail"], available: ["outlook-calendar"] }))
    .mockResolvedValueOnce(Response.json({ linked: [] }));
  vi.stubGlobal("fetch", request);
  render(<PersonalSources binding="binding" />);
  fireEvent.click(await screen.findByRole("button", { name: "Gmail trennen" }));
  expect(await screen.findByRole("button", { name: "Outlook Kalender verbinden" })).toBeEnabled();
  expect(request.mock.calls[1][1].body).toBe(JSON.stringify({ binding: "binding", source: "gmail", operation: "disconnect" }));
  expect(screen.queryByText(/Gmail/)).toBeNull();
});
