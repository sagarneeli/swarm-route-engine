import type { Change, CityId, CityInfo, Frame, LonLat, RunReport, Scenario } from "../types";
import type { Engine } from "./pkg/engine_wasm.js";

/** Points farther than this from a street are rejected. */
const SNAP_METERS = 250;

export type RoadChange = Pick<Change, "edge" | "effect">;

export type Request =
  | { type: "load"; id: number; city: CityId }
  | { type: "start"; runId: number; scenario: Scenario; antLimit: number }
  | { type: "change"; change: RoadChange }
  | { type: "nearest"; id: number; point: LonLat }
  | { type: "pace"; ms: number }
  | { type: "pause" | "resume" | "step" };

export interface Exact {
  runId: number;
  report: RunReport;
  /** Positions of the chosen points, start first. */
  points: LonLat[];
  /** The log entry, when a road change caused this answer. */
  change: Change | null;
}

export type Reply =
  | { type: "loaded"; id: number; info: CityInfo }
  | { type: "failed"; id: number }
  | { type: "nearest"; id: number; node: number | null }
  | { type: "frame"; frame: Frame }
  | { type: "exact"; exact: Exact }
  | { type: "error"; message: string };

type Post = (reply: Reply, transfer?: Transferable[]) => void;

/** Owns the engine. Runs in a worker, or directly in tests. */
export function createHost(open: (city: CityId) => Promise<Engine>, post: Post) {
  let engine: Engine | null = null;
  let latestLoad = 0;
  let run: { id: number; scenario: Scenario; antLimit: number; done: number } | null = null;
  let running = false;
  let pace = 900;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    running = false;
    clearTimeout(timer);
  };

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
      const { positions, starts, streets } = info.roads;
      post({ type: "loaded", id, info }, [positions.buffer, starts.buffer, streets.buffer]);
    } catch (e) {
      console.error(e);
      post({ type: "failed", id });
    }
  }

  function step() {
    if (!engine || !run || run.done >= run.scenario.settings.iterations) return stop();
    const began = performance.now();
    const stats = JSON.parse(engine.step());
    run.done = stats.iteration;
    const frame: Frame = {
      runId: run.id,
      stats,
      best: JSON.parse(engine.best()),
      pheromone: engine.pheromoneByRoad(),
      antPaths: engine.antPaths(run.antLimit),
    };
    post({ type: "frame", frame }, [frame.pheromone.buffer, frame.antPaths.buffer]);
    if (running) timer = setTimeout(step, Math.max(0, pace - (performance.now() - began)));
  }

  function sendExact(change: Change | null) {
    if (!engine || !run) return;
    const { mode } = run.scenario;
    const nodes = mode.type === "route" ? [mode.from, mode.to] : [mode.start, ...mode.stops];
    const points = nodes.map((n) => [...engine!.position(n)!] as LonLat);
    const report: RunReport = JSON.parse(engine.exact());
    post({ type: "exact", exact: { runId: run.id, report, points, change } });
  }

  function handle(m: Request) {
    switch (m.type) {
      case "load":
        return void load(m.id, m.city);
      case "start":
        stop();
        engine!.start(JSON.stringify(m.scenario));
        run = { id: m.runId, scenario: m.scenario, antLimit: m.antLimit, done: 0 };
        return sendExact(null);
      case "change":
        return sendExact(JSON.parse(engine!.applyChange(JSON.stringify(m.change))));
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

function describe(engine: Engine, id: CityId): CityInfo {
  const shapes = engine.roads();
  const { positions, starts } = shapes;
  shapes.free();
  const streets = [];
  for (let e = 0; e < starts.length - 1; e++) {
    const back = engine.reverse(e);
    if (back === undefined || e < back) streets.push(e);
  }
  return { id, hash: engine.hash(), roads: { positions, starts, streets: Uint32Array.from(streets) } };
}
