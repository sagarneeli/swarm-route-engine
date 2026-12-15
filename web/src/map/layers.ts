import type { LonLat, Roads } from "../types";

/** The engine never lets pheromone fall below this. */
const FLOOR = 0.002;
/** Trails closer than this to an untouched road are noise on the map. */
const VISIBLE = 0.02;

export interface Trip {
  path: Float32Array;
  /** When the ant reaches each point, from 0 to 1. */
  times: number[];
}

export const roadShape = ({ positions, starts }: Roads, road: number) =>
  positions.subarray(starts[road] * 2, starts[road + 1] * 2);

/** Joins roads into one line, without repeating the points where they meet. */
export function joinRoads(edges: ArrayLike<number>, roads: Roads): Float32Array {
  const line: number[] = [];
  for (let i = 0; i < edges.length; i++) {
    const shape = roadShape(roads, edges[i]);
    for (let p = i === 0 ? 0 : 2; p < shape.length; p++) line.push(shape[p]);
  }
  return Float32Array.from(line);
}

/** Every ant moves at the same speed, so shorter trips arrive first. */
export function antTrips(antPaths: Uint32Array, roads: Roads): Trip[] {
  const trips: Trip[] = [];
  let longest = 0;
  for (let at = 0; at < antPaths.length; at += antPaths[at] + 1) {
    const path = joinRoads(antPaths.subarray(at + 1, at + 1 + antPaths[at]), roads);
    if (path.length < 4) continue;
    const squeeze = Math.cos((path[1] * Math.PI) / 180);
    const times = [0];
    for (let p = 2; p < path.length; p += 2) {
      const step = Math.hypot((path[p] - path[p - 2]) * squeeze, path[p + 1] - path[p - 1]);
      times.push(times[times.length - 1] + step);
    }
    longest = Math.max(longest, times[times.length - 1]);
    trips.push({ path, times });
  }
  for (const trip of trips) trip.times = trip.times.map((t) => t / longest);
  return trips;
}

/**
 * Roads that ants have reinforced, weakest first so strong trails end up on top.
 * All roads start full and fade together, so heat is measured against an untouched road.
 */
export function strongRoads(pheromone: Float32Array) {
  let untouched = 1;
  for (const value of pheromone) if (value > 0 && value < untouched) untouched = value;
  const found: { road: number; heat: number }[] = [];
  pheromone.forEach((value, road) => {
    // Pheromone spans three orders of magnitude, so show it on a log scale.
    const heat = value > 0 ? Math.log(value / untouched) / Math.log(1 / FLOOR) : 0;
    if (heat > VISIBLE) found.push({ road, heat: Math.min(1, Math.sqrt(heat)) });
  });
  return found.sort((a, b) => a.heat - b.heat);
}

const METERS_PER_DEGREE = 111_195;

/** The street closest to a place, or null if none is within reach. */
export function nearestRoad(roads: Roads, [lon, lat]: LonLat, reach: number): number | null {
  const squeeze = Math.cos((lat * Math.PI) / 180);
  let best = reach / METERS_PER_DEGREE;
  let found: number | null = null;
  for (const road of roads.streets) {
    const shape = roadShape(roads, road);
    for (let p = 0; p + 3 < shape.length; p += 2) {
      const [ax, ay] = [(shape[p] - lon) * squeeze, shape[p + 1] - lat];
      const [bx, by] = [(shape[p + 2] - lon) * squeeze, shape[p + 3] - lat];
      const [dx, dy] = [bx - ax, by - ay];
      const along = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const distance = Math.hypot(ax + along * dx, ay + along * dy);
      if (distance < best) [best, found] = [distance, road];
    }
  }
  return found;
}

const HEADINGS = ["northbound", "eastbound", "southbound", "westbound"];

export function heading(roads: Roads, road: number): string {
  const shape = roadShape(roads, road);
  const [x, y] = [shape.length - 2, shape.length - 1];
  const east = (shape[x] - shape[0]) * Math.cos((shape[1] * Math.PI) / 180);
  const angle = Math.atan2(east, shape[y] - shape[1]);
  return HEADINGS[(Math.round(angle / (Math.PI / 2)) + 4) % 4];
}
