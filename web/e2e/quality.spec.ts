import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { button, finish, headline, open, tab, test, trip } from "./helpers";

test("every main screen passes accessibility checks and fits its width", async ({ page }) => {
  test.slow();
  await open(page);
  const check = async (screen: string) => {
    // Colors fade after a click, and axe would read a half-finished fade as low contrast.
    await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const fades = document.getAnimations().filter((a) => a instanceof CSSTransition);
      await Promise.allSettled(fades.map((a) => a.finished));
    });
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${screen}: ${v.id} ${v.nodes[0].html}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  };
  await check("first visit");
  await button(page, "Slow road").click();
  await check("slow road tool");
  await trip(page).selectOption("roadblock");
  await finish(page);
  for (const name of ["Progress", "Edit", "Copilot"] as const) {
    await tab(page, name);
    await check(name);
  }
  await trip(page).selectOption("deliveries");
  await expect(page.locator(".station.stop")).toHaveCount(10);
  await tab(page, "Edit");
  await check("deliveries");
});

test("frame times show only when asked for", async ({ page }) => {
  await open(page);
  await expect(page.getByLabel("Frame times")).toHaveCount(0);
  await open(page, "/?perf=1");
  await expect(page.getByLabel("Frame times")).toContainText(/ants.*p95 \d/i);
  await expect(headline(page)).toBeVisible();
});
