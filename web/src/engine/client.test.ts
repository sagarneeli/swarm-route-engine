import { expect, test, vi } from "vitest";
import demos from "../../../data/demos.json";
import { connect } from "../test/harness";
import { MANIFESTS, type Frame, type RunReport, type Scenario } from "../types";
import { createClient, type Port } from "./client";

const settings = { ants: 20, iterations: 3, alpha: 1, beta: 4, evaporation: 0.1, seed: 1 };
const boston = {
  city: "boston",
  graphHash: MANIFESTS.boston.sha256,
  mode: demos.boston.route.mode,
  settings,
  changes: [],
} as Scenario;

test("steps the real engine and stops at the last iteration", async () => {
  const { client } = connect();
  const info = await client.loadCity("boston");
  expect(info.hash).toBe(MANIFESTS.boston.sha256);
  expect(info.roads.streets.length).toBeLessThan(info.roads.starts.length - 1);

  const frames: Frame[] = [];
  client.onFrame((f) => frames.push(f));
  client.setPace(0);
  client.start(boston);
  client.resume();
  await vi.waitFor(() => expect(frames).toHaveLength(3));
  await new Promise((done) => setTimeout(done, 50));
  expect(frames.map((f) => f.stats.iteration)).toEqual([1, 2, 3]);
  expect(frames[2].pheromone).toHaveLength(info.roads.starts.length - 1);
  expect(frames[2].trips.length).toBeGreaterThan(0);
  expect(frames[2].trips[0].path.length).toBe(frames[2].trips[0].times.length * 2);
});

test("a road change gives a new exact answer", async () => {
  const { client } = connect();
  await client.loadCity("boston");
  const reports: (number | null)[] = [];
  const edges: number[][] = [];
  client.onExact((e) => {
    reports.push(e.report.results[0].costS);
    edges.push(e.report.results[0].edges);
  });
  client.start(boston);
  await vi.waitFor(() => expect(reports).toHaveLength(1));
  client.applyChanges([{ edge: edges[0][10], effect: "blocked" }]);
  await vi.waitFor(() => expect(reports).toHaveLength(2));
  expect(reports[1]).toBeGreaterThan(reports[0]!);
  expect(edges[1]).not.toContain(edges[0][10]);
});

test("drops frames from an old runId after city switch", async () => {
  const sent: { type: string; id?: number; runId?: number }[] = [];
  const port: Port = { postMessage: (m) => sent.push(m as never), onmessage: null };
  const client = createClient(port);
  const seen: number[] = [];
  client.onFrame((f) => seen.push(f.runId));
  const reply = (data: unknown) => port.onmessage!({ data });
  const load = async (id: "boston" | "london") => {
    const loading = client.loadCity(id);
    reply({ type: "loaded", id: sent.at(-1)!.id, info: { id } });
    await loading;
  };

  await load("boston");
  client.start(boston);
  const { runId } = sent.at(-1)!;
  reply({ type: "frame", frame: { runId } });
  await load("london");
  reply({ type: "frame", frame: { runId } });
  expect(seen).toEqual([runId]);
});

test("a change tagged for later arrives on time, and the finished run is compared", async () => {
  const { client } = connect();
  await client.loadCity("boston");
  const lap: number[] = [];
  const exact: { lap: number; cost: number | null }[] = [];
  let compared: RunReport | null = null;
  let last: Frame | null = null;
  client.onFrame((f) => {
    lap.push(f.stats.iteration);
    last = f;
  });
  client.onExact((e) => exact.push({ lap: lap.length, cost: e.report.results[0].costS }));
  client.onComparison((r) => (compared = r));
  client.setPace(0);
  const { mode, changes } = demos.boston.roadblock;
  const late = changes.map((c) => ({ ...c, iteration: 3 }));
  client.start({ ...boston, mode, settings: { ...settings, iterations: 5 }, changes: late } as Scenario);
  client.resume();
  await vi.waitFor(() => expect(compared).not.toBeNull(), 5000);
  expect(exact.map((e) => e.lap)).toEqual([0, 2]);
  expect(exact[1].cost).toBeGreaterThan(exact[0].cost!);
  const kept = compared!.results.find((r) => r.algorithm === "antsWarm")!;
  expect(kept.costS).toBe(last!.best.costS);
});

test("edits are answered while a finished run is being compared", async () => {
  const { client } = connect();
  await client.loadCity("boston");
  const events: string[] = [];
  let finished = () => {};
  const done = new Promise<void>((f) => (finished = f));
  client.onFrame((f) => f.stats.iteration === 5 && finished());
  client.onComparison(() => events.push("comparison"));
  client.setPace(0);
  const { mode, changes } = demos.boston.roadblock;
  const late = changes.map((c) => ({ ...c, iteration: 3 }));
  client.start({ ...boston, mode, settings: { ...settings, iterations: 5 }, changes: late } as Scenario);
  client.resume();
  await done;
  await client.nearest([-71.08, 42.352]);
  events.push("edit");
  await vi.waitFor(() => expect(events).toEqual(["edit", "comparison"]), 5000);
});

test("a worker that cannot start fails the download instead of waiting", async () => {
  const port: Port = { postMessage: () => {}, onmessage: null, onerror: null };
  const client = createClient(port);
  const loading = client.loadCity("boston");
  port.onerror!(new Event("error"));
  await expect(loading).rejects.toThrow();
  await expect(client.loadCity("boston")).rejects.toThrow();
  expect(client.broken()).toBe(true);
});
