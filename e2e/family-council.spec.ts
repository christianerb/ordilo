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
