import { readFileSync } from "node:fs";
import { createClient, type Port } from "../engine/client";
import { createHost, type Request } from "../engine/host";
import { Engine, initSync } from "../engine/pkg/engine_wasm.js";
import type { CityId } from "../types";

const at = (path: string) => readFileSync(new URL(path, `file://${process.cwd()}/src/`));

/** The real engine and client, joined without a browser worker. */
export function connect() {
  initSync({ module: at("engine/pkg/engine_wasm_bg.wasm") });
  const downloads: CityId[] = [];
  const offline = new Set<CityId>();
  const port: Port = { postMessage: (m) => queueMicrotask(() => host(m as Request)), onmessage: null };
  const host = createHost(
    async (city) => {
      downloads.push(city);
      if (offline.has(city)) throw new Error("offline");
      return new Engine(at(`../../data/graphs/${city}.graph`));
    },
    (data) => queueMicrotask(() => port.onmessage?.({ data })),
  );
  return { client: createClient(port), downloads, offline };
}
