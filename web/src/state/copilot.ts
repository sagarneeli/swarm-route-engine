import { useSyncExternalStore } from "react";
import type { Scenario, Settings } from "../types";
import type { App } from "./store";
import { API_URL } from "./verify";

export interface Fact {
  id: string;
  text: string;
}

export interface Step {
  id: string;
  label: string;
  status: "running" | "done";
}

export interface Proposal {
  settings: Settings;
  baselineCostS: number;
  proposedCostS: number;
}

export interface CopilotState {
  status: "idle" | "asking" | "done" | "failed";
  waking: boolean;
  question: string;
  /** The scenario the answer describes. */
  asked: Scenario | null;
  steps: Step[];
  /** Checked sentences, with citations such as [f2]. Never treated as markup. */
  text: string[];
  facts: Fact[];
  source: "model" | "computed" | null;
  proposal: Proposal | null;
  /** The visitor's settings before they applied the proposal, for Undo. */
  before: Settings | null;
  message: string | null;
  /** The map version the server does not have. */
  wrongMap: string | null;
}

type Event =
  | { name: "step"; data: Step }
  | { name: "token"; data: { text: string } }
  | { name: "reset"; data: object }
  | { name: "proposal"; data: Proposal }
  | { name: "error"; data: { message: string } }
  | { name: "done"; data: { source: "model" | "computed"; facts: Fact[] } };

const EMPTY: CopilotState = {
  status: "idle",
  waking: false,
  question: "",
  asked: null,
  steps: [],
  text: [],
  facts: [],
  source: null,
  proposal: null,
  before: null,
  message: null,
  wrongMap: null,
};

export type Copilot = ReturnType<typeof createCopilot>;

export function createCopilot(app: App, fetcher: typeof fetch = fetch) {
  let state = EMPTY;
  let current: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (next: Partial<CopilotState>) => {
    state = { ...state, ...next };
    listeners.forEach((f) => f());
  };
  const fail = (message: string) => set({ status: "failed", text: [], proposal: null, message });

  function receive({ name, data }: Event) {
    switch (name) {
      case "step": {
        const known = state.steps.some((s) => s.id === data.id);
        return set({ steps: known ? state.steps.map((s) => (s.id === data.id ? data : s)) : [...state.steps, data] });
      }
      case "token":
        return set({ text: [...state.text, data.text] });
      case "reset":
        return set({ text: [] });
      case "proposal":
        return set({ proposal: data });
      case "error":
        return fail(data.message);
      case "done":
        return set({ status: "done", ...data });
    }
  }

  async function ask(question: string) {
    const { scenario } = app.get();
    if (!scenario || !question.trim()) return;
    current?.abort();
    const request = (current = new AbortController());
    const live = () => current === request;
    set({ ...EMPTY, status: "asking", question, asked: scenario });
    // The server sleeps when idle and takes about a minute to start.
    const waking = setTimeout(() => live() && set({ waking: true }), 2500);
    try {
      const reply = await fetcher(`${API_URL}/v1/copilot`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scenario, question }),
        signal: request.signal,
      });
      clearTimeout(waking);
      if (!live()) return;
      set({ waking: false });
      if (reply.status === 409) return set({ status: "failed", wrongMap: scenario.graphHash });
      if (!reply.ok) {
        const body = await reply.json().catch(() => null);
        return fail(body?.error?.message ?? "The copilot had a problem. Try again in a moment.");
      }
      for await (const event of events(reply.body!)) {
        if (!live()) return;
        receive(event);
      }
      if (live() && state.status === "asking") fail("The answer was cut off. Ask again.");
    } catch (e) {
      clearTimeout(waking);
      if (!live()) return;
      console.warn(e);
      fail("The copilot cannot be reached. Everything else on this page still works.");
    }
  }

  return {
    get: () => state,
    subscribe(f: () => void) {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    ask,
    remember: (before: Settings) => set({ before }),
    /** Stops an answer in progress. A finished one stays. */
    cancel() {
      current?.abort();
      current = null;
      if (state.status === "asking") set(EMPTY);
    },
  };
}

/** Reads server-sent events from a POST reply, which EventSource cannot do. */
async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<Event> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop()!;
    for (const block of blocks) {
      const name = /^event: ?(.*)$/m.exec(block)?.[1];
      const data = /^data: ?(.*)$/m.exec(block)?.[1];
      if (name && data) yield { name, data: JSON.parse(data) } as Event;
    }
  }
}

export const useCopilot = (copilot: Copilot) => useSyncExternalStore(copilot.subscribe, copilot.get);
