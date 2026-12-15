import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { createApp } from "../state/store";
import { connect } from "../test/harness";
import { Panel } from "./Panel";

const FACTS = [
  { id: "f1", text: "The best possible route takes 371.0 seconds." },
  { id: "f2", text: "Ants found a route of 380.6 seconds." },
];
const tuned = { ants: 200, iterations: 60, alpha: 2, beta: 4, evaporation: 0.3, seed: 1 };
const proposal = { settings: tuned, baselineCostS: 400, proposedCostS: 372, factIds: ["f1", "f2"] };

/** A server whose events arrive when the test says so. */
function server() {
  let stream: ReadableStreamDefaultController<Uint8Array>;
  const requests: { body: { question: string }; signal: AbortSignal }[] = [];
  const fetcher = (async (_: string, init: RequestInit) => {
    requests.push({ body: JSON.parse(init.body as string), signal: init.signal! });
    return new Response(new ReadableStream({ start: (c) => void (stream = c) }));
  }) as typeof fetch;
  const sendText = (text: string) => act(async () => stream.enqueue(new TextEncoder().encode(text)));
  const send = (event: string, data: unknown) =>
    sendText(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  return { fetcher, requests, send, sendText, end: () => act(async () => stream.close()) };
}

async function open(fetcher: typeof fetch) {
  const { client } = connect();
  const app = createApp(client, { reducedMotion: true, dark: false, antLimit: 10 });
  await app.selectCity("boston");
  await vi.waitFor(() => expect(app.get().exact).not.toBeNull());
  const user = userEvent.setup();
  render(<Panel app={app} fetcher={fetcher} />);
  await user.click(screen.getByRole("tab", { name: "Copilot" }));
  return { app, user };
}

async function asked() {
  const api = server();
  const opened = await open(api.fetcher);
  await opened.user.type(screen.getByRole("textbox", { name: "Ask about this trip" }), "Why this way?");
  await opened.user.click(screen.getByRole("button", { name: "Ask" }));
  return { ...api, ...opened };
}

const step = (id: string, label: string, status: string) => ({ id, label, status, factIds: [] });

test("the privacy notice appears before the first question", async () => {
  await open(server().fetcher);
  expect(screen.getByText(/sent to an AI provider, which may keep it/)).toBeTruthy();
});

test("steps appear in order", async () => {
  const { send, sendText, requests } = await asked();
  expect(requests[0].body.question).toBe("Why this way?");
  await send("step", step("scenario", "Running your scenario", "running"));
  await send("step", step("scenario", "Running your scenario", "done"));
  // Events can be split anywhere, and the server sends comments to keep the line open.
  await sendText(`: \n\nevent: step\nda`);
  await sendText(`ta: ${JSON.stringify(step("trial-0", "Testing alpha 1", "running"))}\n\n`);
  const items = within(screen.getByRole("list", { name: "Engine runs" })).getAllByRole("listitem");
  expect(items.map((i) => i.textContent)).toEqual(["Running your scenario, done", "Testing alpha 1, running"]);
});

test("a citation opens its fact, and markup stays text", async () => {
  const { send, end, user } = await asked();
  await send("token", { text: "Ants took <b>380.6</b> seconds [f2]." });
  await send("done", { source: "model", facts: FACTS });
  await end();
  expect(screen.getByText(/<b>380.6<\/b>/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Fact 2" }));
  expect(document.activeElement?.textContent).toContain(FACTS[1].text);
});

test("reset removes partial text, and computed answers are labeled", async () => {
  const { send, end } = await asked();
  await send("token", { text: "A partial answer [f1]." });
  expect(screen.getByText(/A partial answer/)).toBeTruthy();
  await send("reset", {});
  expect(screen.queryByText(/A partial answer/)).toBeNull();
  await send("token", { text: "The best possible route takes 371.0 seconds [f1]." });
  await send("done", { source: "computed", facts: FACTS });
  await end();
  expect(screen.getByRole("heading", { name: "Computed summary" })).toBeTruthy();
});

test("apply changes settings and undo restores them", async () => {
  const { send, end, user, app } = await asked();
  const before = app.get().scenario!.settings;
  await send("token", { text: "Other settings did better [f2]." });
  await send("proposal", proposal);
  await send("done", { source: "model", facts: FACTS });
  await end();
  expect(screen.getByText(/in this test/i).textContent).toContain("6 min 12 s");
  await user.click(screen.getByRole("button", { name: "Apply settings" }));
  expect(app.get().scenario!.settings).toEqual(tuned);
  // Looking at another tab must not lose the way back.
  await user.click(screen.getByRole("tab", { name: "Progress" }));
  await user.click(screen.getByRole("tab", { name: "Copilot" }));
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(app.get().scenario!.settings).toEqual(before);
  // Once the trip itself changes, the test no longer describes it.
  act(() => app.chooseDemo("deliveries"));
  expect((screen.getByRole("button", { name: "Apply settings" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("This answer is about an earlier trip.")).toBeTruthy();
});

test("closing the panel cancels the request", async () => {
  const { requests, user } = await asked();
  expect(requests[0].signal.aborted).toBe(false);
  await user.click(screen.getByRole("tab", { name: "Progress" }));
  expect(requests[0].signal.aborted).toBe(true);
  await user.click(screen.getByRole("tab", { name: "Copilot" }));
  expect(screen.getByRole("button", { name: "Ask" })).toBeTruthy();
});

const failing = (status: number, code: string, message: string) =>
  (async () => new Response(JSON.stringify({ error: { code, message } }), { status })) as typeof fetch;

test("429 shows when to retry", async () => {
  const message = "You can ask 5 questions an hour. Try again in 42 min.";
  const { user } = await open(failing(429, "question_limit", message));
  await user.click(screen.getByRole("button", { name: "How close is this to the best?" }));
  expect((await screen.findByRole("alert")).textContent).toBe(message);
});

test("a different map version disables the panel with a message", async () => {
  const { user } = await open(failing(409, "graph_mismatch", "wrong graph"));
  await user.click(screen.getByRole("button", { name: "How close is this to the best?" }));
  expect(await screen.findByText(/different version of this map/)).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
});

test("a lost connection or a cut-off answer explains itself", async () => {
  const { send, end } = await asked();
  await send("token", { text: "Half an answer [f1]." });
  await end();
  expect((await screen.findByRole("alert")).textContent).toBe("The answer was cut off. Ask again.");
  expect(screen.queryByText(/Half an answer/)).toBeNull();
});
