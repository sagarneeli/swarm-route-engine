import type { Change, CityId, Effect, Manifest, Mode, Scenario, Settings } from "../types";

const MAX_LENGTH = 4000;
const HASH_LENGTH = 12;
const SLOWDOWNS = [1.5, 2, 3, 5];

export interface LinkError {
  error: "invalid" | "old-map" | "unknown-city";
}

const effectCode = (e: Effect) => (e === "blocked" ? "b" : e === "cleared" ? "c" : String(e.slowed));

/** The whole scenario as readable text, or null if it would be too long to share. */
export function encodeLink({ city, graphHash, mode, settings: s, changes }: Scenario): string | null {
  const parts = [`city=${city}`, `map=${graphHash.slice(0, HASH_LENGTH)}`];
  if (mode.type === "route") parts.push(`route=${mode.from}_${mode.to}`);
  else parts.push(`stops=${[mode.start, ...mode.stops].join("_")}`, `return=${mode.returnToStart ? 1 : 0}`);
  parts.push(`run=${[s.ants, s.iterations, s.alpha, s.beta, s.evaporation, s.seed].join("_")}`);
  if (changes.length) {
    parts.push(`roads=${changes.map((c) => `${c.iteration}_${c.edge}_${effectCode(c.effect)}`).join("~")}`);
  }
  const link = parts.join("&");
  return link.length > MAX_LENGTH ? null : link;
}

class Invalid extends Error {}

function number(text: string | undefined, min: number, max: number, whole = true): number {
  if (!text || !/^\d+(\.\d+)?$/.test(text)) throw new Invalid();
  const n = Number(text);
  if (n < min || n > max || (whole && !Number.isInteger(n))) throw new Invalid();
  return n;
}

/** Reads a link someone else may have edited. Nothing in it is trusted. */
export function decodeLink(text: string, cities: Record<CityId, Manifest>): Scenario | LinkError {
  try {
    if (text.length > MAX_LENGTH) throw new Invalid();
    const fields = new URLSearchParams(text);
    const name = fields.get("city");
    if (!name || !fields.get("map")) throw new Invalid();
    if (!Object.hasOwn(cities, name)) return { error: "unknown-city" };
    const map = cities[name as CityId];
    if (fields.get("map") !== map.sha256.slice(0, HASH_LENGTH)) return { error: "old-map" };

    const junctions = (value: string) => value.split("_").map((n) => number(n, 0, map.nodes - 1));
    const run = fields.get("run")?.split("_") ?? [];
    const settings: Settings = {
      ants: number(run[0], 1, 500),
      iterations: number(run[1], 1, 500),
      alpha: number(run[2], 0, 5, false),
      beta: number(run[3], 0, 10, false),
      evaporation: number(run[4], 0.01, 0.95, false),
      seed: number(run[5], 0, 0xffffffff),
    };
    return {
      city: map.city,
      graphHash: map.sha256,
      mode: readMode(fields, junctions),
      settings,
      changes: readChanges(fields.get("roads"), settings.iterations, map.edges),
    };
  } catch (e) {
    if (e instanceof Invalid) return { error: "invalid" };
    throw e;
  }
}

function readMode(fields: URLSearchParams, junctions: (value: string) => number[]): Mode {
  const [route, stops] = [fields.get("route"), fields.get("stops")];
  if (route) {
    const [from, to, extra] = junctions(route);
    if (to === undefined || extra !== undefined) throw new Invalid();
    return { type: "route", from, to };
  }
  if (!stops) throw new Invalid();
  const [start, ...rest] = junctions(stops);
  if (rest.length < 2 || rest.length > 25) throw new Invalid();
  return { type: "deliveries", start, stops: rest, returnToStart: fields.get("return") === "1" };
}

function readChanges(text: string | null, laps: number, edges: number): Change[] {
  if (!text) return [];
  const changes = text.split("~").map((entry): Change => {
    const [lap, edge, code, extra] = entry.split("_");
    if (extra !== undefined) throw new Invalid();
    let effect: Effect;
    if (code === "b") effect = "blocked";
    else if (code === "c") effect = "cleared";
    else if (SLOWDOWNS.includes(Number(code))) effect = { slowed: Number(code) as 1.5 | 2 | 3 | 5 };
    else throw new Invalid();
    return { iteration: number(lap, 1, laps), edge: number(edge, 0, edges - 1), effect };
  });
  const inOrder = changes.every((c, i) => i === 0 || changes[i - 1].iteration <= c.iteration);
  if (changes.length > 500 || !inOrder) throw new Invalid();
  return changes;
}
