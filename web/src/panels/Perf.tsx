import { useEffect, useState } from "react";

const WINDOW_MS = 30_000;

/** Frame times on this device over the last 30 seconds. Open the site with ?perf=1. */
export function Perf({ ants }: { ants: number }) {
  const [text, setText] = useState("Measuring");
  useEffect(() => {
    const frames: { at: number; ms: number }[] = [];
    let last = performance.now();
    let next = requestAnimationFrame(function tick(now) {
      frames.push({ at: now, ms: now - last });
      last = now;
      while (frames[0].at < now - WINDOW_MS) frames.shift();
      next = requestAnimationFrame(tick);
    });
    const timer = setInterval(() => {
      const ms = frames.map((f) => f.ms).sort((a, b) => a - b);
      const at = (p: number) => ms[Math.ceil(ms.length * p) - 1]?.toFixed(1);
      const seconds = Math.round((last - frames[0].at) / 1000);
      setText(`p50 ${at(0.5)} ms, p95 ${at(0.95)} ms over ${seconds} s`);
    }, 1000);
    return () => {
      cancelAnimationFrame(next);
      clearInterval(timer);
    };
  }, []);
  return (
    <p className="perf" role="group" aria-label="Frame times">
      {ants} ants, {text}
    </p>
  );
}
