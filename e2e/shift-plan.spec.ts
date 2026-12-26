import { expect, test } from "@playwright/test";

test("both shift weeks show who picks up on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/ratgeber/haushaltsplan-familie");
  await page.getByRole("link", { name: /Zwei Beispielwochen/ }).click();
  await expect(page).toHaveURL(/wochenplanung-berufstaetige-eltern#uebergabe$/);
  const weeks = page.locator("#uebergabe table");
  await expect(weeks).toHaveCount(2);
  await expect(weeks.first()).toContainText("Jo 16:10, zugesagt");
  await expect(weeks.last()).toContainText("Noch offen");
  for (const week of await weeks.all()) {
    const overflow = await week.evaluate(
      (table) => table.scrollWidth - table.parentElement!.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  }
});
