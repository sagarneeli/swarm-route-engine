import { useSyncExternalStore } from "react";
import demos from "../../../data/demos.json";
import type { EngineClient } from "../engine/client";
import { insertChanges, type RoadChange } from "../engine/host";
import {
  cityOf,
  MANIFESTS,
  type AlgorithmResult,
  type Change,
  type CityId,
  type CityInfo,
  type Effect,
  type IterationStats,
  type LonLat,
  type Mode,
  type Roads,
  type RunReport,
  type Scenario,
  type Settings,
} from "../types";
import { decodeLink, type LinkError } from "./link";
import { bestResult, roadStates } from "./summary";
import { verify, type Verdict } from "./verify";

/** Time for one lap of ants at normal speed. */
export const LAP_MS = 900;
const EXTRA_LAPS = 30;
export const MAX_STOPS = 25;
const MAX_CHANGES = 500;
const NO_LAPS = "This run has no laps left. Restart it to change roads.";

export const SETTINGS: Settings = { ants: 200, iterations: 60, alpha: 1, beta: 4, evaporation: 0.1, seed: 1 };

export type DemoId = "route" | "roadblock" | "deliveries";
export type Tool = "pan" | "start" | "finish" | "stop" | "close" | "slow";
export type Slowdown = 1.5 | 2 | 3 | 5;

const LINK_PROBLEMS: Record<LinkError["error"], string> = {
  invalid: "This link is damaged. Showing Boston instead.",
  "old-map": "This link was made with a different version of the map. Showing Boston instead.",
  "unknown-city": "This link names a city that is not available. Showing Boston instead.",
};

export interface State {
  city: CityId;
  /** The city being downloaded, if any. */
  loading: CityId | null;
  info: CityInfo | null;
  scenario: Scenario | null;
  /** The built-in scenario on show, or null once the visitor changes it. */
  demo: DemoId | null;
  /** Counts runs, so the map knows when to start clean. */
  run: number;
  /** Counts trips worth moving the map for. */
  view: number;
  points: LonLat[];
  pointNames: (string | null)[];
  names: Map<number, string | null>;
  /** Road changes grouped as the visitor made them, for Undo. */
  strokes: Change[][];
  status: "paused" | "running" | "finished";
  history: IterationStats[];
  ants: AlgorithmResult | null;
  exact: RunReport | null;
  /** The best non-ant time, and the lap after which it applied. */
  bestByLap: { lap: number; costS: number | null }[];
  comparison: RunReport | null;
  verdict: Verdict | null;
  speed: number;
  tool: Tool;
  slowBy: Slowdown;
  oneWay: boolean;
  notice: string | null;
  /** The last city download failed and can be tried again. */
  failed: boolean;
  theme: "light" | "dark";
  basemapFailed: boolean;
}

export interface Options {
  reducedMotion: boolean;
  dark: boolean;
  antLimit: number;
  /** Show frame times on screen. */
  perf?: boolean;
}

export type App = ReturnType<typeof createApp>;

interface Begin extends Partial<Pick<Scenario, "mode" | "settings" | "changes">> {
  demo?: DemoId | null;
  strokes?: Change[][];
  play?: boolean;
  notice?: string | null;
}

export function createApp(client: EngineClient, options: Options) {
  let state: State = {
    city: "boston",
    loading: null,
    info: null,
    scenario: null,
    demo: null,
    run: 0,
    view: 0,
    points: [],
    pointNames: [],
    names: new Map(),
    strokes: [],
    status: "paused",
    history: [],
    ants: null,
    exact: null,
    bestByLap: [],
    comparison: null,
    verdict: null,
    speed: 1,
    tool: "pan",
    slowBy: 2,
    oneWay: false,
    notice: null,
    failed: false,
    theme: options.dark ? "dark" : "light",
    basemapFailed: false,
  };
  let roadsChangedAt = 0;
  let again = () => {};
  /** Point edits wait for each other, so quick clicks are not lost. */
  let edits: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const set = (next: Partial<State>) => {
    state = { ...state, ...next };
    listeners.forEach((f) => f());
  };

  client.onFrame(({ stats, best }) => {
    const finished = stats.iteration >= state.scenario!.settings.iterations;
    set({
      history: [...state.history, stats],
      ants: best,
      ...(finished && { status: "finished" as const }),
    });
  });
  client.onExact(({ report, points, pointNames, roadNames, added }) => {
    const lap = state.history.length;
    // Shows up in browser tools, and the browser tests hold it under 100 ms.
    if (added.length) performance.measure?.("reroute", { start: roadsChangedAt });
    const steps = state.bestByLap.filter((b) => b.lap < lap);
    const scenario = state.scenario!;
    // The ants' time no longer holds once a road on their route changes.
    const outdated = added.some((c) => state.ants?.edges.includes(c.edge));
    // The change was made during the last lap, so it landed after the end.
    const late = added.length > 0 && state.status === "finished";
    if (late && scenario.settings.iterations + EXTRA_LAPS > 500) {
      return begin({ notice: NO_LAPS });
    }
    set({
      ...(outdated && { ants: null }),
      exact: report,
      points,
      pointNames,
      names: new Map(roadNames),
      bestByLap: [...steps, { lap, costS: bestResult(report)?.costS ?? null }],
      ...(added.length && {
        scenario: { ...scenario, changes: insertChanges(scenario.changes, added) },
        strokes: [...state.strokes, added],
        demo: null,
      }),
    });
    if (late) {
      extend();
      client.resume();
    }
  });
  // A run that has moved on no longer matches its comparison.
  client.onComparison((comparison) => state.status === "finished" && set({ comparison }));
  client.onError((message) => {
    console.error(message);
    set({ status: "paused", notice: "The engine stopped. Restart the run or choose another city." });
  });

  /** Starts over from the first lap, changing only what is given. */
  function begin(next: Begin, info = state.info!) {
    const old = state.scenario?.city === info.id ? state.scenario : null;
    const settings = next.settings ?? old?.settings ?? SETTINGS;
    const changes = next.changes ?? old?.changes ?? [];
    const scenario: Scenario = {
      city: info.id,
      graphHash: info.hash,
      mode: next.mode ?? old!.mode,
      settings,
      changes,
    };
    const play = next.play ?? (state.status === "running" || (state.status === "finished" && !options.reducedMotion));
    set({
      scenario,
      demo: next.demo ?? null,
      strokes: next.strokes ?? (changes === old?.changes ? state.strokes : groupChanges(changes, info.roads)),
      run: state.run + 1,
      status: play ? "running" : "paused",
      history: [],
      ants: null,
      exact: null,
      bestByLap: [],
      comparison: null,
      verdict: null,
      notice: next.notice ?? null,
      tool: "pan",
    });
    client.start(scenario, options.antLimit);
    if (play) client.resume();
  }

  async function selectCity(city: CityId, wanted?: Scenario, notice?: string) {
    set({ loading: city, notice: null, failed: false });
    again = () => void selectCity(city, wanted, notice);
    const info = await Promise.race([client.loadCity(city).catch(() => null), replaced(city)]);
    if (info === "replaced") return;
    if (!info) {
      const failed = `${cityOf(city).name} could not be downloaded. Check your connection and try again.`;
      return set({ loading: null, notice: failed, failed: true });
    }
    // A new city keeps the kind of trip, but not the visitor's points.
    const demo = wanted ? null : (state.demo ?? "route");
    set({ city, info, loading: null, points: [], scenario: null, view: state.view + 1 });
    begin({ ...(wanted ?? demoScenario(city, demo!)), demo, play: !options.reducedMotion, notice }, info);
  }

  /** The junction near a place, or null with a message. Also null if the trip changed meanwhile. */
  async function snap(point: LonLat): Promise<number | null> {
    const { run } = state;
    const node = await client.nearest(point);
    if (state.run !== run || state.loading) return null;
    if (node === null) set({ notice: "Choose a point on a street inside the map area." });
    return node;
  }

  function edit(point: LonLat, then: (node: number) => void) {
    const { view } = state;
    const done = edits.then(async () => {
      // The visitor opened another trip before this edit's turn came.
      if (state.view !== view) return;
      const node = await snap(point);
      if (node !== null) then(node);
    });
    edits = done.catch(() => {});
    return done;
  }

  function place(index: number, node: number) {
    const mode = state.scenario!.mode;
    if (mode.type === "route") return begin({ mode: { ...mode, [index === 0 ? "from" : "to"]: node } });
    if (index === 0) return begin({ mode: { ...mode, start: node } });
    begin({ mode: { ...mode, stops: mode.stops.map((s, i) => (i === index - 1 ? node : s)) } });
  }

  function addStopAt(node: number) {
    const mode = state.scenario!.mode;
    if (mode.type !== "deliveries") return;
    if (mode.stops.length >= MAX_STOPS) return set({ notice: `A delivery run can have up to ${MAX_STOPS} stops.` });
    begin({ mode: { ...mode, stops: [...mode.stops, node] } });
    // Visitors usually add several in a row.
    set({ tool: "stop" });
  }

  function extend() {
    const scenario = state.scenario!;
    const iterations = scenario.settings.iterations + EXTRA_LAPS;
    client.setLaps(iterations);
    set({
      scenario: { ...scenario, settings: { ...scenario.settings, iterations } },
      status: "running",
      comparison: null,
    });
  }

  function changeRoads(edges: number[], effect: Effect) {
    const { info, oneWay } = state;
    if (!info) return;
    const both = oneWay ? edges : edges.flatMap((e) => [e, info.roads.reverse[e]]);
    applyChanges([...new Set(both)].filter((e) => e >= 0).map((edge) => ({ edge, effect })));
  }

  function applyChanges(roads: RoadChange[]) {
    const { scenario, status } = state;
    if (!scenario || !roads.length) return;
    if (scenario.changes.length + roads.length > MAX_CHANGES) {
      return set({ notice: `A run can hold up to ${MAX_CHANGES} road changes. Undo some first.` });
    }
    if (status === "finished") {
      if (scenario.settings.iterations + EXTRA_LAPS > 500) return set({ notice: NO_LAPS });
      extend();
    }
    set({ notice: null, verdict: null });
    roadsChangedAt = performance.now();
    client.applyChanges(roads);
    if (status === "finished") client.resume();
  }

  return {
    options,
    get: () => state,
    subscribe(f: () => void) {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    selectCity: (city: CityId) => selectCity(city),
    /** Opens a shared link, or the default trip when there is none. */
    async open(hash: string) {
      const text = hash.replace(/^#/, "");
      if (!text) return selectCity("boston");
      const found = decodeLink(text, MANIFESTS);
      if ("error" in found) return selectCity("boston", undefined, LINK_PROBLEMS[found.error]);
      return selectCity(found.city, found);
    },
    chooseDemo(demo: DemoId) {
      if (!state.info) return;
      set({ view: state.view + 1, points: [] });
      begin({ ...demoScenario(state.info.id, demo), demo, play: !options.reducedMotion });
    },
    toggleRun() {
      if (state.status === "finished") return begin({ demo: state.demo, play: true });
      const status = state.status === "running" ? "paused" : "running";
      set({ status });
      if (status === "running") client.resume();
      else client.pause();
    },
    step() {
      if (state.status === "finished") return;
      set({ status: "paused" });
      client.stepOnce();
    },
    movePoint: (index: number, point: LonLat) => edit(point, (node) => place(index, node)),
    addStop: (point: LonLat) => edit(point, addStopAt),
    placeAt: place,
    addStopAt,
    removeStop(index: number) {
      const mode = state.scenario!.mode;
      if (mode.type !== "deliveries") return;
      if (mode.stops.length <= 2) return set({ notice: "A delivery run needs at least 2 stops." });
      begin({ mode: { ...mode, stops: mode.stops.filter((_, i) => i !== index) } });
    },
    setReturn(returnToStart: boolean) {
      const mode = state.scenario!.mode;
      if (mode.type === "deliveries") begin({ mode: { ...mode, returnToStart } });
    },
    findStreets: client.findStreets,
    changeRoads,
    /** Closes or slows a road, or puts it back if it is already that way. */
    toggleRoad(edge: number, effect: Effect) {
      const now = roadStates(state.scenario!.changes, state.history.length);
      const has = (road: number) => JSON.stringify(now.get(road)) === JSON.stringify(effect);
      const back = state.info!.roads.reverse[edge];
      if (!state.oneWay || back < 0) return changeRoads([edge], has(edge) ? "cleared" : effect);
      // Choosing it again moves on: this direction, the other one, then neither.
      if (has(edge)) applyChanges([{ edge, effect: "cleared" }, ...(has(back) ? [] : [{ edge: back, effect }])]);
      else applyChanges([has(back) ? { edge: back, effect: "cleared" } : { edge, effect }]);
    },
    /** Closes a road halfway along the ants' best route. */
    blockBest() {
      const edges = state.ants?.edges ?? [];
      if (edges.length) changeRoads([edges[Math.floor(edges.length / 2)]], "blocked");
    },
    undo() {
      const last = state.strokes.at(-1);
      if (!last) return;
      const changes = state.scenario!.changes.filter((c) => !last.includes(c));
      begin({ changes, strokes: state.strokes.slice(0, -1) });
    },
    setSettings(change: Partial<Settings>) {
      const { settings: old, changes } = state.scenario!;
      const settings = { ...old, ...change };
      const fits = changes.every((c) => c.iteration <= settings.iterations);
      const clamp = (c: Change) => ({ ...c, iteration: Math.min(c.iteration, settings.iterations) });
      begin({ settings, changes: fits ? changes : changes.map(clamp) });
    },
    verify() {
      const { scenario, ants, run } = state;
      if (!scenario) return;
      // A reply about an earlier version of this run says nothing about the one on screen.
      const same = () => state.run === run && state.scenario === scenario;
      void verify(scenario, ants?.costS ?? null, (verdict) => same() && set({ verdict }));
    },
    retry() {
      if (client.broken()) location.reload();
      else again();
    },
    setSpeed(speed: number) {
      set({ speed });
      client.setPace(LAP_MS / speed);
    },
    setTool: (tool: Tool) => set({ tool: state.tool === tool ? "pan" : tool, notice: null }),
    setSlowBy: (slowBy: Slowdown) => set({ slowBy }),
    setOneWay: (oneWay: boolean) => set({ oneWay }),
    setTheme: (theme: State["theme"]) => set({ theme }),
    dismiss: () => set({ notice: null }),
    setBasemapFailed: (basemapFailed: boolean) => state.basemapFailed === basemapFailed || set({ basemapFailed }),
  };

  /** Resolves when the visitor picks a different city before this one arrives. */
  function replaced(city: CityId) {
    return new Promise<"replaced">((done) => {
      const check = () => {
        if (state.loading === city) return;
        listeners.delete(check);
        done("replaced");
      };
      listeners.add(check);
    });
  }
}

function demoScenario(city: CityId, demo: DemoId): Required<Pick<Scenario, "mode" | "settings" | "changes">> {
  const { mode, changes } = demos[city][demo];
  return { mode: mode as Mode, changes: changes as Change[], settings: SETTINGS };
}

/** Shared links do not say which changes were made together, so pair up the two directions of a road. */
function groupChanges(changes: Change[], roads: Roads): Change[][] {
  const groups: Change[][] = [];
  for (const change of changes) {
    const last = groups.at(-1)?.at(-1);
    const pair = last?.iteration === change.iteration && roads.reverse[last.edge] === change.edge;
    if (pair) groups.at(-1)!.push(change);
    else groups.push([change]);
  }
  return groups;
}

export const useApp = (app: App) => useSyncExternalStore(app.subscribe, app.get);
