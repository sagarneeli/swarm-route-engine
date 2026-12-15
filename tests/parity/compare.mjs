// Proves that the browser engine and the native engine give identical results.
// Run from the repository root after scripts/build-wasm.sh.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Engine, initSync } from "../../web/src/engine/pkg/engine_wasm.js";

initSync({ module: readFileSync("web/src/engine/pkg/engine_wasm_bg.wasm") });

const cases = JSON.parse(readFileSync("tests/parity/cases.json", "utf8"));
const native = execFileSync(
  "cargo",
  ["run", "-q", "--release", "-p", "engine", "--example", "parity", "--", "run"],
  { encoding: "utf8", maxBuffer: 2 ** 28 },
)
  .trim()
  .split("\n");
if (native.length !== cases.length) throw new Error("native run is incomplete");

const engines = new Map();
const engineFor = (city) => {
  if (!engines.has(city)) engines.set(city, new Engine(readFileSync(`data/graphs/${city}.graph`)));
  return engines.get(city);
};

/** Paints the same roads by hand while stepping, the way a visitor would. */
function live(engine, scenario) {
  engine.start(JSON.stringify({ ...scenario, changes: [] }));
  const history = [];
  for (let i = 1; i <= scenario.settings.iterations; i++) {
    for (const { iteration, edge, effect } of scenario.changes) {
      if (iteration === i) engine.applyChange(JSON.stringify({ edge, effect }));
    }
    history.push(JSON.parse(engine.step()));
  }
  const { costS, edges, order } = JSON.parse(engine.best());
  return JSON.stringify({ costS, edges, order, history });
}

let identical = 0;
let sameLive = 0;
cases.forEach((scenario, i) => {
  const engine = engineFor(scenario.city);
  const report = engine.run(JSON.stringify(scenario));
  if (report === native[i]) identical++;
  else console.error(`case ${i} (${scenario.city}) differs`);

  const { costS, edges, order, history } = JSON.parse(report).results[2];
  if (live(engine, scenario) === JSON.stringify({ costS, edges, order, history })) sameLive++;
  else console.error(`case ${i} (${scenario.city}) differs when painted live`);
});
console.log(`${identical}/${cases.length} identical, ${sameLive}/${cases.length} identical when painted live`);
process.exit(identical === cases.length && sameLive === cases.length ? 0 : 1);
