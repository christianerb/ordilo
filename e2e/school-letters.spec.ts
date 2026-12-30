import { expect, test } from "@playwright/test";

test("parents can check a letter locally and print just the selected plan", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/ratgeber#helfer");
  await page
    .getByRole("link", { name: "Elternbrief-Check", exact: true })
    .click();
  await expect(page).toHaveURL(/kita-schulbriefe-organisieren#helfer$/);
  const check = page.locator("#helfer");
  const receipt = check.getByRole("checkbox", { name: /^Empfang bestätigen/ });
  await receipt.focus();
  await page.keyboard.press("Space");
  await check.getByLabel("Antwort geben").check();
  await check.getByRole("checkbox", { name: /^Den Erhalt/ }).check();
  await expect(check.getByRole("status")).toContainText("1 von 2 offen");
  await check.getByRole("button", { name: "Lesefest" }).click();
  await expect(check.getByLabel(/19. Januar/)).not.toBeChecked();
  await check.getByRole("button", { name: "Mein Brief" }).click();
  await page.emulateMedia({ media: "print" });
  await expect(check.getByText(/Wer übernimmt welche Rückgabe/)).toBeVisible();
  await expect(check.getByText(/Die Antwort fristgerecht/)).toBeVisible();
  await expect(
    check.getByText("Empfang bestätigen", { exact: true }),
  ).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await expect(
    check.getByRole("checkbox", { name: /^Den Erhalt/ }),
  ).toBeChecked();
  await check.locator("summary").click();
  await expect(
    check.getByRole("link", { name: "WhatsApp-Erinnerung" }),
  ).toHaveAttribute(
    "href",
    "/ratgeber/whatsapp-erinnerung-einstellen#beispiele",
  );
  expect(
    await check.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.reload();
  await expect(receipt).not.toBeChecked();
});
