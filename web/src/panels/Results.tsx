import type { ReactNode } from "react";
import { SETTINGS, useApp, type App } from "../state/store";
import { duration, roadStates, summarize } from "../state/summary";
import { cityOf, type Mode } from "../types";

export function Results({ app }: { app: App }) {
  const state = useApp(app);
  const { exact, ants, history, status, names, strokes } = state;
  const { scenario } = state;
  if (!scenario) {
    const city = cityOf(state.loading ?? state.city).name;
    return frame(`Downloading the streets of ${city} to this browser.`, "route", SETTINGS.ants, skeleton);
  }
  const { mode, settings } = scenario;
  const { headline, bestS, rows } = summarize(scenario.mode, exact, ants, status);
  const closed = [...roadStates(scenario.changes, history.length)].filter(([, effect]) => effect === "blocked");
  const closedNames = [...new Set(closed.map(([road]) => names.get(road) ?? "Unnamed road"))];
  const suggest = state.demo === "route";
  return frame(
    headline,
    mode.type,
    settings.ants,
    !exact ? skeleton : <>
      {bestS === null && strokes.length > 0 && (
        <div className="blocked">
          <p>Closed: {closedNames.join(", ")}.</p>
          <button onClick={app.undo}>Undo last road change</button>
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th scope="col">Method</th>
            <th scope="col">Drive time</th>
            <th scope="col">Against best</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">
                <i className={`line ${r.key === "antsWarm" ? "ants" : "exact"}`} aria-hidden="true" />
                {r.name}
              </th>
              <td>{r.costS === null ? "None" : duration(r.costS)}</td>
              <td>{r.gap}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {mode.type === "deliveries" && ants?.order && (
        <p className="order">
          Visiting order: {ants.order.slice(1).join(", ")}
          {mode.returnToStart ? ", then back to the start." : "."}
        </p>
      )}
      {suggest && (
        <div className="suggest">
          <p>What happens when a road on their route closes?</p>
          <button disabled={ants?.costS == null} onClick={app.blockBest}>Close one now</button>
        </div>
      )}
    </>,
  );
}

const skeleton = <div className="skeleton" aria-hidden="true" />;

/** The heading and explanation stay in place while a city loads, so nothing jumps. */
function frame(headline: string, mode: Mode["type"], ants: number, body: ReactNode) {
  return (
    <section className="results" aria-label="Comparison">
      <h2 className="headline">{headline}</h2>
      <p className="note about">
        {mode === "route"
          ? `Each lap, ${ants} ants drive from start to finish. Quicker routes keep a stronger trail.`
          : `Each lap, ${ants} ants try an order for the stops. Quicker orders keep a stronger trail.`}
      </p>
      {body}
    </section>
  );
}
