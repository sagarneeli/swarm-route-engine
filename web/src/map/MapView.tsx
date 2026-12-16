import "maplibre-gl/dist/maplibre-gl.css";
import { PathStyleExtension, type PathStyleExtensionProps } from "@deck.gl/extensions";
import { TripsLayer } from "@deck.gl/geo-layers";
import { PathLayer, TextLayer } from "@deck.gl/layers";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { Map, Marker, type MapMouseEvent } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { EngineClient } from "../engine/client";
import { LAP_MS, useApp, type App, type Slowdown, type State, type Tool } from "../state/store";
import { bestResult, roadStates } from "../state/summary";
import { cityOf, type Effect, type Frame, type LonLat, type Trip } from "../types";
import { Collar } from "./Collar";
import { joinRoads, nearestRoad, roadShape, strongRoads } from "./layers";
import { emberAt, PALETTES } from "./palette";
import { FIRST_LABEL, mapStyle } from "./style";

const dashes = new PathStyleExtension({ dash: true, highPrecisionDash: true });
/** How much of a lap an ant's tail covers. */
const TAIL = 0.07;
const below = { beforeId: FIRST_LABEL };
/** How far from a road a click may land, in pixels. */
const REACH = 16;
const SLOWDOWNS: Slowdown[] = [1.5, 2, 3, 5];

const ARROWS = "→↗↑↖←↙↓↘";

const HINTS: Record<Exclude<Tool, "pan">, string> = {
  start: "Choose a street for the start.",
  finish: "Choose a street for the finish.",
  stop: "Choose streets to add stops.",
  close: "Choose a road to close. Choose it again to reopen it.",
  slow: "Choose a road to slow.",
};

const ONE_WAY_HINT = "Choose a road. Choose it again to switch direction, then to clear it.";

/** Points the way traffic moves along a road. */
function arrow(shape: Float32Array) {
  const [x, y] = [shape[shape.length - 2] - shape[0], shape[shape.length - 1] - shape[1]];
  const turn = Math.atan2(y, x * Math.cos((shape[1] * Math.PI) / 180));
  return ARROWS[(Math.round(turn / (Math.PI / 4)) + 8) % 8];
}

export function MapView({ app, client }: { app: App; client: EngineClient }) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<Map | null>(null);
  const [failed, setFailed] = useState(false);
  const { tool, points, basemapFailed, city, loading, scenario, slowBy, oneWay } = useApp(app);
  const deliveries = scenario?.mode.type === "deliveries";

  useEffect(() => {
    let view: ReturnType<typeof draw>;
    try {
      view = draw(box.current!, app, client);
    } catch (e) {
      console.error(e);
      setFailed(true);
      return;
    }
    setMap(view.map);
    return () => {
      setMap(null);
      view.remove();
    };
  }, [app, client]);

  useEffect(() => {
    if (!map) return;
    const markers = points.map((point, i) => {
      const element = document.createElement("div");
      const name = i === 0 ? "Start" : deliveries ? `Stop ${i}` : "Finish";
      element.className = `station ${i === 0 ? "start" : deliveries ? "stop" : "finish"}`;
      element.title = `${name}. Drag to move.`;
      if (deliveries && i > 0) element.textContent = String(i);
      const marker = new Marker({ element, draggable: true }).setLngLat(point).addTo(map);
      element.setAttribute("aria-label", name);
      marker.on("dragend", async () => {
        await app.movePoint(i, marker.getLngLat().toArray());
        // A rejected point goes back to where it was.
        if (app.get().points === points) marker.setLngLat(point);
      });
      return marker;
    });
    return () => markers.forEach((m) => m.remove());
  }, [map, points, deliveries, app]);

  return (
    <section className="map" aria-label={`Map of ${cityOf(city).name}`} data-tool={tool} aria-busy={loading !== null}>
      <div ref={box} className="canvas" />
      {map && <Collar map={map} />}
      {failed && (
        <p className="no-map">
          This browser cannot draw the map because WebGL is off. The ants still run, and the results are listed
          beside this message.
        </p>
      )}
      {tool !== "pan" && (
        <div className="hint">
          <p>{oneWay && (tool === "close" || tool === "slow") ? ONE_WAY_HINT : HINTS[tool]}</p>
          {tool === "slow" && (
            <label>
              Times slower
              <select value={slowBy} onChange={(e) => app.setSlowBy(Number(e.target.value) as Slowdown)}>
                {SLOWDOWNS.map((s) => (
                  <option key={s} value={s}>
                    {s}x
                  </option>
                ))}
              </select>
            </label>
          )}
          {(tool === "slow" || tool === "close") && (
            <label>
              <input type="checkbox" checked={oneWay} onChange={(e) => app.setOneWay(e.target.checked)} />
              One direction only
            </label>
          )}
        </div>
      )}
      <p className="credit">
        {basemapFailed && "Water and street names are unavailable. "}
        <a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://openmaptiles.org">© OpenMapTiles</a>{" "}
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
      </p>
    </section>
  );
}

function middleOf(shape: Float32Array): [number, number] {
  const p = Math.floor((shape.length / 2 - 1) / 2) * 2;
  return [(shape[p] + shape[p + 2]) / 2, (shape[p + 1] + shape[p + 3]) / 2];
}

/** The trip, with room for ants to wander. */
function around(points: LonLat[]): [number, number, number, number] {
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  const [west, south, east, north] = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  const room = Math.max(east - west, north - south, 0.004) * 0.3;
  return [west - room, south - room, east + room, north + room];
}

/** Draws outside React, so animation never causes a render. */
function draw(container: HTMLDivElement, app: App, client: EngineClient) {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) throw new Error("WebGL is unavailable");
  // Without a graphics card, every moving ant costs seconds. Trails and routes still update each lap.
  const software = /swiftshader|llvmpipe|basic render/i.test(
    String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)),
  );
  const still = app.options.reducedMotion || software;
  const first = app.get();
  let shown: Partial<State> = {};
  let heat: ReturnType<typeof strongRoads> = [];
  let trips: Trip[] = [];
  let lapStarted = 0;
  let next = 0;
  let hovered: number | null = null;
  let ready = 1;

  const bounds = cityOf(first.city).bbox;
  // A short map, such as a phone with its details open, needs every pixel.
  const padding = () => {
    const room = Math.min(40, container.clientHeight * 0.08);
    // On a phone the instructions span the map, so keep the trip below them.
    const hint = container.parentElement?.querySelector<HTMLElement>(".hint");
    const covered = hint && hint.offsetWidth > container.clientWidth * 0.6 ? hint.offsetTop + hint.offsetHeight : 0;
    return { top: room + Math.min(covered, container.clientHeight * 0.4), bottom: room, left: room, right: room };
  };
  /** The visitor chose their own view, so leave it alone. */
  let moved = false;
  const map = new Map({
    container,
    style: mapStyle(first.theme, first.info?.roads.drawn ?? null),
    bounds,
    fitBoundsOptions: { padding: padding() },
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxZoom: 18,
    minZoom: 9,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  const overlay = new MapboxOverlay({ interleaved: true, layers: [] });
  map.addControl(overlay);

  function layers(lap: number) {
    const { info, theme, ants, exact, scenario, history, tool } = app.get();
    if (!info || scenario?.city !== info.id) return [];
    const { roads } = info;
    const p = PALETTES[theme];
    const line = { capRounded: true, jointRounded: true, positionFormat: "XY", _pathType: "open" } as const;
    const bestRoute = ants?.edges.length ? [joinRoads(ants.edges, roads)] : [];
    const best = exact && bestResult(exact);
    const exactRoute = best?.edges.length ? [joinRoads(best.edges, roads)] : [];
    const changed = [...roadStates(scenario.changes, history.length)];
    const hover = hovered !== null && (tool === "close" || tool === "slow") ? [hovered] : [];
    return [
      new PathLayer<{ road: number; heat: number }>({
        ...line,
        ...below,
        id: "pheromone",
        data: heat,
        getPath: (d) => roadShape(roads, d.road),
        getColor: (d) => [...emberAt(d.heat, p.ember), 90 + 165 * d.heat],
        getWidth: (d) => 1.5 + 4.5 * d.heat,
        widthUnits: "pixels",
        updateTriggers: { getColor: theme },
      }),
      new TripsLayer<Trip>({
        ...line,
        ...below,
        id: "ants",
        data: still ? [] : trips,
        getPath: (d) => d.path as never,
        getTimestamps: (d) => d.times,
        getColor: p.ant,
        getWidth: 2.4,
        widthUnits: "pixels",
        currentTime: lap * (1 + TAIL),
        trailLength: TAIL,
        fadeTrail: true,
        visible: lap < 1,
        updateTriggers: { getColor: theme },
      }),
      new PathLayer<Float32Array>({
        ...line,
        ...below,
        id: "best",
        data: bestRoute,
        getPath: (d) => d,
        getColor: p.route,
        getWidth: 7,
        widthUnits: "pixels",
        updateTriggers: { getColor: theme },
      }),
      new PathLayer<Float32Array, PathStyleExtensionProps<Float32Array>>({
        ...line,
        ...below,
        id: "exact",
        data: exactRoute,
        getPath: (d) => d,
        getColor: p.exact,
        getWidth: 3.5,
        widthUnits: "pixels",
        getDashArray: [3, 2.5],
        dashJustified: false,
        extensions: [dashes],
        capRounded: false,
        updateTriggers: { getColor: theme },
      }),
      new PathLayer<[number, Effect], PathStyleExtensionProps<[number, Effect]>>({
        ...line,
        ...below,
        id: "changed",
        data: changed,
        getPath: ([road]) => roadShape(roads, road),
        getColor: p.mark,
        getWidth: 5,
        widthUnits: "pixels",
        capRounded: false,
        // Closed roads are solid and slowed roads are dotted.
        getDashArray: ([, effect]) => (effect === "blocked" ? [1, 0] : [1, 1]),
        extensions: [dashes],
        updateTriggers: { getColor: theme },
      }),
      new PathLayer<number>({
        ...line,
        ...below,
        id: "hover",
        data: hover,
        getPath: (road: number) => roadShape(roads, road),
        getColor: [...p.mark, 150],
        getWidth: 9,
        widthUnits: "pixels",
        updateTriggers: { getColor: theme },
      }),
      new TextLayer<[number, Effect]>({
        id: "change-labels",
        // Two directions of one road share a label.
        data: changed.filter(([road]) => !changed.some(([r]) => r === roads.reverse[road] && r < road)).slice(0, 60),
        getPosition: ([road]) => middleOf(roadShape(roads, road)),
        getText: ([road, effect]) => {
          const text = typeof effect === "object" ? `${effect.slowed}x` : "Closed";
          const back = roads.reverse[road];
          const oneSided = back >= 0 && !changed.some(([r]) => r === back);
          return oneSided ? `${text} ${arrow(roadShape(roads, road))}` : text;
        },
        getSize: 12,
        getColor: PALETTES[theme].casing,
        background: true,
        getBackgroundColor: p.mark,
        backgroundPadding: [5, 2, 5, 2],
        characterSet: `Closed.x1235 ${ARROWS}`,
        fontFamily: "IBM Plex Sans",
        fontWeight: 600,
        updateTriggers: { getColor: theme, getBackgroundColor: theme },
      }),
    ];
  }

  function paint() {
    next = 0;
    const lap = Math.min(1, ((performance.now() - lapStarted) * app.get().speed) / LAP_MS);
    // Starting every layer in one frame would freeze a phone, so each frame adds one.
    const all = layers(lap).filter((l) => l && (l.props.data as ArrayLike<unknown>).length > 0);
    overlay.setProps({ layers: all.slice(0, ready) });
    if (all.length > ready) {
      ready += 1;
      schedule();
    } else if (lap < 1 && trips.length && !still) schedule();
  }
  const schedule = () => {
    next ||= requestAnimationFrame(paint);
  };

  function onFrame(frame: Frame) {
    const { info } = app.get();
    if (!info) return;
    heat = strongRoads(frame.pheromone);
    trips = frame.trips;
    lapStarted = performance.now();
    schedule();
  }

  function fit() {
    const { points } = app.get();
    if (points.length && !moved) map.fitBounds(around(points), { padding: padding(), animate: false });
  }

  function sync() {
    const state = app.get();
    const was = { ...first, ...shown };
    if (state.theme !== was.theme || state.info !== was.info) {
      map.setStyle(mapStyle(state.theme, state.info?.roads.drawn ?? null));
    }
    if (state.run !== shown.run) {
      heat = [];
      trips = [];
    }
    if (state.points.length && state.view !== shown.view) {
      moved = false;
      fit();
      shown = { ...shown, view: state.view };
    }
    // The instructions appear or leave with the tool, once React has drawn them.
    if (state.tool !== (shown.tool ?? "pan")) requestAnimationFrame(fit);
    shown = { ...shown, theme: state.theme, info: state.info, run: state.run, tool: state.tool };
    schedule();
  }

  map.on("load", schedule);
  map.on("resize", fit);
  map.on("movestart", (e) => {
    if (e.originalEvent) moved = true;
  });
  const roadAt = (e: MapMouseEvent) => {
    const { info } = app.get();
    const metersPerPixel = (40_075_017 * Math.cos((e.lngLat.lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
    return info && nearestRoad(info.roads, e.lngLat.toArray(), REACH * metersPerPixel);
  };
  map.on("click", (e) => {
    const { tool, slowBy } = app.get();
    const place = e.lngLat.toArray();
    if (tool === "start") void app.movePoint(0, place);
    if (tool === "finish") void app.movePoint(1, place);
    if (tool === "stop") void app.addStop(place);
    if (tool !== "close" && tool !== "slow") return;
    const road = roadAt(e);
    if (road !== null) app.toggleRoad(road, tool === "close" ? "blocked" : { slowed: slowBy });
  });
  map.on("mousemove", (e) => {
    const { tool } = app.get();
    const road = tool === "close" || tool === "slow" ? roadAt(e) : null;
    if (road === hovered) return;
    hovered = road;
    schedule();
  });
  // One lost tile is not an outage, so only speak up while none has arrived.
  let tiles = false;
  map.on("sourcedata", (e) => {
    if (tiles || e.sourceId !== "base" || !e.tile) return;
    tiles = true;
    app.setBasemapFailed(false);
  });
  map.on("error", (e) => {
    console.warn(e.error.message);
    if (!tiles) app.setBasemapFailed(true);
  });
  const stops = [client.onFrame(onFrame), app.subscribe(sync)];
  sync();
  return {
    map,
    remove() {
      stops.forEach((stop) => stop());
      cancelAnimationFrame(next);
      map.remove();
    },
  };
}
