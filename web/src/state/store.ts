import { useSyncExternalStore } from "react";
import demos from "../../../data/demos.json";
import type { EngineClient } from "../engine/client";
import {
  cityOf,
  type AlgorithmResult,
  type CityId,
  type CityInfo,
  type IterationStats,
  type LonLat,
  type Mode,
  type RunReport,
  type Scenario,
  type Settings,
} from "../types";

/** Time for one lap of ants at normal speed. */
export const LAP_MS = 900;

const SETTINGS: Settings = { ants: 200, iterations: 60, alpha: 1, beta: 4, evaporation: 0.1, seed: 1 };

export type Tool = "pan" | "from" | "to";

export interface State {
  city: CityId;
  /** The city being downloaded, if any. */
  loading: CityId | null;
  info: CityInfo | null;
  scenario: Scenario | null;
  points: LonLat[];
  status: "paused" | "running" | "finished";
  history: IterationStats[];
  ants: AlgorithmResult | null;
  exact: RunReport | null;
  speed: number;
  tool: Tool;
  notice: string | null;
  theme: "light" | "dark";
  basemapFailed: boolean;
}

export interface Options {
  reducedMotion: boolean;
  dark: boolean;
  antLimit: number;
}

export type App = ReturnType<typeof createApp>;

export function createApp(client: EngineClient, options: Options) {
  let state: State = {
    city: "boston",
    loading: null,
    info: null,
    scenario: null,
    points: [],
    status: "paused",
    history: [],
    ants: null,
    exact: null,
    speed: 1,
    tool: "pan",
    notice: null,
    theme: options.dark ? "dark" : "light",
    basemapFailed: false,
  };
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
  client.onExact(({ report, points }) => set({ exact: report, points }));
  client.onError((message) => {
    console.error(message);
    set({ status: "paused", notice: "The engine stopped. Restart the run or choose another city." });
  });

  function begin(mode: Mode, info: CityInfo, play: boolean) {
    const scenario: Scenario = {
      city: info.id,
      graphHash: info.hash,
      mode,
      settings: state.scenario?.settings ?? SETTINGS,
      changes: [],
    };
    const status = play ? "running" : "paused";
    set({ scenario, status, history: [], ants: null, exact: null, notice: null, tool: "pan" });
    client.start(scenario, options.antLimit);
    if (play) client.resume();
  }

  return {
    options,
    get: () => state,
    subscribe(f: () => void) {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    async selectCity(city: CityId) {
      set({ loading: city, notice: null });
      const info = await Promise.race([client.loadCity(city).catch(() => null), replaced(city)]);
      if (info === "replaced") return;
      if (!info) {
        const notice = `${cityOf(city).name} could not be downloaded. Check your connection and try again.`;
        return set({ loading: null, notice });
      }
      set({ city, info, loading: null, points: [] });
      begin(demos[city].route as Mode, info, !options.reducedMotion);
    },
    toggleRun() {
      if (state.status === "finished") return this.restart();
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
    restart() {
      if (state.scenario && state.info) begin(state.scenario.mode, state.info, true);
    },
    async movePoint(end: "from" | "to", point: LonLat) {
      const { scenario, info } = state;
      const node = await client.nearest(point);
      // The visitor may have changed city or trip while the search ran.
      if (state.scenario !== scenario || scenario?.mode.type !== "route" || !info) return;
      if (node === null) return set({ notice: "Choose a point on a street inside the map area." });
      begin({ ...scenario.mode, [end]: node }, info, state.status !== "paused");
    },
    setSpeed(speed: number) {
      set({ speed });
      client.setPace(LAP_MS / speed);
    },
    setTool: (tool: Tool) => set({ tool: state.tool === tool ? "pan" : tool, notice: null }),
    setTheme: (theme: State["theme"]) => set({ theme }),
    dismiss: () => set({ notice: null }),
    basemapFailed: () => state.basemapFailed || set({ basemapFailed: true }),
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

export const useApp = (app: App) => useSyncExternalStore(app.subscribe, app.get);
