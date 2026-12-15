import { useRef, useState, type KeyboardEvent } from "react";
import { useApp, type App } from "../state/store";
import { Edit } from "./Edit";
import { Progress } from "./Progress";
import { Results } from "./Results";

const TABS = ["Progress", "Edit"] as const;

/** The comparison stays in view. Everything else shares the space below it. */
export function Panel({ app }: { app: App }) {
  const state = useApp(app);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Progress");
  const list = useRef<HTMLDivElement>(null);
  if (!state.scenario) return <div className="skeleton" aria-hidden="true" />;

  const onKeyDown = (e: KeyboardEvent) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!move) return;
    const next = (TABS.indexOf(tab) + move + TABS.length) % TABS.length;
    setTab(TABS[next]);
    (list.current!.children[next] as HTMLElement).focus();
  };
  return (
    <>
      <Results app={app} />
      <div className="details">
        <div role="tablist" aria-label="Details" ref={list} onKeyDown={onKeyDown}>
          {TABS.map((name) => (
            <button
              key={name}
              role="tab"
              id={`tab-${name}`}
              aria-selected={tab === name}
              aria-controls="tab-panel"
              tabIndex={tab === name ? 0 : -1}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>
          {tab === "Progress" ? <Progress app={app} /> : <Edit app={app} />}
        </div>
      </div>
    </>
  );
}
