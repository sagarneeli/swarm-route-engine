import { expect, test, vi } from "vitest";
import { connect } from "../test/harness";
import { createApp } from "./store";

const open = (reducedMotion = false) => {
  const wires = connect();
  const app = createApp(wires.client, { reducedMotion, dark: false, antLimit: 20 });
  return { ...wires, app };
};
const ready = (app: ReturnType<typeof open>["app"]) =>
  vi.waitFor(() => expect(app.get().exact).not.toBeNull(), 5000);

test("downloads a city only when selected", async () => {
  const { app, downloads } = open();
  await app.selectCity("boston");
  await ready(app);
  expect(downloads).toEqual(["boston"]);
  await app.selectCity("london");
  expect(downloads).toEqual(["boston", "london"]);
  expect(app.get().info?.id).toBe("london");
});

test("keeps the current city if a download fails", async () => {
  const { app, offline } = open();
  await app.selectCity("boston");
  await ready(app);
  offline.add("london");
  await app.selectCity("london");
  expect(app.get()).toMatchObject({ city: "boston", loading: null });
  expect(app.get().notice).toBe("London could not be downloaded. Check your connection and try again.");
  expect(app.get().exact).not.toBeNull();
});

test("the last city chosen wins", async () => {
  const { app } = open();
  await Promise.all([app.selectCity("london"), app.selectCity("boston")]);
  await ready(app);
  expect(app.get().city).toBe("boston");
  expect(app.get().notice).toBeNull();
});

test("rejects a point more than 250 m from a road", async () => {
  const { app } = open();
  await app.selectCity("boston");
  await ready(app);
  const before = app.get().scenario;
  await app.movePoint("from", [-71.02, 42.33]);
  expect(app.get().notice).toBe("Choose a point on a street inside the map area.");
  expect(app.get().scenario).toBe(before);

  await app.movePoint("from", [-71.08, 42.352]);
  expect(app.get().notice).toBeNull();
  expect(app.get().scenario).not.toEqual(before);
});

test("reduced motion starts paused", async () => {
  const still = open(true);
  await still.app.selectCity("boston");
  await ready(still.app);
  expect(still.app.get().status).toBe("paused");
  still.app.step();
  await vi.waitFor(() => expect(still.app.get().history).toHaveLength(1));

  const moving = open();
  await moving.app.selectCity("boston");
  await ready(moving.app);
  expect(moving.app.get().status).toBe("running");
});
