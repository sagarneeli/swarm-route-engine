import type { CityId } from "../types";
import { createHost, type Request } from "./host";
import init, { Engine } from "./pkg/engine_wasm.js";

const graphs = import.meta.glob<string>("../../../data/graphs/*.graph", {
  query: "?url",
  import: "default",
  eager: true,
});

async function open(city: CityId) {
  const [reply] = await Promise.all([fetch(graphs[`../../../data/graphs/${city}.graph`]), init()]);
  if (!reply.ok) throw new Error(`${city} graph: HTTP ${reply.status}`);
  return new Engine(new Uint8Array(await reply.arrayBuffer()));
}

const host = createHost(open, (reply, transfer = []) => postMessage(reply, { transfer }));
onmessage = (e: MessageEvent<Request>) => host(e.data);
