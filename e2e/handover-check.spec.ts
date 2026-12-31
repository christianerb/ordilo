import { test, expect } from "@playwright/test";

test("a grandparent handover stays local and separate from the printed emergency folder", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const path = "/ratgeber/notfallordner-familie#zeitcheck";
  await page.goto(path);
  const check = page.locator("#zeitcheck");
  const status = check.getByRole("status");
  const confirm = check.getByRole("checkbox");
  await expect(status).toContainText("15 Minuten offen");
  await check.getByRole("button", { name: "Eigene Zeiten eintragen" }).click();
  await expect(check.getByLabel("Schichtende")).toBeFocused();
  await check.getByLabel("Schichtende").fill("1645");
  await check.getByLabel("Weg in Minuten").fill("30");
  await check.getByLabel("Betreuung bis").fill("1700");
  await expect(confirm).toBeDisabled();
  await check.getByLabel("Vertretung von").fill("1705");
  await check.getByLabel("Vertretung bis").fill("1710");
  await expect(status).toContainText("15 Minuten offen");
  await confirm.check();
  await expect(status).toContainText(
    "von 17:00 bis 17:05 Uhr und von 17:10 bis 17:15 Uhr",
  );
  await expect(page).toHaveURL(path);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.emulateMedia({ media: "print" });
  await expect(check).toBeHidden();
  await expect(page.locator("#helfer")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await page.reload();
  await expect(confirm).not.toBeChecked();
  await expect(check.getByLabel("Vertretung von")).toHaveValue("16:50");
});
