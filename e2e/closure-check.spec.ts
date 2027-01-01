import { expect, test } from "@playwright/test";

test("families can check two closure gaps independently and print the selected week", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/ratgeber#helfer");
  await page
    .getByRole("link", { name: "Schließtage planen", exact: true })
    .click();
  await expect(page).toHaveURL(/familienkalender-organisieren#helfer$/);
  const plan = page.locator("#helfer");
  await plan.getByLabel("Abfahrt").fill("0630");
  await plan.getByLabel("Rückkehr").fill("1430");
  await plan.getByRole("button", { name: "Sams Woche" }).click();
  await expect(plan.getByRole("status")).toContainText("45 Min. offen");
  await plan.getByRole("button", { name: /Freitag, 20 Min/ }).click();
  const extended = plan.getByLabel("Betreuungszeit 2 fest zugesagt");
  await extended.focus();
  await page.keyboard.press("Space");
  await expect(plan.getByRole("status")).toContainText(
    "Die ganze Zeit ist abgedeckt",
  );
  expect(
    await plan.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.emulateMedia({ media: "print" });
  await expect(plan.getByText("45 Min. offen", { exact: true })).toBeVisible();
  await expect(
    plan
      .getByText("Freitag", { exact: true })
      .locator("..")
      .getByText("abgedeckt"),
  ).toBeVisible();
  await expect(
    plan.getByText("Unbestätigt · 06:20 bis 07:15 Uhr"),
  ).toBeVisible();
  await expect(plan.locator("input:visible")).toHaveCount(0);
  await page.emulateMedia({ media: "screen" });
  await plan.getByRole("button", { name: "Meine Woche" }).click();
  await expect(plan.getByLabel("Abfahrt")).toHaveValue("06:30");
  await plan.getByLabel("Keine Betreuung nötig").check();
  await expect(plan.getByRole("status")).toContainText("keine Betreuung");
  await page.reload();
  await expect(plan.getByLabel("Abfahrt")).toHaveValue("");
});
