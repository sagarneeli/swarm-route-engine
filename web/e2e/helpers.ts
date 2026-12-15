import { expect, test as base, type Page } from "@playwright/test";

/** Every test fails if the page logs an error, unless the test causes one on purpose. */
export const test = base.extend<{ allowErrors: { on: boolean }; watch: void }>({
  allowErrors: async ({}, use) => use({ on: false }),
  watch: [
    async ({ page, allowErrors }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      await use();
      if (!allowErrors.on) expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const headline = (page: Page) => page.locator(".headline");
export const trip = (page: Page) => page.getByLabel("Trip", { exact: true });
export const city = (page: Page) => page.getByLabel("City", { exact: true });

export async function open(page: Page, path = "/") {
  await page.goto(path);
  await expect(headline(page)).toContainText(/Ants|Press Run/);
}

/** Phones and upright tablets keep the details folded away. */
export async function tab(page: Page, name: "Progress" | "Edit" | "Copilot") {
  const details = button(page, "Details");
  if ((await details.isVisible()) && (await details.getAttribute("aria-expanded")) === "false") await details.click();
  await page.getByRole("tab", { name }).click();
}

export async function finish(page: Page) {
  await page.getByLabel("Speed").selectOption("4");
  await expect(button(page, "Run again")).toBeVisible({ timeout: 45_000 });
}

/** A spot beside the start marker, which always sits on a street. */
export async function besideStart(page: Page) {
  const box = (await page.locator(".station.start").boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height + 2 };
}
