import { useState } from "react";
import { encodeLink } from "../state/link";
import { useApp, type App } from "../state/store";
import { duration, recovery, summarize } from "../state/summary";
import type { Verdict } from "../state/verify";
import { cityOf } from "../types";
import { Convergence } from "./Convergence";

const took = (ms: number) => `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;

function verdictText(v: Verdict): string {
  switch (v.kind) {
    case "checking":
      return "Rerunning on the server.";
    case "waking":
      return "The server is waking up. This can take a few seconds.";
    case "match":
      return `The server got exactly the same time, in ${took(v.ms)}.`;
    case "mismatch":
      return `The server got a different time, in ${took(v.ms)}. That should not happen.`;
    case "busy":
      return "The server is busy. Try again in a moment.";
    case "old-map":
      return "The server has a different version of this map, so it cannot check the run.";
    case "unavailable":
      return "The server cannot be reached. Your results come from this browser and are complete.";
  }
}

export function Progress({ app }: { app: App }) {
  const state = useApp(app);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const { history, comparison, bestByLap, status, exact, verdict } = state;
  const scenario = state.scenario!;
  const { settings, mode, changes } = scenario;
  const lap = history.at(-1);
  const link = encodeLink(scenario);
  const { bestName } = summarize(mode, exact, state.ants, status);
  const cold = comparison?.results.find((r) => r.algorithm === "antsCold")?.history ?? null;
  const searched = exact?.results.filter((r) => r.work > 0) ?? [];
  const checking = verdict?.kind === "checking" || verdict?.kind === "waking";

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}#${link}`);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  }

  return (
    <>
      {history.length > 0 && (
        <Convergence laps={settings.iterations} kept={history} cleared={cold} best={bestByLap} bestName={capital(bestName)} />
      )}
      {comparison ? (
        <Recoveries app={app} />
      ) : (
        changes.some((c) => c.iteration > 1 && c.iteration <= history.length + 1) && (
          <p className="note">When the run ends, you can compare these ants with ants that start over.</p>
        )
      )}
      <dl>
        <div>
          <dt>Lap</dt>
          <dd>
            {lap?.iteration ?? 0} of {settings.iterations}
          </dd>
        </div>
        <div>
          <dt>{mode.type === "route" ? "Ants that arrived" : "Ants that finished"}</dt>
          <dd>
            {lap?.arrived ?? 0} of {settings.ants}
          </dd>
        </div>
        {searched.length === 2 && (
          <div>
            <dt>Junctions checked</dt>
            <dd>
              Dijkstra {searched[0].work.toLocaleString("en")}, A* {searched[1].work.toLocaleString("en")}
            </dd>
          </div>
        )}
      </dl>
      <div className="actions">
        <button disabled={status !== "finished" || checking} onClick={app.verify}>
          Check on server
        </button>
        <button disabled={!link} onClick={copy}>
          Copy link
        </button>
      </div>
      <p className="note" role="status">
        {verdict && `${verdictText(verdict)} `}
        {!link && "This trip has too many road changes to fit in a link. "}
        {copied === "yes" && "Link copied. It replays this exact run. "}
        {copied === "no" && "The browser blocked copying. Copy the address bar instead. "}
        {!verdict && status !== "finished" && "The server check opens when the run ends."}
      </p>
      <p className="note">
        {mode.type === "route"
          ? `Each lap, ${settings.ants} ants drive from start to finish. Faster routes keep a stronger trail, and the next ants tend to follow it.`
          : `Each lap, ${settings.ants} ants try an order for the stops. Quicker orders leave a stronger trail between stops.`}{" "}
        {cityOf(scenario.city).name} streets come from OpenStreetMap. Turn restrictions are ignored.
      </p>
    </>
  );
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The main experiment: is an old trail a help or a trap after a road changes? */
function Recoveries({ app }: { app: App }) {
  const { comparison, scenario } = useApp(app);
  const changedOn = scenario!.changes.findLast((c) => c.iteration > 1)!.iteration;
  const kinds = [
    ["ants", "Trail kept", recovery(comparison!, "antsWarm", changedOn)],
    ["cleared", "Trail cleared", recovery(comparison!, "antsCold", changedOn)],
  ] as const;
  return (
    <table className="recovery">
      <caption>After the last road change</caption>
      <thead>
        <tr>
          <th scope="col">Ants</th>
          <th scope="col">Final time</th>
          <th scope="col">Within 5% of best</th>
        </tr>
      </thead>
      <tbody>
        {kinds.map(([kind, name, r]) => (
          <tr key={kind}>
            <th scope="row">
              <i className={`line ${kind}`} aria-hidden="true" />
              {name}
            </th>
            <td>{r.costS === null ? "None" : duration(r.costS)}</td>
            <td>{r.laps === null ? "Never" : `${r.laps} ${r.laps === 1 ? "lap" : "laps"}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
