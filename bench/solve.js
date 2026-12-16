// Server compute time for real trips in every city.
// docker run --rm -v "$PWD:/repo:ro" -w /repo/bench -e API_URL=http://host.docker.internal:8080 grafana/k6 run solve.js
import http from "k6/http";
import { check } from "k6";
import { Trend } from "k6/metrics";

const API = __ENV.API_URL || "http://localhost:8080";
const SHORT = __ENV.SHORT === "1";
const CITIES = ["boston", "manhattan", "san-francisco", "london", "bengaluru"];
const SETTINGS = { ants: 200, iterations: 60, alpha: 1, beta: 4, evaporation: 0.1, seed: 1 };
const trips = CITIES.flatMap((city) => {
  const { graphHash, routes } = JSON.parse(open(`../data/scenarios/${city}.json`));
  return routes.map(({ type, from, to }) => ({ city, graphHash, mode: { type, from, to } }));
});

const exact = new Trend("exact_compute_ms", true);
const ants = new Trend("ants_compute_ms", true);

export const options = {
  scenarios: {
    exact: { executor: "constant-vus", vus: 2, duration: SHORT ? "10s" : "30s", exec: "exactRoutes" },
    ants: { executor: "constant-vus", vus: 1, duration: SHORT ? "20s" : "90s", startTime: SHORT ? "11s" : "31s", exec: "antRoutes" },
  },
  summaryTrendStats: ["count", "p(50)", "p(95)", "p(99)", "max"],
  thresholds: {
    exact_compute_ms: ["p(95)<100"],
    ants_compute_ms: ["p(95)<1500"],
    checks: ["rate==1"],
  },
};

function solve(algorithms, trend) {
  // Walks through the trips evenly, so every city counts the same.
  const trip = trips[(__ITER * 21 + __VU * 7) % trips.length];
  const body = JSON.stringify({ scenario: { ...trip, settings: SETTINGS, changes: [] }, algorithms });
  const reply = http.post(`${API}/v1/solve`, body, { headers: { "content-type": "application/json", "x-visitor-address": `192.0.2.${__VU}` } });
  const ok = check(reply, { "status is 200": (r) => r.status === 200 });
  if (ok) trend.add(reply.json("computeMs"));
}

export const exactRoutes = () => solve(["dijkstra", "aStar"], exact);
export const antRoutes = () => solve(["antsWarm"], ants);
