import { expect, test } from "@playwright/test";

test("parents can plan and print a follow-up without sharing the daycare notice", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/ratgeber#helfer");
  await page
    .getByRole("link", { name: "Rückrufplan bei Kita-Ausfall", exact: true })
    .click();
  await expect(page).toHaveURL(/mental-load-alleinerziehend#helfer$/);
  const plan = page.locator("section#helfer");
  await expect(plan).toBeInViewport();
  await expect(plan.getByRole("status")).toContainText("09:10");
  for (const time of await plan.getByRole("status").locator("strong").all()) {
    expect(
      await time.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      }),
    ).toBe(1);
  }
  await plan.getByLabel("Was meldet die Kita?").selectOption("opening");
  await expect(plan.getByLabel("Geöffnet ab")).toHaveValue("");
  await expect(plan.getByText("Bitte kopieren")).toHaveCount(0);
  await plan.getByLabel("Geöffnet ab").fill("11:15");
  await plan.getByLabel("Rückruf bis").fill("0955");
  await plan.getByLabel("Danach warten").selectOption("15");
  await expect(plan.getByRole("status")).toContainText("10:10");
  await expect(
    plan.getByText("Erinnere mich heute um 10:10 Uhr an den Rückruf."),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.emulateMedia({ media: "print" });
  await expect(
    plan.getByText(/Die Kita öffnet heute erst um 11:15/),
  ).toContainText("10:10 Uhr");
  await expect(plan.getByText("Bitte kopieren")).toBeHidden();
  await expect(page.locator("article h1")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.reload();
  await expect(plan.getByLabel("Nächste Info um")).toHaveValue("10:00");
  await expect(plan.getByRole("status")).toContainText("09:10");
});
