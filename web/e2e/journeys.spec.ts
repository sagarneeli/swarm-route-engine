import { expect } from "@playwright/test";
import { besideStart, button, city, finish, headline, open, tab, test, trip } from "./helpers";

test("a first visit leads to the rerouting moment", async ({ page }) => {
  await open(page);
  await expect(city(page)).toHaveValue("boston");
  await button(page, "Close one now").click();
  await expect(trip(page)).toHaveValue("");
  await finish(page);
  await expect(headline(page)).toContainText(/Ants (found|are)/);
  await tab(page, "Progress");
  await expect(page.getByRole("table", { name: "After the last road change" })).toContainText("Trail cleared");
  await button(page, "Undo").click();
  await expect(button(page, "Undo")).toBeDisabled();
});

test("closing and slowing a road on the map", async ({ page }) => {
  await open(page);
  await button(page, "Pause").click();
  await button(page, "Close road").click();
  const spot = await besideStart(page);
  await page.mouse.click(spot.x, spot.y);
  await tab(page, "Edit");
  const changes = page.getByRole("listitem").filter({ hasText: /^(Closed|2x slower):/ });
  await expect(changes).toHaveCount(1);
  await expect(changes).toContainText("Closed");
  await button(page, "Undo").click();
  await expect(changes).toHaveCount(0);
});

test("the prepared road closure finishes with both kinds of ants compared", async ({ page }) => {
  await open(page);
  await trip(page).selectOption("roadblock");
  await finish(page);
  await tab(page, "Progress");
  await expect(page.getByRole("table", { name: "After the last road change" })).toContainText("Trail kept");
});

test("deliveries can be planned and edited", async ({ page }) => {
  await open(page);
  await trip(page).selectOption("deliveries");
  await expect(page.locator(".station.stop")).toHaveCount(10);
  await expect(headline(page)).toContainText("optimal order");
  await tab(page, "Edit");
  await button(page, "Remove stop 3").click();
  await expect(page.locator(".station.stop")).toHaveCount(9);
});

test("the server agrees with the browser", async ({ page, allowErrors }) => {
  // A busy reply is fine here and is tried again.
  allowErrors.on = true;
  await open(page);
  await finish(page);
  await tab(page, "Progress");
  // Other tests share the server, so it may be busy for a moment.
  await expect(async () => {
    await button(page, "Check on server").click();
    await expect(page.getByText(/exactly the same time/)).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 30_000 });
});

test("a shared link replays the same run", async ({ page, context }) => {
  await open(page);
  await trip(page).selectOption("roadblock");
  await finish(page);
  const result = await headline(page).innerText();
  const other = await context.newPage();
  await other.goto(page.url());
  await finish(other);
  expect(await headline(other).innerText()).toBe(result);
});

test("a damaged link explains itself and loads Boston", async ({ page }) => {
  await open(page, "/#city=london&map=zzz&route=1_2");
  await expect(page.getByRole("alert")).toContainText("Showing Boston instead.");
  await expect(city(page)).toHaveValue("boston");
});

test("switching cities in the middle of a run starts clean", async ({ page }) => {
  await open(page);
  await trip(page).selectOption("roadblock");
  await city(page).selectOption("london");
  await city(page).selectOption("manhattan");
  await expect(page).toHaveURL(/city=manhattan/);
  await expect(trip(page)).toHaveValue("roadblock");
  await finish(page);
  await expect(headline(page)).toContainText(/Ants (found|are)/);
});

test("everything important works from the keyboard", async ({ page }) => {
  await open(page);
  await city(page).focus();
  await page.keyboard.type("Lon");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/city=london/);
  await tab(page, "Edit");
  await page.getByRole("searchbox", { name: "Find a street" }).focus();
  await page.keyboard.type("westminster bridge road");
  const close = button(page, "Close Westminster Bridge Road");
  await close.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listitem").filter({ hasText: "Closed: Westminster Bridge Road" }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Edit" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Copilot" })).toBeFocused();
});

test("reduced motion waits for the visitor", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(headline(page)).toHaveText("Press Run to release the ants.");
  await button(page, "Step").click();
  await expect(headline(page)).toContainText("Ants are");
});

test("opening the details keeps the whole trip in view", async ({ page }) => {
  await open(page);
  await tab(page, "Progress");
  await expect(async () => {
    const map = (await page.locator(".map").boundingBox())!;
    for (const end of [".start", ".finish"]) {
      const pin = (await page.locator(`.station${end}`).boundingBox())!;
      expect(pin.y).toBeGreaterThanOrEqual(map.y);
      expect(pin.y + pin.height).toBeLessThanOrEqual(map.y + map.height);
    }
  }).toPass({ timeout: 5000 });
});

test("the map keeps its size when a run ends", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-light");
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  const height = async () => (await page.locator(".controls").boundingBox())!.height;
  await expect(button(page, "Pause")).toBeVisible();
  const running = await height();
  expect(running, "one row of controls").toBeLessThan(80);
  await finish(page);
  expect(await height()).toBe(running);
});
