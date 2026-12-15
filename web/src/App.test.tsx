import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { App } from "./App";
import { createApp } from "./state/store";
import { connect } from "./test/harness";

vi.mock("./map/MapView", () => ({
  MapView() {
    throw new Error("the file is gone");
  },
}));

test("without the map, the results stay on screen", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { client } = connect();
  const app = createApp(client, { reducedMotion: true, dark: false, antLimit: 10 });
  await app.selectCity("boston");
  render(<App app={app} client={client} />);
  expect(await screen.findByText(/map could not be loaded/, {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  expect(screen.getByRole("table")).toBeTruthy();
});
