// @vitest-environment node
import { expect, it } from "vitest";
import { inspectSandbox } from "../sandbox-reader";

it.runIf(process.env.ORDILO_SANDBOX_TEST === "1")("renders the public price page in an isolated VM", async () => {
  const page = await inspectSandbox("https://www.miniatur-wunderland.de/besuchen/planen/preise/", AbortSignal.timeout(32000));
  expect(page.includes("Schulgruppen")).toBe(true);
}, 40000);
