import { useRef, useState, type KeyboardEvent } from "react";
import { createCopilot } from "../state/copilot";
import { useApp, type App } from "../state/store";
import { Copilot } from "./Copilot";
import { Edit } from "./Edit";
import { Progress } from "./Progress";
import { Results } from "./Results";

const TABS = ["Progress", "Edit", "Copilot"] as const;

/** The comparison stays in view. Everything else shares the space below it. */
interface Props {
  app: App;
  /** Phones fold the details away. Hidden details are not drawn, which keeps the animation smooth. */
  folded?: boolean;
  fetcher?: typeof fetch;
}

export function Panel({ app, folded = false, fetcher }: Props) {
  const state = useApp(app);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Progress");
  const [copilot] = useState(() => createCopilot(app, fetcher));
  const list = useRef<HTMLDivElement>(null);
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
      {state.scenario && !folded && (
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
          {tab === "Progress" && <Progress app={app} />}
          {tab === "Edit" && <Edit app={app} />}
          {tab === "Copilot" && <Copilot app={app} copilot={copilot} />}
        </div>
      </div>
      )}
    </>
  );
}
