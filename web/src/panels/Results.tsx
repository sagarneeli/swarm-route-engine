import type { State } from "../state/store";
import { cityOf } from "../types";

export const duration = (s: number) => {
  const total = Math.round(s);
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
};

/** How much slower than the best, such as "+3.9%". */
export const gap = (cost: number, best: number) =>
  cost <= best + 1e-6 ? "best" : `+${((cost / best - 1) * 100).toFixed(1)}%`;

function headline(best: number | null | undefined, ants: number | null | undefined, status: State["status"]) {
  if (best === null) return "No route connects these points.";
  if (best === undefined) return "Measuring the trip.";
  if (ants == null) return status === "paused" ? "Press Run to release the ants." : "Ants are still looking for the finish.";
  if (ants <= best + 1e-6) return "Ants found the best route.";
  return `Ants are ${((ants / best - 1) * 100).toFixed(1)}% slower than the best route.`;
}

export function Results({ state }: { state: State }) {
  const { exact, ants, scenario, history, status, info, loading } = state;
  if (!scenario) return <div className="skeleton" aria-hidden="true" />;
  const [dijkstra, aStar] = exact?.results ?? [];
  const best = dijkstra?.costS;
  const { iterations, ants: count } = scenario.settings;
  const lap = history.at(-1);
  return (
    <div className="results" aria-busy={loading !== null}>
      <h2 className="headline">{headline(best, ants?.costS, status)}</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Method</th>
            <th scope="col">Drive time</th>
            <th scope="col">Against best</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">
              <i className="line ants" aria-hidden="true" />
              Ants
            </th>
            <td>{ants?.costS != null ? duration(ants.costS) : "None yet"}</td>
            <td>{ants?.costS != null && best != null ? gap(ants.costS, best) : ""}</td>
          </tr>
          {[dijkstra, aStar].map(
            (r, i) =>
              r && (
                <tr key={r.algorithm}>
                  <th scope="row">
                    <i className="line exact" aria-hidden="true" />
                    {i === 0 ? "Dijkstra" : "A*"}
                  </th>
                  <td>{r.costS != null ? duration(r.costS) : "None"}</td>
                  <td>{r.costS != null && best != null ? gap(r.costS, best) : ""}</td>
                </tr>
              ),
          )}
        </tbody>
      </table>
      <dl>
        <div>
          <dt>Lap</dt>
          <dd>
            {lap?.iteration ?? 0} of {iterations}
          </dd>
        </div>
        <div>
          <dt>Ants that arrived</dt>
          <dd>
            {lap?.arrived ?? 0} of {count}
          </dd>
        </div>
        {dijkstra && aStar && (
          <div>
            <dt>Junctions checked</dt>
            <dd>
              Dijkstra {dijkstra.work.toLocaleString("en")}, A* {aStar.work.toLocaleString("en")}
            </dd>
          </div>
        )}
      </dl>
      <p className="note">
        Each lap, {count} ants drive from start to finish. Faster routes keep a stronger trail, and the
        next ants tend to follow it. {info && cityOf(info.id).name} streets come from OpenStreetMap. Turn
        restrictions are ignored.
      </p>
    </div>
  );
}
