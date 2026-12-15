import { expect, test } from "vitest";
import demos from "../../../data/demos.json";
import { MANIFESTS, type Scenario } from "../types";
import { decodeLink, encodeLink } from "./link";

const scenario: Scenario = {
  city: "london",
  graphHash: MANIFESTS.london.sha256,
  mode: demos.london.deliveries.mode as Scenario["mode"],
  settings: { ants: 120, iterations: 80, alpha: 1.5, beta: 3, evaporation: 0.15, seed: 42 },
  changes: [
    { iteration: 4, edge: 12, effect: "blocked" },
    { iteration: 4, edge: 7, effect: { slowed: 1.5 } },
    { iteration: 9, edge: 12, effect: "cleared" },
  ],
};
const read = (text: string) => decodeLink(text, MANIFESTS);

test("link round trip", () => {
  expect(read(encodeLink(scenario)!)).toEqual(scenario);
  const route: Scenario = { ...scenario, mode: { type: "route", from: 3, to: 9 }, changes: [] };
  expect(read(encodeLink(route)!)).toEqual(route);
});

test("bad links are safe", () => {
  const good = encodeLink(scenario)!;
  const broken = (from: string | RegExp, to: string) => {
    const text = good.replace(from, to);
    expect(text).not.toBe(good);
    return read(text);
  };
  expect(broken("london", "atlantis")).toEqual({ error: "unknown-city" });
  expect(broken(/map=\w+/, "map=0123456789ab")).toEqual({ error: "old-map" });
  for (const bad of [
    broken("4_12_b", "4_999999_b"),
    broken("4_12_b", "4_12_x"),
    broken("4_12_b", "10_12_b"),
    broken("9_12_c", "81_12_c"),
    broken("run=120", "run=9000"),
    broken("run=120", "run=NaN"),
    broken(/stops=\d+/, "stops=-1"),
    broken(/stops=[\d_]+/, "stops=1_2"),
    read("hello"),
    read("city=boston"),
    read("%E0%A4%A"),
  ]) {
    expect(bad).toEqual({ error: "invalid" });
  }
});

test("links over 4,000 characters are refused", () => {
  const changes = Array.from({ length: 500 }, (_, i) => ({
    iteration: 60,
    edge: 10_000 + i,
    effect: "blocked" as const,
  }));
  expect(encodeLink({ ...scenario, changes })).toBeNull();
});
