import type { AlgorithmResult, Change, Effect, Mode, RunReport } from "../types";

export interface Row {
  key: AlgorithmResult["algorithm"];
  name: string;
  costS: number | null;
  gap: string;
}

export interface Summary {
  headline: string;
  /** Lowest known time. Null means no route, undefined means not measured yet. */
  bestS: number | null | undefined;
  /** What the lowest time is called, such as "optimal order". */
  bestName: string;
  /** What the quickest answer without ants is called. Past 12 stops, ants may beat it. */
  otherName: string;
  rows: Row[];
}

const NAMES: Partial<Record<AlgorithmResult["algorithm"], string>> = {
  dijkstra: "Dijkstra",
  aStar: "A*",
  nearestImproved: "Nearest first",
  exactTour: "Exact search",
};

const SAME = 1e-6;

export const duration = (s: number) => {
  const total = Math.round(s);
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
};

export const percentOver = (cost: number, best: number) => `${((cost / best - 1) * 100).toFixed(1)}%`;

/** The quickest answer that does not involve ants. */
export function bestResult(report: RunReport): AlgorithmResult | null {
  const found = report.results.filter((r) => r.costS !== null);
  return found.reduce<AlgorithmResult | null>((a, b) => (a && a.costS! <= b.costS! + SAME ? a : b), null);
}

/** Says "optimal" or "best" only when an exact method proved it. */
export function summarize(
  mode: Mode,
  report: RunReport | null,
  ants: AlgorithmResult | null,
  status: "paused" | "running" | "finished",
): Summary {
  const route = mode.type === "route";
  const proven = report?.provenOptimal ?? false;
  const title = proven ? (route ? "best" : "optimal") : "best known";
  const bestName = `${title} ${route ? "route" : "order"}`;
  const otherName = proven || route ? bestName : NAMES.nearestImproved!;
  if (!report) return { headline: "Measuring the trip.", bestS: undefined, bestName, otherName, rows: [] };

  const other = bestResult(report)?.costS ?? null;
  const ours = ants?.costS ?? null;
  const bestS = other !== null && ours !== null ? Math.min(other, ours) : other;
  const gap = (cost: number | null) => {
    if (cost === null || bestS === null) return "";
    return cost <= bestS + SAME ? title : `+${percentOver(cost, bestS)}`;
  };
  const row = (r: AlgorithmResult, name: string) => ({ key: r.algorithm, name, costS: r.costS, gap: gap(r.costS) });
  const rows: Row[] = [
    { key: "antsWarm", name: "Ants", costS: ours, gap: gap(ours) },
    // Past 12 stops there is no exact answer to list.
    ...report.results.filter((r) => route || r.costS !== null).map((r) => row(r, NAMES[r.algorithm]!)),
  ];
  return { headline: headline(), bestS, bestName, otherName, rows };

  function headline() {
    if (bestS === null) return `No route connects these ${route ? "points" : "stops"}.`;
    if (ours === null) {
      return status === "paused" ? "Press Run to release the ants." : "Ants are still looking for a way through.";
    }
    if (ours <= bestS + SAME) return `Ants found the ${bestName}.`;
    return `Ants are ${percentOver(ours, bestS)} slower than the ${bestName}.`;
  }
}

/** Roads that differ from normal once this many laps are done. */
export function roadStates(changes: Change[], lapsDone: number): Map<number, Effect> {
  const states = new Map<number, Effect>();
  for (const { iteration, edge, effect } of changes) {
    if (iteration > lapsDone + 1) break;
    if (effect === "cleared") states.delete(edge);
    else states.set(edge, effect);
  }
  return states;
}

export interface Recovery {
  costS: number | null;
  /** Laps after the last change until within 5% of the best time. */
  laps: number | null;
}

/** How each kind of ant coped with the last road change. */
export function recovery(report: RunReport, algorithm: "antsWarm" | "antsCold", changedOn: number): Recovery {
  const result = report.results.find((r) => r.algorithm === algorithm)!;
  const best = Math.min(...report.results.map((r) => r.costS ?? Infinity));
  const close = result.history!.find(
    (h) => h.iteration >= changedOn && h.bestS !== null && h.bestS <= best * 1.05,
  );
  return { costS: result.costS, laps: close ? close.iteration - changedOn + 1 : null };
}
