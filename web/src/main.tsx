import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "./theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { createClient, type Port } from "./engine/client";
import { createApp } from "./state/store";
import { wake } from "./state/verify";

const matches = (query: string) => window.matchMedia(query).matches;
const worker = new Worker(new URL("./engine/worker.ts", import.meta.url), { type: "module" });
const client = createClient(worker as Port);
const app = createApp(client, {
  reducedMotion: matches("(prefers-reduced-motion: reduce)"),
  dark: matches("(prefers-color-scheme: dark)"),
  perf: new URLSearchParams(location.search).get("perf") === "1",
  antLimit: matches("(pointer: coarse)") ? 75 : 200,
});
void app.open(location.hash);
wake();
// Another shared link can arrive while the page is open.
window.addEventListener("hashchange", () => void app.open(location.hash));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App app={app} client={client} />
  </StrictMode>,
);
