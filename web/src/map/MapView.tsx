import { PathStyleExtension, type PathStyleExtensionProps } from "@deck.gl/extensions";
import { TripsLayer } from "@deck.gl/geo-layers";
import { PathLayer } from "@deck.gl/layers";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { Map, Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { EngineClient } from "../engine/client";
import { LAP_MS, useApp, type App, type State } from "../state/store";
import { cityOf, type Frame, type LonLat } from "../types";
import { Collar } from "./Collar";
import { antTrips, joinRoads, roadShape, strongRoads, type Trip } from "./layers";
import { emberAt, PALETTES } from "./palette";
import { FIRST_LABEL, mapStyle } from "./style";

const dashes = new PathStyleExtension({ dash: true });
/** How much of a lap an ant's tail covers. */
const TAIL = 0.07;
const below = { beforeId: FIRST_LABEL };

export function MapView({ app, client }: { app: App; client: EngineClient }) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<Map | null>(null);
  const [failed, setFailed] = useState(false);
  const { tool, points, basemapFailed, city, loading } = useApp(app);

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
    if (!map || points.length !== 2) return;
    const ends = ["from", "to"] as const;
    const markers = points.map((point, i) => {
      const element = document.createElement("div");
      element.className = `station ${ends[i]}`;
      element.title = i === 0 ? "Start. Drag to move." : "Finish. Drag to move.";
      const marker = new Marker({ element, draggable: true }).setLngLat(point).addTo(map);
      element.setAttribute("aria-label", i === 0 ? "Start" : "Finish");
      marker.on("dragend", async () => {
        await app.movePoint(ends[i], marker.getLngLat().toArray());
        // A rejected point goes back to where it was.
        if (app.get().points === points) marker.setLngLat(point);
      });
      return marker;
    });
    return () => markers.forEach((m) => m.remove());
  }, [map, points, app]);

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
      {tool !== "pan" && <p className="hint">Choose a street for the {tool === "from" ? "start" : "finish"}.</p>}
      <p className="credit">
        {basemapFailed && "Water and street names are unavailable. "}
        <a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://openmaptiles.org">© OpenMapTiles</a>{" "}
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
      </p>
    </section>
  );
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
  if (!document.createElement("canvas").getContext("webgl2")) throw new Error("WebGL is unavailable");
  const first = app.get();
  let shown: Partial<State> = {};
  let heat: ReturnType<typeof strongRoads> = [];
  let trips: Trip[] = [];
  let lapStarted = 0;
  let next = 0;

  const bounds = cityOf(first.city).bbox;
  const padding = { top: 40, bottom: 40, left: 40, right: 40 };
  const map = new Map({
    container,
    style: mapStyle(first.theme),
    bounds,
    fitBoundsOptions: { padding },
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
    const { info, theme, ants, exact, scenario, options } = { ...app.get(), options: app.options };
    if (!info || scenario?.city !== info.id) return [];
    const { roads } = info;
    const p = PALETTES[theme];
    const line = { capRounded: true, jointRounded: true, positionFormat: "XY", _pathType: "open" } as const;
    const bestRoute = ants?.edges.length ? [joinRoads(ants.edges, roads)] : [];
    const exactRoute = exact?.results[0].edges.length ? [joinRoads(exact.results[0].edges, roads)] : [];
    return [
      new PathLayer<number>({
        ...line,
        ...below,
        id: `streets-${info.id}`,
        data: roads.streets,
        getPath: (e: number) => roadShape(roads, e),
        getColor: p.street,
        getWidth: 7,
        widthMinPixels: 0.7,
        widthMaxPixels: 6,
        updateTriggers: { getColor: theme },
      }),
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
      new TripsLayer<Trip>({
        ...line,
        ...below,
        id: "ants",
        data: options.reducedMotion ? [] : trips,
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
    ];
  }

  function paint() {
    next = 0;
    const lap = Math.min(1, ((performance.now() - lapStarted) * app.get().speed) / LAP_MS);
    overlay.setProps({ layers: layers(lap) });
    if (lap < 1 && trips.length && !app.options.reducedMotion) schedule();
  }
  const schedule = () => {
    next ||= requestAnimationFrame(paint);
  };

  function onFrame(frame: Frame) {
    const { info } = app.get();
    if (!info) return;
    heat = strongRoads(frame.pheromone);
    trips = antTrips(frame.antPaths, info.roads);
    lapStarted = performance.now();
    schedule();
  }

  function sync() {
    const state = app.get();
    if (state.theme !== (shown.theme ?? first.theme)) map.setStyle(mapStyle(state.theme));
    if (state.scenario !== shown.scenario) {
      heat = [];
      trips = [];
    }
    if (state.info && state.points.length && state.info !== shown.info) {
      map.fitBounds(around(state.points), { padding, animate: false });
      shown = { ...shown, info: state.info };
    }
    shown = { ...shown, theme: state.theme, scenario: state.scenario };
    schedule();
  }

  map.on("load", schedule);
  map.on("click", (e) => {
    const { tool } = app.get();
    if (tool !== "pan") void app.movePoint(tool, e.lngLat.toArray());
  });
  map.on("error", (e) => {
    console.warn(e.error.message);
    app.basemapFailed();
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
