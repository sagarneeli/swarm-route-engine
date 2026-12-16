import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { duration } from "../state/summary";
import type { IterationStats } from "../types";

const W = 320;
const H = 168;
const LEFT = 42;
const RIGHT = 10;
const TOP = 10;
const BOTTOM = 24;

interface Props {
  laps: number;
  /** Ants that keep their trail. */
  kept: IterationStats[];
  /** Ants that start over when roads change. Known only after the run. */
  cleared: IterationStats[] | null;
  best: { lap: number; costS: number | null }[];
  bestName: string;
}

const minutes = (s: number) => `${(s / 60).toFixed(1)} min`;

/** Quickest drive found so far, lap by lap, against the quickest there is. */
export function Convergence({ laps, kept, cleared, best, bestName }: Props) {
  const [lap, setLap] = useState<number | null>(null);
  const bestAt = (n: number) => best.findLast((b) => b.lap < n)?.costS ?? null;
  const costs = [...kept, ...(cleared ?? [])].map((h) => h.bestS).concat(best.map((b) => b.costS));
  const known = costs.filter((c): c is number => c !== null);
  if (!known.length) return null;

  const low = Math.min(...known);
  // At least a second apart, so a trip that takes no time still has a scale.
  const high = Math.max(...known, low * 1.05, low + 1);
  const pad = (high - low) * 0.08;
  const x = (n: number) => LEFT + ((n - 1) / Math.max(1, laps - 1)) * (W - LEFT - RIGHT);
  const y = (c: number) => TOP + ((high + pad - c) / (high - low + 2 * pad)) * (H - TOP - BOTTOM);

  /** A line that breaks where there was no route. */
  const path = (points: [number, number | null][]) => {
    let pen = "M";
    return points
      .map(([n, c]) => {
        if (c === null) return ((pen = "M"), "");
        const part = `${pen}${x(n).toFixed(1)} ${y(c).toFixed(1)}`;
        pen = "L";
        return part;
      })
      .join("");
  };
  const ofLaps = (list: IterationStats[]) => path(list.map((h) => [h.iteration, h.bestS]));
  const bestPath = path(
    best.flatMap(({ lap: from, costS }, i): [number, number | null][] => [
      [from + 1, costS],
      [Math.max(from + 1, best[i + 1] ? best[i + 1].lap + 1 : laps), costS],
    ]),
  );

  const last = kept.length;
  const shown = lap === null ? null : Math.max(1, Math.min(lap, last));
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const across = ((e.clientX - box.left) / box.width) * W;
    setLap(Math.round(((across - LEFT) / (W - LEFT - RIGHT)) * (laps - 1)) + 1);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const move = { ArrowRight: 1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (!move) return;
    e.preventDefault();
    setLap(Math.max(1, Math.min(last, (shown ?? last) + move)));
  };
  const readout = (n: number) => {
    const say = (c: number | null | undefined) => (c == null ? "none" : duration(c));
    return [
      ["ants", cleared ? "Trail kept" : "Ants", say(kept[n - 1]?.bestS)],
      ...(cleared ? [["cleared", "Trail cleared", say(cleared[n - 1]?.bestS)]] : []),
      ["exact", bestName, say(bestAt(n))],
    ];
  };
  const at = shown ?? last;

  return (
    <figure className="chart">
      <figcaption>Quickest drive found so far</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="slider"
        tabIndex={0}
        aria-label="Lap"
        aria-valuemin={1}
        aria-valuemax={Math.max(1, last)}
        aria-valuenow={Math.max(1, at)}
        aria-valuetext={`Lap ${at}. ${at ? readout(at).map(([, name, value]) => `${name}: ${value}`).join(". ") : ""}`}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setLap(null)}
        onBlur={() => setLap(null)}
        onKeyDown={onKeyDown}
      >
        {[low, (low + high) / 2, high].map((c) => (
          <g key={c}>
            <line className="grid" x1={LEFT} x2={W - RIGHT} y1={y(c)} y2={y(c)} />
            <text x={LEFT - 6} y={y(c) + 3.5} textAnchor="end">
              {minutes(c).replace(" min", "")}
            </text>
          </g>
        ))}
        <text x={LEFT} y={H - 6}>
          Lap 1
        </text>
        <text x={W - RIGHT} y={H - 6} textAnchor="end">
          {laps}
        </text>
        {best.slice(1).map((b) => (
          <line key={b.lap} className="change" x1={x(b.lap + 1)} x2={x(b.lap + 1)} y1={TOP} y2={H - BOTTOM} />
        ))}
        <path className="exact" d={bestPath} />
        {cleared && <path className="cleared" d={ofLaps(cleared)} />}
        <path className="ants" d={ofLaps(kept)} />
        {shown !== null && last > 0 && (
          <line className="cross" x1={x(shown)} x2={x(shown)} y1={TOP} y2={H - BOTTOM} />
        )}
        {kept[at - 1]?.bestS != null && <circle cx={x(at)} cy={y(kept[at - 1].bestS!)} r={4.5} />}
      </svg>
      {at > 0 && (
        <ul className="readout">
          <li>Lap {at}</li>
          {readout(at).map(([kind, name, value]) => (
            <li key={kind}>
              <i className={`line ${kind}`} aria-hidden="true" />
              {name} <b>{value}</b>
            </li>
          ))}
        </ul>
      )}
      <p className="axis">Vertical axis in minutes. {best.length > 1 && "The vertical line marks a road change."}</p>
    </figure>
  );
}
