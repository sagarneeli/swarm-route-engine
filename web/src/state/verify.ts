import type { RunReport, Scenario } from "../types";

export type Verdict =
  | { kind: "checking" | "waking" | "busy" | "old-map" | "unavailable" }
  | { kind: "match" | "mismatch"; ms: number };

/** Same site in production containers, the local API during development. */
export const API_URL: string =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:8080" : "");

/** Reruns the scenario on the server and compares the ants' final time. */
export async function verify(
  scenario: Scenario,
  costS: number | null,
  report: (verdict: Verdict) => void,
  fetcher: typeof fetch = fetch,
) {
  report({ kind: "checking" });
  // The server sleeps when idle and takes a few seconds to start.
  const waking = setTimeout(() => report({ kind: "waking" }), 2500);
  try {
    const reply = await fetcher(`${API_URL}/v1/solve`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario, algorithms: ["antsWarm"] }),
      signal: AbortSignal.timeout(30_000),
    });
    clearTimeout(waking);
    if (reply.status === 409) return report({ kind: "old-map" });
    if (reply.status === 429 || reply.status === 504) return report({ kind: "busy" });
    if (!reply.ok) return report({ kind: "unavailable" });
    const body: { computeMs: number; report: RunReport } = await reply.json();
    const kind = body.report.results[0].costS === costS ? "match" : "mismatch";
    report({ kind, ms: body.computeMs });
  } catch (e) {
    clearTimeout(waking);
    console.warn(e);
    report({ kind: "unavailable" });
  }
}
