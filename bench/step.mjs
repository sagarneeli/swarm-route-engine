// Time for one lap of 200 ants in the browser engine. Fails if p95 passes the limit.
// Build the engine first: scripts/build-wasm.sh, then node bench/step.mjs
import { readFileSync } from "node:fs";
import { Engine, initSync } from "../web/src/engine/pkg/engine_wasm.js";

const at = (path) => readFileSync(new URL(path, import.meta.url));
const LIMIT_MS = Number(process.env.LIMIT_MS ?? 60);
const settings = { ants: 200, iterations: 60, alpha: 1, beta: 4, evaporation: 0.1, seed: 1 };
const quantile = (list, p) => list.toSorted((a, b) => a - b)[Math.ceil(list.length * p) - 1];

initSync({ module: at("../web/src/engine/pkg/engine_wasm_bg.wasm") });
let failed = false;
for (const city of ["boston", "manhattan", "san-francisco", "london", "bengaluru"]) {
  const { graphHash, routes } = JSON.parse(at(`../data/scenarios/${city}.json`));
  const engine = new Engine(at(`../data/graphs/${city}.graph`));
  const times = [];
  for (const { type, from, to } of routes) {
    engine.start(JSON.stringify({ city, graphHash, mode: { type, from, to }, settings, changes: [] }));
    for (let lap = 0; lap < settings.iterations; lap++) {
      const began = performance.now();
      engine.step();
      times.push(performance.now() - began);
    }
  }
  const p95 = quantile(times, 0.95);
  failed ||= p95 > LIMIT_MS;
  console.log(`${city}: p50 ${quantile(times, 0.5).toFixed(2)} ms, p95 ${p95.toFixed(2)} ms, p99 ${quantile(times, 0.99).toFixed(2)} ms`);
}
if (failed) {
  console.error(`A lap took longer than ${LIMIT_MS} ms at p95.`);
  process.exit(1);
}
