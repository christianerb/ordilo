import { it, vi, afterEach, expect } from "vitest";
import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import { ShoppingLink } from "./shopping-link";
const token = "b".repeat(64);
const cart = {
  through: "2026-03-29",
  expires: new Date(Date.now() + 900000).toISOString(),
  items: [{ ticket: "c".repeat(64), label: "1 l Milch", group: "Kühlregal" }],
};
afterEach(() => {
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});
it("needs no app session, never puts the secret in the network URL and clears revoked content", async () => {
  history.replaceState(null, "", "/einkauf#" + token);
  const request = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => cart })
    .mockResolvedValueOnce({ status: 403 });
  vi.stubGlobal("fetch", request);
  const { unmount } = render(<ShoppingLink />);
  fireEvent.click(await screen.findByRole("button", { name: "1 l Milch" }));
  await waitFor(() => expect(screen.getByText("Link nicht mehr gültig")).toBeInTheDocument());
  expect(screen.queryByText("1 l Milch")).toBeNull();
  expect(location.hash).toBe("");
  const [url, args] = request.mock.lastCall!;
  expect(url).toBe("/api/shopping-link");
  expect(args.credentials).toBe("omit");
  expect(args.referrerPolicy).toBe("no-referrer");
  expect(JSON.parse(args.body)).toMatchObject({ token, change: { item: cart.items[0].ticket } });
  unmount();
});
it("does not fetch an anonymous page preview without a valid fragment", () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<ShoppingLink />);
  expect(request).not.toHaveBeenCalled();
});
