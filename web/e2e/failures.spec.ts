import { expect } from "@playwright/test";
import { button, city, finish, headline, open, tab, test } from "./helpers";

test.beforeEach(({ allowErrors }) => void (allowErrors.on = true));

test("without the server, the ants still run", async ({ page }) => {
  await page.route("**/v1/**", (r) => r.abort());
  await open(page);
  await finish(page);
  await tab(page, "Progress");
  await button(page, "Check on server").click();
  await expect(page.getByText(/server cannot be reached/)).toBeVisible();
  await tab(page, "Copilot");
  await button(page, "How close is this to the best?").click();
  await expect(page.getByRole("alert")).toContainText("cannot be reached");
});

test("without map tiles, streets are still drawn", async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await open(page);
  await expect(page.getByText(/Water and street names are unavailable/)).toBeVisible();
  await expect(headline(page)).toContainText("Ants");
});

test("one lost map tile does not say the map is unavailable", async ({ page }) => {
  let lost = false;
  await page.route("https://tiles.openfreemap.org/planet/**/*.pbf", async (r) => {
    if (!lost) {
      lost = true;
      return r.abort();
    }
    // The other tiles arrive after the failure.
    await new Promise((done) => setTimeout(done, 500));
    return r.continue();
  });
  const warned = page.waitForEvent("console", (m) => m.type() === "warning");
  const loaded = page.waitForResponse((r) => r.url().endsWith(".pbf") && r.url().includes("/planet/") && r.ok());
  await open(page);
  await Promise.all([warned, loaded]);
  await expect(page.getByText(/Water and street names are unavailable/)).toBeHidden();
});

test("a failed city download keeps the current city", async ({ page }) => {
  await open(page);
  await page.route("**/london*.graph", (r) => r.abort());
  await city(page).selectOption("london");
  await expect(page.getByRole("alert")).toContainText("London could not be downloaded");
  await expect(city(page)).toHaveValue("boston");
});

test("the question limit shows when to retry", async ({ page }) => {
  const message = "You can ask 5 questions an hour. Try again in 42 min.";
  await page.route("**/v1/copilot", (r) => r.fulfill({ status: 429, json: { error: { code: "question_limit", message } } }));
  await open(page);
  await tab(page, "Copilot");
  await button(page, "How close is this to the best?").click();
  await expect(page.getByRole("alert")).toHaveText(message);
});
