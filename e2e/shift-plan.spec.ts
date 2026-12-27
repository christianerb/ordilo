import { expect, test } from "@playwright/test";

test("both shift weeks show who picks up on a narrow phone", async ({
  page,
}) => {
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

test("the fillable shift workbook is available without signing in", async ({
  page,
  request,
}) => {
  const path = "/ratgeber/vorlagen/schichtplan-eltern.pdf";
  const guide = "/ratgeber/wochenplanung-berufstaetige-eltern";
  for (const route of ["/ratgeber", guide]) {
    await page.goto(route);
    await expect(page.locator(`a[download][href="${path}"]`)).toBeVisible();
  }
  const schema = JSON.parse(
    (await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent())!,
  );
  expect(schema["@graph"]).toContainEqual(
    expect.objectContaining({
      "@type": "BlogPosting",
      hasPart: expect.objectContaining({ url: "https://ordilo.de" + path }),
    }),
  );
  const response = await request.get(path, { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/pdf");
  const pdf = (await response.body()).toString("latin1");
  expect(pdf.startsWith("%PDF-")).toBe(true);
  expect(pdf).toContain("/AcroForm");
  expect(await (await request.get("/llms.txt")).text()).toContain(
    "https://ordilo.de" + path,
  );
});

test("families can check the train and print their plan on a narrow phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/ratgeber");
  await page.getByRole("link", { name: "Kita-Abfahrtsrechner" }).click();
  const url = /wochenplanung-berufstaetige-eltern#helfer$/;
  await expect(page).toHaveURL(url);
  const planner = page.locator("#helfer");
  await expect(
    planner.getByRole("heading", { name: "Kita-Abfahrtsrechner" }),
  ).toBeInViewport();
  await planner
    .getByRole("checkbox", { name: "Mit Bus oder Bahn planen" })
    .check();
  await expect(planner.getByRole("status")).toContainText("15:26 Uhr");
  await planner.getByLabel(/Feierabend/).fill("1532");
  await expect(planner.getByRole("status")).toContainText("6 Minuten zu spät");
  await expect(page).toHaveURL(url);
  expect(
    await planner.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("h1")).toBeHidden();
  await expect(
    planner.getByText("Wer klärt bis wann die Vertretung?"),
  ).toBeVisible();
  await expect(planner.getByText("15:32 Uhr", { exact: true })).toBeVisible();
  await expect(planner.getByRole("status")).toContainText("15:26 Uhr");
  await page.emulateMedia({ media: "screen" });
  await planner.getByText("Zurücksetzen").click();
  await expect(planner.getByRole("status")).toContainText("15:30 Uhr");
});

test("the weekly guide links to the same keyboard-accessible departure planner", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/ratgeber/wochenplan-familie");
  const guide = "/ratgeber/wochenplanung-berufstaetige-eltern";
  await page.getByRole("link", { name: "Kita-Abfahrtsrechner" }).click();
  await expect(page).toHaveURL(guide + "#helfer");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://ordilo.de" + guide,
  );
  await expect(
    page
      .locator("#rueckwaerts")
      .getByRole("link", { name: "Kita-Abfahrtsrechner" }),
  ).toHaveAttribute("href", "#helfer");
  const tool = page.getByRole("region", { name: "Kita-Abfahrtsrechner" });
  const transit = tool.getByRole("checkbox", {
    name: "Mit Bus oder Bahn planen",
  });
  await transit.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  const departure = tool.getByLabel("Abfahrt laut Fahrplan");
  await expect(departure).toBeFocused();
  await departure.selectText();
  await page.keyboard.type("1539");
  await expect(tool.getByRole("status")).toContainText("spätestens 15:38 Uhr");
  await departure.clear();
  await expect(departure).toHaveAccessibleDescription(
    "Uhrzeit als HH:MM eingeben.",
  );
});
