import { expect, test } from "@playwright/test";

test("families can use and print a worksheet from the mobile guide index", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ratgeber");
  await page
    .getByRole("link", { name: "Mental-Load-Check", exact: true })
    .click();
  await expect(page).toHaveURL(/mental-load-familie#helfer$/);
  const check = page.locator("section#helfer");
  await expect(check).toBeInViewport();
  await check.getByRole("combobox").first().selectOption("Offen");
  await expect(check.getByRole("status")).toContainText("1 von 8");
  await check.getByRole("textbox").fill("Sam prüft die Post");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.emulateMedia({ media: "print" });
  await expect(check.getByText("Sam prüft die Post")).toBeVisible();
  await expect(page.locator("article h1")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await check.getByRole("button", { name: "Zurücksetzen" }).click();
  await expect(check.getByRole("textbox")).toHaveValue("");
  await expect(check.getByRole("status")).toContainText("0 von 8");
});

test("all family PDFs work without login and match the guide's structured data", async ({
  page,
  request,
}) => {
  await page.goto("/ratgeber#vorlagen");
  const paths = await page
    .locator("#vorlagen a[download]")
    .evaluateAll((anchors) => anchors.map((a) => a.getAttribute("href")));
  expect(paths.length).toBeGreaterThanOrEqual(3);
  for (const path of paths) {
    expect(path).toMatch(/^\/ratgeber\/vorlagen\/[a-z-]+\.pdf$/);
    const response = await request.get(path!, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/pdf");
    expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
  }
  await page.goto("/ratgeber/mental-load-familie");
  const href = await page
    .getByRole("link", { name: /PDF herunterladen/ })
    .getAttribute("href");
  expect(paths).toContain(href);
  const schema = JSON.parse(
    (await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent()) ?? "{}",
  );
  const article = schema["@graph"].find(
    (item: Record<string, string>) => item["@type"] === "BlogPosting",
  );
  expect(article.hasPart.url).toBe("https://ordilo.de" + href);
});
