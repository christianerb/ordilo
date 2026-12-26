import { it, expect, vi, afterEach } from "vitest";
const init = vi.hoisted(() => vi.fn());
vi.mock("@sentry/nextjs", () => ({
  init,
  replayIntegration: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
}));
afterEach(() => {
  history.replaceState(null, "", "/");
  vi.resetModules();
  init.mockClear();
});
it("never initializes browser tracing or session replay on a guest link", async () => {
  history.replaceState(null, "", "/einkauf#" + "a".repeat(64));
  await import("../../instrumentation-client");
  expect(init).not.toHaveBeenCalled();
});
it("keeps telemetry available on regular application pages", async () => {
  history.replaceState(null, "", "/aufgaben");
  await import("../../instrumentation-client");
  expect(init).toHaveBeenCalledOnce();
});
