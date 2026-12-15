import { Crosshair, Flag, Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { useApp, type App } from "../state/store";

const SPEEDS = [0.5, 1, 2, 4];

export function Controls({ app }: { app: App }) {
  const { status, scenario, speed, tool } = useApp(app);
  const idle = !scenario;
  const running = status === "running";
  return (
    <div className="controls" role="toolbar" aria-label="Run and edit">
      <button className="primary" disabled={idle} onClick={() => app.toggleRun()}>
        {running ? <Pause /> : status === "finished" ? <RotateCcw /> : <Play />}
        {running ? "Pause" : status === "finished" ? "Run again" : "Run"}
      </button>
      <button disabled={idle || status === "finished"} onClick={app.step}>
        <StepForward />
        Step
      </button>
      <label className="speed">
        Speed
        <select value={speed} onChange={(e) => app.setSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
      </label>
      <span className="gap" />
      <button aria-pressed={tool === "from"} disabled={idle} onClick={() => app.setTool("from")}>
        <Crosshair />
        Move start
      </button>
      <button aria-pressed={tool === "to"} disabled={idle} onClick={() => app.setTool("to")}>
        <Flag />
        Move finish
      </button>
    </div>
  );
}
