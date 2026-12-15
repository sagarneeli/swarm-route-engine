import { Ban, Crosshair, Flag, MapPinPlus, Pause, Play, RotateCcw, StepForward, TrafficCone, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { useApp, type App, type Tool } from "../state/store";

const SPEEDS = [0.5, 1, 2, 4];

export function Controls({ app }: { app: App }) {
  const { status, scenario, speed, tool, strokes } = useApp(app);
  const idle = !scenario;
  const running = status === "running";
  const toolButton = (id: Tool, name: string, icon: ReactNode) => (
    <button aria-pressed={tool === id} disabled={idle} onClick={() => app.setTool(id)}>
      {icon}
      {name}
    </button>
  );
  return (
    <div className="controls">
      <div role="group" aria-label="Run">
        <button className="primary" disabled={idle} onClick={() => app.toggleRun()}>
          {running ? <Pause /> : status === "finished" ? <RotateCcw /> : <Play />}
          {running ? "Pause" : status === "finished" ? "Run again" : "Run"}
        </button>
        <button disabled={idle || status === "finished"} onClick={app.step}>
          <StepForward />
          Step
        </button>
        <label className="speed">
          <span>Speed</span>
          <select value={speed} onChange={(e) => app.setSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}x
              </option>
            ))}
          </select>
        </label>
      </div>
      <div role="group" aria-label="Edit the map" className="tools">
        {toolButton("start", "Start", <Crosshair />)}
        {scenario?.mode.type === "deliveries"
          ? toolButton("stop", "Add stop", <MapPinPlus />)
          : toolButton("finish", "Finish", <Flag />)}
        {toolButton("close", "Close road", <Ban />)}
        {toolButton("slow", "Slow road", <TrafficCone />)}
        <button disabled={!strokes.length} onClick={app.undo}>
          <Undo2 />
          Undo
        </button>
      </div>
    </div>
  );
}
