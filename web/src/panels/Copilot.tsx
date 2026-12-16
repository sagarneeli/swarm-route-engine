import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCopilot, type Copilot as Store, type Proposal } from "../state/copilot";
import { useApp, type App } from "../state/store";
import { duration } from "../state/summary";
import type { Scenario } from "../types";

const EXAMPLES = [
  "How close is this to the best?",
  "Why do ants take longer to settle?",
  "Would other settings do better?",
];
const TUNED = ["alpha", "beta", "evaporation"] as const;

const sameTrip = (a: Scenario, b: Scenario) =>
  a.graphHash === b.graphHash &&
  JSON.stringify([a.mode, a.changes]) === JSON.stringify([b.mode, b.changes]);

export function Copilot({ app, copilot }: { app: App; copilot: Store }) {
  const { scenario, verdict } = useApp(app);
  const state = useCopilot(copilot);
  const [draft, setDraft] = useState(state.question);
  const facts = useRef<HTMLOListElement>(null);
  const { status, steps, text, proposal, asked } = state;
  const asking = status === "asking";
  // Leaving the panel stops the answer, so the server stops working on it too.
  useEffect(() => () => copilot.cancel(), [copilot]);

  if (state.wrongMap === scenario!.graphHash || verdict?.kind === "old-map") {
    return (
      <p>The server has a different version of this map, so the copilot cannot answer. The ants still run here.</p>
    );
  }

  const ask = (question: string) => {
    setDraft(question);
    void copilot.ask(question);
  };
  const openFact = (id: string) => {
    const item = facts.current?.querySelector<HTMLElement>(`[data-fact="${id}"]`);
    if (!item) return;
    item.closest("details")!.open = true;
    item.focus();
  };
  const current = asked !== null && sameTrip(asked, scenario!);

  return (
    <div className="copilot">
      <p className="note">
        Your question is sent to an AI provider, which may keep it. Leave out personal details. This site does not store
        it.
      </p>
      {status === "idle" && (
        <ul className="examples" aria-label="Example questions">
          {EXAMPLES.map((q) => (
            <li key={q}>
              <button onClick={() => ask(q)}>{q}</button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
      >
        <label className="field">
          Ask about this trip
          <textarea rows={2} maxLength={500} value={draft} onChange={(e) => setDraft(e.target.value)} />
        </label>
        <div className="actions">
          {asking ? (
            <button type="button" onClick={copilot.cancel}>
              Stop
            </button>
          ) : (
            <button type="submit" disabled={!draft.trim()}>
              Ask
            </button>
          )}
        </div>
      </form>
      {state.waking && <p role="status">The server is waking up. This can take about a minute.</p>}
      {status === "failed" && state.message && <p role="alert">{state.message}</p>}
      {steps.length > 0 && (
        <details open={asking || undefined}>
          <summary>{asking ? "Running the engine" : `Engine runs, ${steps.length}`}</summary>
          <ol className="steps" aria-label="Engine runs">
            {steps.map((s) => (
              <li key={s.id}>
                {s.status === "done" ? <Check /> : <LoaderCircle className="spin" />}
                <span>
                  {s.label}
                  <span className="visually-hidden">, {s.status}</span>
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
      {(text.length > 0 || status === "done") && (
        <section className="answer">
          <h3>{state.source === "computed" ? "Computed summary" : "Answer"}</h3>
          {status === "done" && !current && <p className="note">This answer is about an earlier trip.</p>}
          <div aria-live="polite">
            {text.map((sentence, i) => (
              <Cited key={i} text={sentence} ready={status === "done"} onOpen={openFact} />
            ))}
          </div>
          {state.source && (
            <p className="note">
              {state.source === "computed"
                ? "Built from the engine runs, without AI."
                : "Written by AI. Every number was checked against the engine runs."}
            </p>
          )}
        </section>
      )}
      {proposal && status === "done" && <Suggestion app={app} copilot={copilot} proposal={proposal} current={current} />}
      {state.facts.length > 0 && (
        <details>
          <summary>Facts from the runs, {state.facts.length}</summary>
          <ol className="facts" ref={facts}>
            {state.facts.map((f) => (
              <li key={f.id} data-fact={f.id} tabIndex={-1}>
                {f.text}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

/** Model text is split into strings and buttons. It never becomes markup. */
function Cited({ text, ready, onOpen }: { text: string; ready: boolean; onOpen: (id: string) => void }) {
  return (
    <p>
      {text.split(/\[(f\d+)\]/).map((part, i) =>
        i % 2 === 0 ? (
          part
        ) : (
          <button key={i} className="cite" disabled={!ready} aria-label={`Fact ${part.slice(1)}`} onClick={() => onOpen(part)}>
            {part.slice(1)}
          </button>
        ),
      )}
    </p>
  );
}

interface SuggestionProps {
  app: App;
  copilot: Store;
  proposal: Proposal;
  current: boolean;
}

function Suggestion({ app, copilot, proposal, current }: SuggestionProps) {
  const { settings } = useApp(app).scenario!;
  const { before } = useCopilot(copilot);
  const tuned = Object.fromEntries(TUNED.map((k) => [k, proposal.settings[k]]));
  const applied = TUNED.every((k) => settings[k] === proposal.settings[k]);
  return (
    <section className="proposal">
      <h3>Suggested settings</h3>
      <p>
        Alpha {proposal.settings.alpha}, beta {proposal.settings.beta}, evaporation {proposal.settings.evaporation}. In
        this test, the ants' time went from {duration(proposal.baselineCostS)} to {duration(proposal.proposedCostS)}. A
        full run may differ.
      </p>
      <div className="actions">
        {applied && before ? (
          <button onClick={() => app.setSettings(before)}>Undo</button>
        ) : (
          <button
            disabled={!current || applied}
            onClick={() => {
              copilot.remember(settings);
              app.setSettings(tuned);
            }}
          >
            Apply settings
          </button>
        )}
      </div>
    </section>
  );
}
