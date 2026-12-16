import { expect, test } from "vitest";
import type { AlgorithmResult, Mode, RunReport } from "../types";
import { summarize } from "./summary";

const result = (algorithm: AlgorithmResult["algorithm"], costS: number | null): AlgorithmResult => ({
  algorithm,
  costS,
  edges: [],
  order: null,
  work: 0,
});
const tour = (stops: number, exact: number | null, near: number, ants: number) => {
  const mode: Mode = { type: "deliveries", start: 0, stops: Array(stops).fill(1), returnToStart: true };
  const report: RunReport = {
    results: [result("nearestImproved", near), result("exactTour", exact)],
    provenOptimal: exact !== null,
  };
  return summarize(mode, report, result("antsWarm", ants), "running");
};

test("12 stops may say optimal", () => {
  expect(tour(12, 100, 104, 100).headline).toBe("Ants found the optimal order.");
  expect(tour(12, 100, 104, 110).headline).toBe("Ants are 10.0% slower than the optimal order.");
});

test("13 stops say best known", () => {
  const s = tour(13, null, 104, 104);
  expect(s.headline).toBe("Ants found the best known order.");
  expect(tour(13, null, 100, 110).headline).toBe("Ants are 10.0% slower than the best known order.");
  // When ants win, the other method trails.
  expect(tour(13, null, 104, 100).rows.map((r) => r.gap)).toEqual(["best known", "+4.0%"]);
  expect(JSON.stringify(s)).not.toContain("optimal");
});

test("the chart only calls a line the best when an exact method proved it", () => {
  expect(tour(12, 100, 110, 100).otherName).toBe("optimal order");
  expect(tour(13, null, 104, 100).otherName).toBe("Nearest first");
});
