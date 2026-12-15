// Runs against the containers: docker compose up --build --wait
import { defineConfig } from "@playwright/test";

const sizes = {
  desktop: { width: 1440, height: 900 },
  "tablet-landscape": { width: 1024, height: 768 },
  "tablet-portrait": { width: 768, height: 1024 },
  phone: { width: 412, height: 915 },
};
const gpu = process.platform === "darwin" ? ["--use-angle=metal"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

const everyScreen = Object.entries(sizes).flatMap(([size, viewport]) =>
  (["light", "dark"] as const).map((colorScheme) => ({
    name: `${size}-${colorScheme}`,
    testIgnore: "timing.spec.ts",
    use: { viewport, colorScheme, hasTouch: size !== "desktop", isMobile: size !== "desktop" },
  })),
);

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    launchOptions: { args: [...gpu, "--ignore-gpu-blocklist"] },
  },
  projects: [
    ...everyScreen,
    // Runs last and alone, because other browsers would slow it down.
    { name: "timing", testMatch: "timing.spec.ts", dependencies: everyScreen.map((p) => p.name) },
  ],
});
