import { expect, test, vi } from "vitest";
import { connect } from "../test/harness";
import { encodeLink } from "./link";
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
  await app.movePoint(0, [-71.02, 42.33]);
  expect(app.get().notice).toBe("Choose a point on a street inside the map area.");
  expect(app.get().scenario).toBe(before);

  await app.movePoint(0, [-71.08, 42.352]);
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

const settled = async (reducedMotion = true) => {
  const all = open(reducedMotion);
  await all.app.selectCity("boston");
  await ready(all.app);
  return all;
};
const until = (check: () => void) => vi.waitFor(check, 5000);

test("painting affects both directions by default", async () => {
  const { app } = await settled();
  const { reverse } = app.get().info!.roads;
  const edge = app.get().exact!.results[0].edges.find((e) => reverse[e] >= 0)!;
  app.changeRoads([edge], "blocked");
  await until(() => expect(app.get().scenario!.changes).toHaveLength(2));
  expect(app.get().scenario!.changes.map((c) => c.edge).sort()).toEqual([edge, reverse[edge]].sort());

  const single = (await settled()).app;
  single.setOneWay(true);
  single.changeRoads([edge], { slowed: 3 });
  await until(() => expect(single.get().scenario!.changes).toEqual([{ iteration: 1, edge, effect: { slowed: 3 } }]));
});

test("undo restores the road and reruns", async () => {
  const { app } = await settled();
  const before = app.get().exact!.results[0].costS!;
  app.step();
  await until(() => expect(app.get().history).toHaveLength(1));
  app.changeRoads([app.get().exact!.results[0].edges[10]], "blocked");
  await until(() => expect(app.get().exact!.results[0].costS).toBeGreaterThan(before));
  expect(app.get().scenario!.changes[0].iteration).toBe(2);
  app.undo();
  await ready(app);
  expect(app.get().scenario!.changes).toEqual([]);
  expect(app.get().history).toEqual([]);
  expect(app.get().exact!.results[0].costS).toBe(before);
});

test("blocking a road after the last lap adds laps", async () => {
  const { app } = await settled();
  app.setSettings({ iterations: 2, ants: 10 });
  await ready(app);
  app.setSpeed(1000);
  app.toggleRun();
  await until(() => expect(app.get().status).toBe("finished"));
  app.blockBest();
  await until(() => expect(app.get().scenario!.changes.length).toBeGreaterThan(0));
  expect(app.get().scenario!.settings.iterations).toBe(32);
  expect(app.get().scenario!.changes[0].iteration).toBe(3);
  expect(app.get().status).toBe("running");
});

test("stops can be added and removed, between 2 and 25", async () => {
  const { app } = await settled();
  app.chooseDemo("deliveries");
  await ready(app);
  const count = () => (app.get().scenario!.mode as { stops: number[] }).stops.length;
  expect(count()).toBe(10);
  await app.addStop([-71.08, 42.352]);
  expect(count()).toBe(11);
  app.removeStop(0);
  expect(count()).toBe(10);
  for (let i = 0; i < 20; i++) app.removeStop(0);
  expect(count()).toBe(2);
  expect(app.get().notice).toBe("A delivery run needs at least 2 stops.");
});

test("a shared link replays the same scenario", async () => {
  const { app } = await settled();
  app.chooseDemo("roadblock");
  await ready(app);
  const link = encodeLink(app.get().scenario!)!;
  const other = open(true).app;
  await other.open("#" + link);
  await ready(other);
  expect(other.get().scenario).toEqual(app.get().scenario);
});

test("a bad link explains itself and loads Boston", async () => {
  const { app } = open(true);
  await app.open("#city=atlantis&map=1");
  await ready(app);
  expect(app.get().city).toBe("boston");
  expect(app.get().notice).toBe("This link names a city that is not available. Showing Boston instead.");
});
