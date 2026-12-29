import { test, expect } from "@playwright/test";
test("Świąteczna kartka na pulpicie", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-26T12:00:00Z"));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  const card = page.locator("#holiday");
  await expect(card).toBeVisible();
  await card.evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
  const ice = card.locator(".ice");
  const rect = (await ice.boundingBox())!;
  await page.mouse.move(rect.x + 4, rect.y + rect.height / 2);
  await page.mouse.move(rect.x + rect.width - 4, rect.y + rect.height / 2, {
    steps: 10,
  });
  await expect(ice.locator("canvas")).toBeHidden();
  const lights = () =>
    card
      .locator(".house")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-pressed") === "true"),
      );
  const start = await lights();
  await card.getByLabel("Dom 2", { exact: true }).click();
  expect(await lights()).toEqual(start.map((v, i) => (i < 3 ? !v : v)));
  await card.getByLabel("Dom 2", { exact: true }).click();
  expect(await lights()).toEqual(start);
  const target = await ice
    .locator("span")
    .evaluateAll((nodes) => nodes.map((n) => n.classList.contains("on")));
  for (let i = 0; i < 4 && !(await card.locator(".hint").isHidden()); i++) {
    await card.locator(".hint").click();
    await card.locator(".mark").click();
  }
  expect(await lights()).toEqual(target);
  await expect(card).toHaveClass(/won/);
  await card.locator(".again").click();
  await expect(ice.locator("canvas")).toBeVisible();
  await card.getByLabel("Zamknij życzenia").click();
  await expect(card).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await page.clock.setFixedTime(new Date("2027-01-06T23:00:00Z"));
  await page.reload();
  await expect(card).toBeHidden();
});
