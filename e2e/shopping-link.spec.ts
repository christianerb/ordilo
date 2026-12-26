import { test, expect } from "@playwright/test";

test("a guest can buy from a phone without an account, and loses the list on revocation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const token = "e".repeat(64),
    ticket = "c".repeat(64);
  const items = [
    { ticket, label: "500 g Tomaten", group: "Obst & Gemüse" },
    { ticket: "a".repeat(64), label: "Brot", group: "Backwaren" },
  ];
  const requests: string[] = [];
  let revoked = false;
  let edits = 0;
  page.on("request", (r) => requests.push(r.url().split("#")[0]));
  await page.route("**/api/shopping-link", async (route) => {
    const req = route.request();
    expect(req.method()).toBe("POST");
    expect(req.headers().referer).toBeUndefined();
    const body = req.postDataJSON();
    expect(body.token).toBe(token);
    if (revoked) return route.fulfill({ status: 403, json: {} });
    if (body.change) {
      expect(body.change.item).toBe(ticket);
      expect(body.change.id).toBeTruthy();
      edits++;
      items.shift();
    }
    await route.fulfill({
      json: { through: "2027-01-03", expires: new Date(Date.now() + 3600000).toISOString(), items },
    });
  });
  await page.goto("/einkauf#" + token);
  await expect(page.getByRole("heading", { name: "2 noch offen" })).toBeVisible();
  expect(await page.locator("body").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByRole("button", { name: "500 g Tomaten" }).click();
  await expect(page.getByRole("heading", { name: "1 noch offen" })).toBeVisible();
  expect(edits).toBe(1);
  revoked = true;
  await page.getByRole("button", { name: "Aktualisieren" }).click();
  await expect(page.getByRole("heading", { name: "Link nicht mehr gültig" })).toBeVisible();
  await expect(page.getByText("Brot")).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe("");
  expect(requests.some((r) => r.includes(token))).toBe(false);
});
