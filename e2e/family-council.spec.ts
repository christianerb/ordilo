import { expect, test } from "@playwright/test";

test("the family council keeps minutes and weekdays on one line on small phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/ratgeber/familienrat-ablauf#turnbeutel");
  await page.evaluate(() => document.fonts.ready);
  for (const section of ["#ablauf", "#turnbeutel"]) {
    const table = page.locator(section + " table");
    await expect(table).toBeVisible();
    expect(
      await table.evaluate((node) => node.scrollWidth <= node.parentElement!.clientWidth),
    ).toBe(true);
    const splitLabels = await table.locator("tr > :first-child").evaluateAll((cells) =>
      cells.filter((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getClientRects().length > 1;
      }).map((cell) => cell.textContent),
    );
    expect(splitLabels).toEqual([]);
  }
});

test("the council keeps personal choices private when printing an example", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/ratgeber#helfer");
  await page.getByRole("link", { name: "Familienrat-Rückblick", exact: true }).click();
  await expect(page).toHaveURL(/familienrat-ablauf#helfer$/);
  const check = page.locator("#helfer");
  const button = (name: string) => check.getByRole("button", { name });
  await button("Bild oder Routine").focus();
  await page.keyboard.press("Space");
  await check.getByRole("group", { name: /im Kopf/ }).getByText("Ja", { exact: true }).click();
  await check.getByRole("group", { name: /Hilfe gebeten/ }).getByText("Nein", { exact: true }).click();
  await expect(check.getByRole("status")).toContainText("stilles Nachprüfen");
  await button("Donnerstag").click();
  await page.emulateMedia({ media: "print" });
  await expect(check).toContainText("Knoten");
  await expect(check).not.toContainText("stilles Nachprüfen");
  await expect(check.getByText(/Unser nächster Versuch/)).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await button("Unser Fall").click();
  await expect(check.getByRole("status")).toContainText("stilles Nachprüfen");
  await page.reload();
  await expect(check.getByRole("status")).toContainText("Wählt zuerst");
});
