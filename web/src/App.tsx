import { ChevronDown, ChevronUp, Moon, Sun, X } from "lucide-react";
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import type { EngineClient } from "./engine/client";
import { CityPicker } from "./panels/CityPicker";
import { Controls } from "./panels/Controls";
import { Panel } from "./panels/Panel";
import { Perf } from "./panels/Perf";
import { Scenarios } from "./panels/Scenarios";
import { encodeLink } from "./state/link";
import { useApp, type App as AppStore } from "./state/store";

// Most of the code is the map, so the rest of the page does not wait for it.
const MapView = lazy(() => import("./map/MapView").then((m) => ({ default: m.MapView })));

// The same width at which theme.css moves the results below the map.
const small = window.matchMedia("(max-width: 56rem)");
const onResize = (f: () => void) => {
  small.addEventListener("change", f);
  return () => small.removeEventListener("change", f);
};

export function App({ app, client }: { app: AppStore; client: EngineClient }) {
  const state = useApp(app);
  const [open, setOpen] = useState(false);
  const narrow = useSyncExternalStore(onResize, () => small.matches);
  const other = state.theme === "dark" ? "light" : "dark";
  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

  // The address always replays what is on screen, so refresh and bookmarks work.
  useEffect(() => {
    if (!state.scenario) return;
    const link = encodeLink(state.scenario);
    history.replaceState(null, "", link ? `#${link}` : location.pathname + location.search);
  }, [state.scenario]);

  return (
    <div className="app">
      <header>
        <h1>Swarm Route Engine</h1>
        <CityPicker city={state.city} loading={state.loading} onSelect={app.selectCity} />
        <Scenarios demo={state.demo} disabled={!state.info} onSelect={app.chooseDemo} />
        <button className="icon" aria-label={`Use ${other} theme`} onClick={() => app.setTheme(other)}>
          {other === "dark" ? <Moon /> : <Sun />}
        </button>
      </header>
      <main>
        <Suspense fallback={<div className="map" aria-busy="true" />}>
          <MapView app={app} client={client} />
        </Suspense>
        {app.options.perf && <Perf ants={Math.min(app.options.antLimit, state.scenario?.settings.ants ?? 0)} />}
        {state.notice && (
          <div className="notice" role="alert">
            <p>{state.notice}</p>
            <button className="icon" aria-label="Dismiss" onClick={app.dismiss}>
              <X />
            </button>
          </div>
        )}
      </main>
      <Controls app={app} />
      <aside className={open ? "open" : ""} aria-label="Results">
        <button
          className="icon more"
          aria-label="Details"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronDown /> : <ChevronUp />}
        </button>
        <Panel app={app} folded={narrow && !open} />
      </aside>
    </div>
  );
}
