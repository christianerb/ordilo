import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi, it, expect, afterEach } from "vitest";
import { emptyPlan } from "@/lib/week/model";
import { weekView } from "@/lib/week/view";
import { parseFood } from "@/lib/week/food";
import { FamilyWeek } from "./week-client";

const { removeChannel } = vi.hoisted(() => ({ removeChannel: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    removeChannel,
    channel: () => ({
      on() {
        return this;
      },
      subscribe() {
        return this;
      },
    }),
  }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("navigates the live plan and checks out an item without sending the product name", async () => {
  vi.stubEnv("FAMILY_MEMORY_KEY", "a".repeat(64));
  const plan = emptyPlan();
  plan.manual.push({ ...parseFood("2 l Milch"), id: "extra" });
  const view = () =>
    weekView(
      { plan, duplicate: false, revision: null, legacy: null },
      { events: [], members: [], today: "2026-03-23", start: "2026-03-23", actor: "u", id: "op" },
    );
  const request = vi.fn().mockImplementation(async (_url: string, options: RequestInit) => {
    if (options.method === "POST") plan.manual = [];
    return { ok: true, json: async () => view() };
  });
  vi.stubGlobal("fetch", request);
  const { unmount } = render(<FamilyWeek family="f" actor="u" />);
  fireEvent.click(await screen.findByRole("button", { name: /^Einkauf/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: /2 l Milch/ }));
  await waitFor(() => expect(screen.getByText(/Nichts offen/)).toBeInTheDocument());
  expect(request.mock.lastCall?.[1].body).not.toContain("Milch");
  fireEvent.click(screen.getByRole("button", { name: "Kochbuch" }));
  expect(screen.getByText("Zitronen-Spaghetti")).toBeInTheDocument();
  unmount();
  expect(removeChannel).toHaveBeenCalled();
});
