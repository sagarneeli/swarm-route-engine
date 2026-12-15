import type { CityId, CityInfo, Frame, LonLat, RunReport, Scenario, Street } from "../types";
import type { Exact, Reply, Request, RoadChange } from "./host";

export interface Port {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror?: ((event: Event) => void) | null;
}

export type EngineClient = ReturnType<typeof createClient>;

/** Talks to the engine worker, and ignores anything left over from an earlier run. */
export function createClient(port: Port) {
  let ids = 0;
  let runId = 0;
  let broken = false;
  const loads = new Map<number, { done: (info: CityInfo) => void; fail: (e: Error) => void }>();
  const searches = new Map<number, (node: number | null) => void>();
  const lookups = new Map<number, (streets: Street[]) => void>();
  const comparisons = new Set<(r: RunReport) => void>();
  const frames = new Set<(f: Frame) => void>();
  const exacts = new Set<(e: Exact) => void>();
  const errors = new Set<(message: string) => void>();
  const send = (m: Request) => port.postMessage(m);
  const listen = <T>(to: Set<T>, f: T) => {
    to.add(f);
    return () => void to.delete(f);
  };

  // The worker's own file failed to load, or it crashed.
  port.onerror = () => {
    broken = true;
    if (!loads.size) errors.forEach((f) => f("the worker stopped"));
    loads.forEach((l) => l.fail(new Error("the engine could not start")));
    loads.clear();
  };

  port.onmessage = ({ data }) => {
    const m = data as Reply;
    switch (m.type) {
      case "loaded":
        runId = 0;
        loads.get(m.id)?.done(m.info);
        return void loads.delete(m.id);
      case "failed":
        loads.get(m.id)?.fail(new Error("download failed"));
        return void loads.delete(m.id);
      case "nearest":
        searches.get(m.id)?.(m.node);
        return void searches.delete(m.id);
      case "streets":
        lookups.get(m.id)?.(m.streets);
        return void lookups.delete(m.id);
      case "comparison":
        if (m.runId === runId) comparisons.forEach((f) => f(m.report));
        return;
      case "frame":
        if (m.frame.runId === runId) frames.forEach((f) => f(m.frame));
        return;
      case "exact":
        if (m.exact.runId === runId) exacts.forEach((f) => f(m.exact));
        return;
      case "error":
        errors.forEach((f) => f(m.message));
    }
  };

  return {
    /** The worker is gone, so only a new page can help. */
    broken: () => broken,
    /** Never settles if another city is chosen first. */
    loadCity(city: CityId): Promise<CityInfo> {
      if (broken) return Promise.reject(new Error("the engine could not start"));
      const id = ++ids;
      loads.clear();
      return new Promise((done, fail) => {
        loads.set(id, { done, fail });
        send({ type: "load", id, city });
      });
    },
    start(scenario: Scenario, antLimit = 200) {
      runId = ++ids;
      send({ type: "start", runId, scenario, antLimit });
    },
    pause: () => send({ type: "pause" }),
    resume: () => send({ type: "resume" }),
    stepOnce: () => send({ type: "step" }),
    setPace: (ms: number) => send({ type: "pace", ms }),
    /** Changes roads together, before the next lap. */
    applyChanges: (changes: RoadChange[]) => send({ type: "change", changes }),
    setLaps: (count: number) => send({ type: "laps", count }),
    findStreets(query: string): Promise<Street[]> {
      const id = ++ids;
      return new Promise((done) => {
        lookups.set(id, done);
        send({ type: "streets", id, query });
      });
    },
    nearest(point: LonLat): Promise<number | null> {
      const id = ++ids;
      return new Promise((done) => {
        searches.set(id, done);
        send({ type: "nearest", id, point });
      });
    },
    onFrame: (f: (frame: Frame) => void) => listen(frames, f),
    onExact: (f: (exact: Exact) => void) => listen(exacts, f),
    /** Trail kept against trail cleared, once a run with mid-run changes ends. */
    onComparison: (f: (report: RunReport) => void) => listen(comparisons, f),
    onError: (f: (message: string) => void) => listen(errors, f),
  };
}
