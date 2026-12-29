import { expect, test } from "@playwright/test";

test("school pickup confirmations stay with the selected day and time", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/ratgeber#helfer");
  await page.getByRole("link", { name: "Schulstart – wer holt ab?" }).click();
  await expect(page).toHaveURL(/schulanfang-checkliste#helfer$/);
  const helper = page.locator("#helfer");
  const status = helper.getByRole("status");
  const boxes = helper.getByRole("checkbox");
  const day = (name: string) =>
    helper.getByRole("button", { name: new RegExp("^" + name + ",") });
  await expect(status).toContainText("45 Minuten");
  await expect(helper.getByText(/Wer übernimmt die Kinder/)).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(helper.getByText(/Noch nicht ausgefüllt/)).toHaveCount(5);
  await page.emulateMedia({ media: "screen" });

  for (const box of await boxes.all()) await box.check();
  await expect(day("Dienstag")).toHaveAccessibleName("Dienstag, geklärt");
  await expect(status).toContainText(
    "Dienstag ist nach deinen Angaben geklärt",
  );
  expect(
    await helper.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await day("Freitag").click();
  await helper.getByLabel("Schulschluss").fill("1200");
  await helper.getByLabel("Abholung").fill("1200");
  await expect(boxes).toHaveCount(2);
  await expect(helper.getByText(/Kannst du am Freitag um 12:00/)).toBeVisible();
  await day("Dienstag").click();
  await expect(boxes.first()).toBeChecked();
  await helper.getByLabel("Mittagessen").fill("1245");
  await expect(boxes.first()).not.toBeChecked();
  await expect(boxes.nth(1)).toBeChecked();
  await helper.getByLabel("Abholung").fill("1600");
  await expect(helper.locator("input:checked")).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  await expect(helper.getByText(/Noch nicht ausgefüllt/)).toHaveCount(3);
  await expect(helper.getByText(/Abholung 16:00 Uhr/)).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await page.reload();
  await expect(day("Freitag")).toHaveAccessibleName("Freitag, unbearbeitet");
  await helper.getByRole("button", { name: "Beispielzeiten löschen" }).click();
  await expect(day("Dienstag")).toHaveAccessibleName("Dienstag, unbearbeitet");
  await expect(helper.getByLabel("Schulschluss")).toHaveValue("");
});
