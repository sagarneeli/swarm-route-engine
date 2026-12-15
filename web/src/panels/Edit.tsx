import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { heading } from "../map/layers";
import { MAX_STOPS, SETTINGS, useApp, type App } from "../state/store";
import { roadStates } from "../state/summary";
import type { Effect, Settings, Street } from "../types";

/** Everything the map tools do, without needing the map. */
export function Edit({ app }: { app: App }) {
  const { scenario } = useApp(app);
  return (
    <>
      <Streets app={app} />
      {scenario!.mode.type === "deliveries" && <Stops app={app} />}
      <Changes app={app} />
      <Tune key={JSON.stringify(scenario!.settings)} app={app} />
    </>
  );
}

function Streets({ app }: { app: App }) {
  const { scenario, slowBy, info } = useApp(app);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Street[] | null>(null);
  const deliveries = scenario!.mode.type === "deliveries";
  useEffect(() => {
    let stale = false;
    if (query.trim().length < 2) setFound(null);
    else void app.findStreets(query).then((streets) => stale || setFound(streets.slice(0, 6)));
    return () => void (stale = true);
  }, [query, app, info]);

  const middle = (s: Street) => s.nodes[Math.floor(s.nodes.length / 2)];
  return (
    <section>
      <label className="field">
        Find a street
        <input type="search" value={query} autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
      </label>
      <p className="note" role="status">
        {found ? (found.length ? "" : "No street here has that name.") : "Set points or change whole streets by name."}
      </p>
      {found && found.length > 0 && (
        <ul className="streets">
          {found.map((s) => (
            <li key={s.name}>
              <span>{s.name}</span>
              <div>
                <button aria-label={`Start at ${s.name}`} onClick={() => app.placeAt(0, middle(s))}>
                  Start
                </button>
                {deliveries ? (
                  <button aria-label={`Add a stop at ${s.name}`} onClick={() => app.addStopAt(middle(s))}>
                    Stop
                  </button>
                ) : (
                  <button aria-label={`Finish at ${s.name}`} onClick={() => app.placeAt(1, middle(s))}>
                    Finish
                  </button>
                )}
                <button aria-label={`Close ${s.name}`} onClick={() => app.changeRoads(s.edges, "blocked")}>
                  Close
                </button>
                <button aria-label={`Slow ${s.name}`} onClick={() => app.changeRoads(s.edges, { slowed: slowBy })}>
                  Slow
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Stops({ app }: { app: App }) {
  const { scenario, pointNames } = useApp(app);
  const mode = scenario!.mode;
  if (mode.type !== "deliveries") return null;
  return (
    <section>
      <h3>
        Stops, {mode.stops.length} of {MAX_STOPS}
      </h3>
      <label className="check">
        <input type="checkbox" checked={mode.returnToStart} onChange={(e) => app.setReturn(e.target.checked)} />
        Return to the start
      </label>
      <ol className="list">
        {mode.stops.map((node, i) => (
          <li key={`${i}-${node}`}>
            <span>
              {i + 1}. {pointNames[i + 1] ?? "Unnamed road"}
            </span>
            <button className="icon" aria-label={`Remove stop ${i + 1}`} onClick={() => app.removeStop(i)}>
              <Trash2 />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

const effectName = (e: Effect) => (typeof e === "object" ? `${e.slowed}x slower` : "Closed");

function Changes({ app }: { app: App }) {
  const { scenario, names, info, history } = useApp(app);
  const { reverse } = info!.roads;
  const states = roadStates(scenario!.changes, history.length);
  // One line per street section, even when both directions changed.
  const shown = [...states].filter(([road, e]) => {
    const other = states.get(reverse[road]);
    return !(other && JSON.stringify(other) === JSON.stringify(e) && reverse[road] < road);
  });
  return (
    <section>
      <h3>Road changes</h3>
      {shown.length === 0 && <p className="note">None yet. Use Close road or Slow road, then choose a road.</p>}
      <ul className="list">
        {shown.slice(0, 50).map(([road, effect]) => {
          const name = names.get(road) ?? "Unnamed road";
          const oneSide = reverse[road] >= 0 && !states.has(reverse[road]);
          return (
            <li key={road}>
              <span>
                {effectName(effect)}: {name}
                {oneSide && `, ${heading(info!.roads, road)}`}
              </span>
              <button className="icon" aria-label={`Reopen ${name}`} onClick={() => app.changeRoads([road], "cleared")}>
                <Trash2 />
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length > 50 && <p className="note">And {shown.length - 50} more.</p>}
    </section>
  );
}

const FIELDS: [keyof Settings, string, string, number, number, number][] = [
  ["alpha", "Alpha", "Pull of the trail", 0, 5, 0.1],
  ["beta", "Beta", "Pull of the quickest-looking road", 0, 10, 0.1],
  ["evaporation", "Evaporation", "Trail lost each lap", 0.01, 0.95, 0.01],
  ["ants", "Ants", "Trips tried each lap", 1, 500, 1],
  ["iterations", "Laps", "Length of the run", 1, 500, 1],
  ["seed", "Seed", "Same number, same run", 0, 4294967295, 1],
];

function Tune({ app }: { app: App }) {
  const { settings } = app.get().scenario!;
  const [draft, setDraft] = useState(settings);
  const same = (a: Settings, b: Settings) => FIELDS.every(([k]) => a[k] === b[k]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        app.setSettings(draft);
      }}
    >
      <h3>Settings</h3>
      {FIELDS.map(([key, name, meaning, min, max, step]) => (
        <label key={key} className="setting">
          <span>
            {name} <small>{meaning}</small>
          </span>
          <input
            type="number"
            required
            min={min}
            max={max}
            step={step}
            value={Number.isNaN(draft[key]) ? "" : draft[key]}
            onChange={(e) => setDraft({ ...draft, [key]: e.target.valueAsNumber })}
          />
        </label>
      ))}
      <div className="actions">
        <button type="submit" disabled={same(draft, settings)}>
          Apply and rerun
        </button>
        <button type="button" disabled={same(draft, SETTINGS)} onClick={() => setDraft(SETTINGS)}>
          Use defaults
        </button>
      </div>
    </form>
  );
}
