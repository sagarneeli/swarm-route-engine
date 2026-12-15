import { expect, test } from "vitest";
import type { Roads } from "../types";
import { antTrips, heading, nearestRoad, strongRoads } from "./layers";

// Road 0 is one unit long, road 1 is two units long and starts where road 0 ends.
const roads: Roads = {
  positions: new Float32Array([0, 0, 1, 0, 1, 0, 3, 0]),
  starts: new Uint32Array([0, 2, 4]),
  streets: new Uint32Array([0, 1]),
  reverse: new Int32Array([-1, -1]),
  drawn: { positions: new Float32Array(), starts: new Uint32Array([0]) },
};

test("ants on shorter trips arrive first", () => {
  const [long, short] = antTrips(new Uint32Array([2, 0, 1, 1, 0]), roads);
  expect([...long.path]).toEqual([0, 0, 1, 0, 3, 0]);
  expect(long.times.map((t) => +t.toFixed(3))).toEqual([0, 0.333, 1]);
  expect(short.times.map((t) => +t.toFixed(3))).toEqual([0, 0.333]);
});

test("only roads that ants reinforced are drawn, strongest last", () => {
  // Every road starts full and fades together, so 0.35 here means untouched.
  const roads = strongRoads(new Float32Array([0.35, 0.9, 0.35, 0.5]));
  expect(roads.map((r) => r.road)).toEqual([3, 1]);
  expect(roads[1].heat).toBeLessThan(1);
  // Roads outside every delivery leg hold no pheromone at all.
  expect(strongRoads(new Float32Array([0, 0.002, 1])).map((r) => r.road)).toEqual([2]);
  expect(strongRoads(new Float32Array([1, 1, 1]))).toEqual([]);
});

test("a click finds the nearest road within reach", () => {
  expect(nearestRoad(roads, [0.5, 0.0001], 50)).toBe(0);
  expect(nearestRoad(roads, [2, -0.0001], 50)).toBe(1);
  expect(nearestRoad(roads, [2, 0.01], 50)).toBeNull();
  expect(heading(roads, 0)).toBe("eastbound");
});
