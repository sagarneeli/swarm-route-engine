import cityList from "../../data/cities.json";

export type CityId = "boston" | "manhattan" | "san-francisco" | "london" | "bengaluru";
export type LonLat = [number, number];

export interface City {
  id: CityId;
  name: string;
  bbox: [number, number, number, number];
}

export const CITIES = cityList as unknown as City[];
export interface Manifest {
  city: CityId;
  nodes: number;
  edges: number;
  sha256: string;
}

const files = import.meta.glob<Manifest>("../../data/graphs/*.json", { import: "default", eager: true });
export const MANIFESTS = Object.fromEntries(
  Object.values(files).map((m) => [m.city, m]),
) as Record<CityId, Manifest>;

export const cityOf = (id: CityId) => CITIES.find((c) => c.id === id)!;

export type Mode =
  | { type: "route"; from: number; to: number }
  | { type: "deliveries"; start: number; stops: number[]; returnToStart: boolean };

export interface Settings {
  ants: number;
  iterations: number;
  alpha: number;
  beta: number;
  evaporation: number;
  seed: number;
}

export type Effect = "blocked" | "cleared" | { slowed: 1.5 | 2 | 3 | 5 };
export interface Change {
  iteration: number;
  edge: number;
  effect: Effect;
}

export interface Scenario {
  city: CityId;
  graphHash: string;
  mode: Mode;
  settings: Settings;
  changes: Change[];
}

export interface IterationStats {
  iteration: number;
  bestS: number | null;
  iterationBestS: number | null;
  arrived: number;
}

export interface AlgorithmResult {
  algorithm: "dijkstra" | "aStar" | "antsWarm" | "antsCold" | "nearestImproved" | "exactTour";
  costS: number | null;
  edges: number[];
  order: number[] | null;
  work: number;
  history?: IterationStats[];
}

export interface Street {
  name: string;
  edges: number[];
  nodes: number[];
}

export interface RunReport {
  results: AlgorithmResult[];
  provenOptimal: boolean;
}

/** Every road's shape. Road `e` covers points `starts[e]` to `starts[e + 1]`. */
export interface Roads {
  positions: Float32Array;
  starts: Uint32Array;
  /** One road per street: two-way streets appear once. */
  streets: Uint32Array;
  /** Address of a GeoJSON file with every street once, which the map reads by itself. */
  drawn: string;
  /** The same road in the other direction, or -1 if it is one-way. */
  reverse: Int32Array;
}

export interface CityInfo {
  id: CityId;
  hash: string;
  roads: Roads;
}

export interface Frame {
  runId: number;
  stats: IterationStats;
  best: AlgorithmResult;
  /** One value per road, from 0 to 1. */
  pheromone: Float32Array;
  trips: Trip[];
}

/** One ant's drive. */
export interface Trip {
  path: Float32Array;
  /** When the ant reaches each point, from 0 to 1. */
  times: number[];
}
