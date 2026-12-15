import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { createApp } from "../state/store";
import { connect } from "../test/harness";
import { Panel } from "./Panel";

async function boston() {
  const { client } = connect();
  const app = createApp(client, { reducedMotion: true, dark: false, antLimit: 10 });
  await app.selectCity("boston");
  await vi.waitFor(() => expect(app.get().exact).not.toBeNull());
  return app;
}

test("no route shows blocked roads and Undo", async () => {
  const app = await boston();
  const { positions, starts } = app.get().info!.roads;
  const [lon, lat] = app.get().points[0].map(Math.fround);
  const exits = [...starts.keys()].filter((e) => positions[starts[e] * 2] === lon && positions[starts[e] * 2 + 1] === lat);
  app.changeRoads(exits, "blocked");
  render(<Panel app={app} />);
  expect(await screen.findByRole("heading", { name: "No route connects these points." })).toBeTruthy();
  const name = app.get().names.get(exits[0]) ?? "Unnamed road";
  expect(screen.getByText(/^Closed:/).textContent).toContain(name);
  await userEvent.click(screen.getByRole("button", { name: "Undo last road change" }));
  expect(await screen.findByRole("heading", { name: "Press Run to release the ants." })).toBeTruthy();
});

test("a street can be found and closed from the keyboard", async () => {
  const app = await boston();
  const user = userEvent.setup();
  render(<Panel app={app} />);
  await user.click(screen.getByRole("tab", { name: "Edit" }));
  await user.type(screen.getByRole("searchbox", { name: "Find a street" }), "beacon street");
  const close = await screen.findByRole("button", { name: "Close Beacon Street" });
  close.focus();
  await user.keyboard("{Enter}");
  await vi.waitFor(() => expect(app.get().scenario!.changes.length).toBeGreaterThan(2));
  app.undo();
  await vi.waitFor(() => expect(app.get().scenario!.changes).toEqual([]));
});

test("the first screen explains the ants, and deliveries show their visiting order", async () => {
  const app = await boston();
  render(<Panel app={app} />);
  const results = screen.getByRole("region", { name: "Comparison" });
  expect(results.textContent).toContain("200 ants drive from start to finish");
  act(() => {
    app.chooseDemo("deliveries");
    app.step();
  });
  const line = await screen.findByText(/^Visiting order:/);
  const order = app.get().ants!.order!;
  expect(order[0]).toBe(0);
  expect(line.textContent).toBe(`Visiting order: ${order.slice(1).join(", ")}, then back to the start.`);
});
