import { useApp, type App } from "../state/store";
import { duration, roadStates, summarize } from "../state/summary";

/** Laps to watch before suggesting a road closure. */
const SUGGEST_AFTER = 8;

export function Results({ app }: { app: App }) {
  const state = useApp(app);
  const { exact, ants, history, status, names, strokes } = state;
  const scenario = state.scenario!;
  const { headline, bestS, rows } = summarize(scenario.mode, exact, ants, status);
  const closed = [...roadStates(scenario.changes, history.length)].filter(([, effect]) => effect === "blocked");
  const closedNames = [...new Set(closed.map(([road]) => names.get(road) ?? "Unnamed road"))];
  const suggest =
    state.demo === "route" && ants?.costS != null && (history.length >= SUGGEST_AFTER || status === "finished");
  return (
    <section className="results" aria-label="Comparison">
      <h2 className="headline">{headline}</h2>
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
      {suggest && (
        <div className="suggest">
          <p>What happens when a road on their route closes?</p>
          <button onClick={app.blockBest}>Close one now</button>
        </div>
      )}
    </section>
  );
}
