export type Rgb = [number, number, number];

interface Palette {
  land: string;
  water: string;
  park: string;
  label: string;
  halo: string;
  street: Rgb;
  /** Weak to strong pheromone. */
  ember: [Rgb, Rgb, Rgb];
  route: Rgb;
  casing: Rgb;
  exact: Rgb;
  /** Closed and slowed roads. */
  mark: Rgb;
  ant: Rgb;
}

export const PALETTES: Record<"light" | "dark", Palette> = {
  light: {
    land: "#f3efe4",
    water: "#c3d6da",
    park: "#dfe3cd",
    label: "#4b5357",
    halo: "#f3efe4",
    street: [172, 166, 150],
    ember: [[238, 178, 128], [224, 98, 32], [158, 40, 10]],
    route: [158, 40, 10],
    casing: [250, 247, 239],
    exact: [0, 103, 155],
    mark: [28, 36, 39],
    ant: [74, 18, 4],
  },
  dark: {
    land: "#14191b",
    water: "#0b2229",
    park: "#182320",
    label: "#a7b0b1",
    halo: "#14191b",
    street: [72, 82, 85],
    ember: [[104, 44, 22], [226, 92, 32], [255, 190, 102]],
    route: [255, 190, 102],
    casing: [16, 20, 22],
    exact: [104, 212, 236],
    mark: [236, 232, 220],
    ant: [255, 244, 220],
  },
};

export function emberAt(heat: number, [low, mid, high]: Palette["ember"]): Rgb {
  const [a, b, t] = heat < 0.5 ? [low, mid, heat * 2] : [mid, high, heat * 2 - 1];
  return a.map((v, i) => Math.round(v + (b[i] - v) * t)) as Rgb;
}
