import type { Map } from "maplibre-gl";
import { useEffect, useState } from "react";

/** Tick spacing in seconds of arc. */
const STEPS = [5, 10, 15, 30, 60, 120, 300, 600];
const BAND = 5;

interface Tick {
  at: number;
  to: number;
  filled: boolean;
  label: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function degrees(seconds: number, positive: string, negative: string) {
  const s = Math.abs(Math.round(seconds));
  const side = seconds < 0 ? negative : positive;
  return `${Math.floor(s / 3600)}°${pad(Math.floor(s / 60) % 60)}′${pad(s % 60)}″${side}`;
}

function ticks(from: number, to: number, px: (degree: number) => number, sides: [string, string]): Tick[] {
  const size = Math.abs(px(to) - px(from));
  const span = Math.abs(to - from) * 3600;
  const step = STEPS.find((s) => (s / span) * size >= 110) ?? STEPS[STEPS.length - 1];
  const [low, high] = [Math.min(from, to), Math.max(from, to)];
  const out: Tick[] = [];
  for (let n = Math.floor((low * 3600) / step); n <= (high * 3600) / step; n++) {
    const [a, b] = [px((n * step) / 3600), px(((n + 1) * step) / 3600)];
    out.push({ at: a, to: b, filled: n % 2 === 0, label: degrees(n * step, ...sides) });
  }
  return out;
}

/** The frame of a survey sheet: bands and coordinates that follow the map. */
export function Collar({ map }: { map: Map }) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const update = () => redraw((n) => n + 1);
    const heard = [map.on("move", update), map.on("resize", update)];
    return () => heard.forEach((h) => h.unsubscribe());
  }, [map]);

  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const [west, north] = map.unproject([0, 0]).toArray();
  const [east, south] = map.unproject([w, h]).toArray();
  const across = ticks(west, east, (lon) => map.project([lon, north]).x, ["E", "W"]);
  const down = ticks(north, south, (lat) => map.project([west, lat]).y, ["N", "S"]);
  const inside = (at: number, size: number) => at > 90 && at < size - 90;
  return (
    <svg className="collar" width={w} height={h} aria-hidden="true">
      {across.map((t) => (
        <g key={t.label}>
          {t.filled && <path d={`M${t.at} 0H${t.to}V${BAND}H${t.at}ZM${t.at} ${h - BAND}H${t.to}V${h}H${t.at}Z`} />}
          {inside(t.at, w) && (
            <text x={t.at + 4} y={BAND + 12}>
              {t.label}
            </text>
          )}
        </g>
      ))}
      {down.map((t) => (
        <g key={t.label}>
          {t.filled && <path d={`M0 ${t.at}V${t.to}H${BAND}V${t.at}ZM${w - BAND} ${t.at}V${t.to}H${w}V${t.at}Z`} />}
          {inside(t.at, h) && (
            <text transform={`translate(${BAND + 12} ${t.at - 4}) rotate(-90)`}>{t.label}</text>
          )}
        </g>
      ))}
      <rect x={0.5} y={0.5} width={w - 1} height={h - 1} />
      <rect x={BAND} y={BAND} width={w - 2 * BAND} height={h - 2 * BAND} />
    </svg>
  );
}
