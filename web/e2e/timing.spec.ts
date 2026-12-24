import { expect } from "@playwright/test";
import { button, open, tab, test } from "./helpers";

test("a new exact route arrives within 100 ms of a road change", async ({ page }, info) => {
  await open(page);
  await tab(page, "Edit");
  await page.getByRole("searchbox", { name: "Find a street" }).fill("hayward street");
  for (let i = 0; i < 20; i++) {
    await button(page, i % 2 ? "Slow Hayward Street" : "Close Hayward Street").click();
    await page.waitForFunction((n) => performance.getEntriesByName("reroute").length === n, i + 1);
  }
  const times = await page.evaluate(() => performance.getEntriesByName("reroute").map((e) => e.duration));
  const p95 = times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1];
  info.annotations.push({ type: "reroute p95", description: `${p95.toFixed(1)} ms` });
  console.log(`reroute p95 ${p95.toFixed(1)} ms`);
  // The target is 100 ms on real hardware. Shared CI machines set a looser alarm with REROUTE_WITHIN_MS.
  expect(p95).toBeLessThan(Number(process.env.REROUTE_WITHIN_MS ?? 100));
});
