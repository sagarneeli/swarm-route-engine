import { expect } from "@playwright/test";
import { button, open, tab, test } from "./helpers";

const event = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const settings = { ants: 200, iterations: 60, alpha: 1, beta: 2, evaporation: 0.3, seed: 1 };

test("an answer cites its runs, and its settings can be applied and undone", async ({ page }) => {
  const body = [
    event("step", { id: "scenario", label: "Running your scenario", status: "done", factIds: ["f1"] }),
    event("token", { text: "The best possible route takes 371.4 seconds [f1]." }),
    event("proposal", { settings, baselineCostS: 384, proposedCostS: 371, factIds: ["f1"] }),
    event("done", { source: "model", facts: [{ id: "f1", text: "The best possible route takes 371.4 seconds." }] }),
  ].join("");
  await page.route("**/v1/copilot", (r) => r.fulfill({ contentType: "text/event-stream", body }));
  await open(page);
  await tab(page, "Copilot");
  await expect(page.getByText(/sent to an AI provider/)).toBeVisible();
  await page.getByRole("textbox", { name: "Ask about this trip" }).fill("How good is it?");
  await button(page, "Ask").click();
  await button(page, "Fact 1").click();
  await expect(page.locator(".facts li").first()).toBeFocused();
  await button(page, "Apply settings").click();
  await expect(page).toHaveURL(/run=200_60_1_2_0\.3_1/);
  await page.locator(".proposal").getByRole("button", { name: "Undo" }).click();
  await expect(page).toHaveURL(/run=200_60_1_4_0\.1_1/);
});

test("without a model, the real server writes a computed summary", async ({ page }, info) => {
  // The server allows five questions an hour, so one project asks for all of them.
  test.skip(info.project.name !== "desktop-light");
  test.skip(!!process.env.HAS_MODEL, "this server has a model");
  await open(page);
  await tab(page, "Copilot");
  await button(page, "Would other settings do better?").click();
  await expect(page.getByRole("heading", { name: "Computed summary" })).toBeVisible();
  // The server stops testing settings after 6 seconds, so a slow machine shows fewer than 10.
  expect(await page.locator(".steps li").count()).toBeGreaterThan(2);
});
