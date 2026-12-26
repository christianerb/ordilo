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
