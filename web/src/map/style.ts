import type { StyleSpecification } from "maplibre-gl";
import { PALETTES } from "./palette";

/** Deck layers sit below this one, so names stay readable. */
export const FIRST_LABEL = "street-names";

/** Streets come from the city graph. Tiles only add water, parks and names. */
export function mapStyle(theme: "light" | "dark", streets: string | null): StyleSpecification {
  const p = PALETTES[theme];
  const text = { "text-color": p.label, "text-halo-color": p.halo, "text-halo-width": 1.5 };
  const base = { source: "base" } as const;
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      base: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      // Points closer than half a pixel do not need drawing.
      streets: { type: "geojson", data: streets ?? { type: "FeatureCollection", features: [] }, tolerance: 0.5, maxzoom: 16 },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": p.land } },
      {
        ...base,
        id: "parks",
        type: "fill",
        "source-layer": "park",
        paint: { "fill-color": p.park },
      },
      {
        ...base,
        id: "green",
        type: "fill",
        "source-layer": "landcover",
        filter: ["in", ["get", "class"], ["literal", ["grass", "wood"]]],
        paint: { "fill-color": p.park },
      },
      {
        ...base,
        id: "water",
        type: "fill",
        "source-layer": "water",
        paint: { "fill-color": p.water },
      },
      {
        id: "streets",
        source: "streets",
        type: "line",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": `rgb(${p.street.join()})`,
          // About 7 m wide on the ground, but never too thin to see.
          "line-width": ["interpolate", ["exponential", 2], ["zoom"], 12.5, 0.7, 15.6, 6],
        },
      },
      {
        ...base,
        id: FIRST_LABEL,
        type: "symbol",
        "source-layer": "transportation_name",
        minzoom: 13,
        layout: {
          "symbol-placement": "line",
          "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
        },
        paint: text,
      },
      {
        ...base,
        id: "places",
        type: "symbol",
        "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["suburb", "neighbourhood", "quarter"]]],
        layout: {
          "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
          "text-font": ["Noto Sans Bold"],
          "text-size": 12,
          "text-max-width": 7,
        },
        paint: text,
      },
    ],
  };
}
