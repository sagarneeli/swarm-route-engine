import { ChevronDown, ChevronUp, Moon, Sun, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { EngineClient } from "./engine/client";
import { MapView } from "./map/MapView";
import { CityPicker } from "./panels/CityPicker";
import { Controls } from "./panels/Controls";
import { Panel } from "./panels/Panel";
import { Scenarios } from "./panels/Scenarios";
import { encodeLink } from "./state/link";
import { useApp, type App as AppStore } from "./state/store";

export function App({ app, client }: { app: AppStore; client: EngineClient }) {
  const state = useApp(app);
  const [open, setOpen] = useState(false);
  const other = state.theme === "dark" ? "light" : "dark";
  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

  // The address always replays what is on screen, so refresh and bookmarks work.
  useEffect(() => {
    if (!state.scenario) return;
    const link = encodeLink(state.scenario);
    history.replaceState(null, "", link ? `#${link}` : location.pathname);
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
        <MapView app={app} client={client} />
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
        <Panel app={app} />
      </aside>
    </div>
  );
}
