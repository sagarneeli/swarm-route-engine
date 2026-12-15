import { CITIES, cityOf, type CityId } from "../types";

interface Props {
  city: CityId;
  loading: CityId | null;
  onSelect: (city: CityId) => void;
}

/** A native menu: typing a name jumps to it, and phones show their own picker. */
export function CityPicker({ city, loading, onSelect }: Props) {
  return (
    <div className="city-picker">
      <label htmlFor="city">City</label>
      <select
        id="city"
        value={loading ?? city}
        aria-busy={loading !== null}
        onChange={(e) => onSelect(e.target.value as CityId)}
      >
        {CITIES.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <span role="status" className="visually-hidden">
        {loading && `Loading ${cityOf(loading).name}`}
      </span>
    </div>
  );
}
