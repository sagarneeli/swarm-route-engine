import { antTrips, type Shapes } from "../map/layers";
import type { Change, CityId, CityInfo, Frame, LonLat, RunReport, Scenario, Street } from "../types";
import type { Engine } from "./pkg/engine_wasm.js";

/** Points farther than this from a street are rejected. */
const SNAP_METERS = 250;

export type RoadChange = Pick<Change, "edge" | "effect">;

export type Request =
  | { type: "load"; id: number; city: CityId }
  | { type: "start"; runId: number; scenario: Scenario; antLimit: number }
  | { type: "change"; changes: RoadChange[] }
  | { type: "laps"; count: number }
  | { type: "nearest"; id: number; point: LonLat }
  | { type: "streets"; id: number; query: string }
  | { type: "pace"; ms: number }
  | { type: "pause" | "resume" | "step" };

export interface Exact {
  runId: number;
  report: RunReport;
  /** Positions of the chosen points, start first. */
  points: LonLat[];
  /** A street at each point, where one is named. */
  pointNames: (string | null)[];
  /** Names of every changed road. */
  roadNames: [road: number, name: string | null][];
  /** New log entries, when a visitor's road change caused this answer. */
  added: Change[];
}

export type Reply =
  | { type: "loaded"; id: number; info: CityInfo }
  | { type: "failed"; id: number }
  | { type: "nearest"; id: number; node: number | null }
  | { type: "streets"; id: number; streets: Street[] }
  | { type: "comparison"; runId: number; report: RunReport }
  | { type: "frame"; frame: Frame }
  | { type: "exact"; exact: Exact }
  | { type: "error"; message: string };

type Post = (reply: Reply, transfer?: Transferable[]) => void;

/** Owns the engine. Runs in a worker, or directly in tests. */
export function createHost(open: (city: CityId) => Promise<Engine>, post: Post) {
  let engine: Engine | null = null;
  let shapes: Shapes | null = null;
  let latestLoad = 0;
  let drawnBefore: string | null = null;
  let run: {
    id: number;
    scenario: Scenario;
    antLimit: number;
    /** Laps finished. */
    done: number;
    /** Changes whose exact answer was already sent. */
    announced: Set<Change>;
  } | null = null;
  let running = false;
  let pace = 900;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let comparing: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    running = false;
    clearTimeout(timer);
    clearTimeout(comparing);
  };

  /** One lap at a time, so the visitor's next edit never waits for the whole comparison. */
  function compare() {
    const report = engine!.stepComparison();
    if (report === undefined) comparing = setTimeout(compare);
    else post({ type: "comparison", runId: run!.id, report: JSON.parse(report) });
  }

  async function load(id: number, city: CityId) {
    latestLoad = id;
    try {
      const next = await open(city);
      if (id !== latestLoad) return next.free();
      // The old city keeps running until the new one is ready.
      stop();
      run = null;
      engine?.free();
      engine = next;
      const info = describe(next, city);
      const { positions, starts, streets, reverse, drawn } = info.roads;
      if (drawnBefore) URL.revokeObjectURL(drawnBefore);
      drawnBefore = drawn;
      // Sending a buffer empties it here, so keep a copy for naming points.
      shapes = { positions: positions.slice(), starts: starts.slice() };
      post({ type: "loaded", id, info }, [
        ...[positions, starts, streets, reverse].map((a) => a.buffer),
      ]);
    } catch (e) {
      console.error(e);
      post({ type: "failed", id });
    }
  }

  function step() {
    if (!engine || !run || run.done >= run.scenario.settings.iterations) return stop();
    const began = performance.now();
    const { changes, settings } = run.scenario;
    // Roads that change on this lap also change the exact answer.
    if (run.done > 0 && changes.some((c) => c.iteration === run!.done + 1 && !run!.announced.has(c))) {
      sendExact([]);
    }
    const stats = JSON.parse(engine.step());
    run.done = stats.iteration;
    const frame: Frame = {
      runId: run.id,
      stats,
      best: JSON.parse(engine.best()),
      pheromone: engine.pheromoneByRoad(),
      // Built here so the page only has to draw them.
      trips: antTrips(engine.antPaths(run.antLimit), shapes!),
    };
    post({ type: "frame", frame }, [frame.pheromone.buffer, ...frame.trips.map((t) => t.path.buffer)]);
    if (run.done >= settings.iterations) {
      stop();
      // With no mid-run change, both kinds of ants would do the same thing.
      if (changes.some((c) => c.iteration > 1)) {
        engine.startComparison(JSON.stringify(run.scenario));
        comparing = setTimeout(compare);
      }
    } else if (running) {
      timer = setTimeout(step, Math.max(0, pace - (performance.now() - began)));
    }
  }

  /** The name of a street leaving this point. */
  function nameAt([lon, lat]: LonLat): string | null {
    const { positions, starts } = shapes!;
    const [x, y] = [Math.fround(lon), Math.fround(lat)];
    for (let e = 0; e < starts.length - 1; e++) {
      if (positions[starts[e] * 2] !== x || positions[starts[e] * 2 + 1] !== y) continue;
      const name = engine!.streetName(e);
      if (name) return name;
    }
    return null;
  }

  function sendExact(added: Change[]) {
    if (!engine || !run) return;
    const { mode } = run.scenario;
    const nodes = mode.type === "route" ? [mode.from, mode.to] : [mode.start, ...mode.stops];
    const points = nodes.map((n) => [...engine!.position(n)!] as LonLat);
    const report: RunReport = JSON.parse(engine.exact());
    const roads = new Set(run.scenario.changes.map((c) => c.edge));
    const roadNames = [...roads].map((e): [number, string | null] => [e, engine!.streetName(e) ?? null]);
    post({
      type: "exact",
      exact: { runId: run.id, report, points, pointNames: points.map(nameAt), roadNames, added },
    });
  }

  function handle(m: Request) {
    switch (m.type) {
      case "load":
        return void load(m.id, m.city);
      case "start":
        stop();
        engine!.start(JSON.stringify(m.scenario));
        run = { id: m.runId, scenario: m.scenario, antLimit: m.antLimit, done: 0, announced: new Set() };
        return sendExact([]);
      case "change": {
        const added = m.changes.map((c): Change => JSON.parse(engine!.applyChange(JSON.stringify(c))));
        clearTimeout(comparing);
        run!.scenario = { ...run!.scenario, changes: insertChanges(run!.scenario.changes, added) };
        added.forEach((c) => run!.announced.add(c));
        return sendExact(added);
      }
      case "laps": {
        const { scenario } = run!;
        run!.scenario = { ...scenario, settings: { ...scenario.settings, iterations: m.count } };
        return;
      }
      case "streets":
        return post({ type: "streets", id: m.id, streets: JSON.parse(engine!.streets(m.query)) });
      case "nearest": {
        const node = engine?.nearest(...m.point, SNAP_METERS) ?? null;
        return post({ type: "nearest", id: m.id, node });
      }
      case "pace":
        pace = m.ms;
        return;
      case "pause":
        return stop();
      case "resume":
        stop();
        running = true;
        return step();
      case "step":
        stop();
        return step();
    }
  }

  return (m: Request) => {
    try {
      handle(m);
    } catch (e) {
      stop();
      post({ type: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };
}

/** Adds entries after any that happen on the same lap, as the engine does. */
export function insertChanges(log: Change[], added: Change[]): Change[] {
  if (!added.length) return log;
  const later = log.findIndex((c) => c.iteration > added[0].iteration);
  const at = later < 0 ? log.length : later;
  return [...log.slice(0, at), ...added, ...log.slice(at)];
}

function describe(engine: Engine, id: CityId): CityInfo {
  const shapes = engine.roads();
  const { positions, starts } = shapes;
  shapes.free();
  const reverse = Int32Array.from({ length: starts.length - 1 }, (_, e) => engine.reverse(e) ?? -1);
  const streets = Uint32Array.from(reverse.keys()).filter((e) => reverse[e] < 0 || e < reverse[e]);
  return { id, hash: engine.hash(), roads: { positions, starts, streets, reverse, drawn: draw(positions, starts, streets) } };
}

/** Writes each street once as GeoJSON. Built here, so the page never has to touch it. */
function draw(positions: Float32Array, starts: Uint32Array, streets: Uint32Array) {
  const coordinates = Array.from(streets, (e) => {
    const line: string[] = [];
    // Six decimals is about 10 cm.
    for (let p = starts[e]; p < starts[e + 1]; p++) line.push(`[${positions[p * 2].toFixed(6)},${positions[p * 2 + 1].toFixed(6)}]`);
    return `[${line}]`;
  });
  const json = `{"type":"MultiLineString","coordinates":[${coordinates}]}`;
  return URL.createObjectURL(new Blob([json], { type: "application/json" }));
}
