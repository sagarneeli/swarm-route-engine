import { expect, test, vi } from "vitest";
import type { Scenario } from "../types";
import { verify, type Verdict } from "./verify";

const scenario = { mode: { type: "route", from: 1, to: 2 } } as Scenario;
const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });
const solved = (costS: number) =>
  reply(200, { computeMs: 12.5, report: { results: [{ algorithm: "antsWarm", costS }], provenOptimal: false } });

async function outcomes(fetcher: typeof fetch) {
  const seen: Verdict[] = [];
  await verify(scenario, 381.25, (v) => seen.push(v), fetcher);
  return seen;
}

test("verify shows match, mismatch, waking and unavailable", async () => {
  expect(await outcomes(solved(381.25))).toEqual([{ kind: "checking" }, { kind: "match", ms: 12.5 }]);
  expect((await outcomes(solved(400))).at(-1)).toEqual({ kind: "mismatch", ms: 12.5 });
  expect((await outcomes(reply(409, {}))).at(-1)).toEqual({ kind: "old-map" });
  expect((await outcomes(reply(429, {}))).at(-1)).toEqual({ kind: "busy" });
  // Trying again would not help, because the run itself is too long.
  expect((await outcomes(reply(504, {}))).at(-1)).toEqual({ kind: "too-long" });
  expect((await outcomes(reply(500, {}))).at(-1)).toEqual({ kind: "unavailable" });
  expect((await outcomes(() => Promise.reject(new TypeError("offline")))).at(-1)).toEqual({ kind: "unavailable" });

  vi.useFakeTimers();
  const slow = outcomes(async () => {
    await new Promise((done) => setTimeout(done, 5000));
    return solved(381.25)();
  });
  await vi.advanceTimersByTimeAsync(5000);
  vi.useRealTimers();
  expect((await slow).map((v) => v.kind)).toEqual(["checking", "waking", "match"]);
});
