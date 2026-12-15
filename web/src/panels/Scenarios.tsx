import type { DemoId } from "../state/store";

const DEMOS: [DemoId, string][] = [
  ["route", "One route"],
  ["roadblock", "Road closure"],
  ["deliveries", "10 deliveries"],
];

interface Props {
  demo: DemoId | null;
  disabled: boolean;
  onSelect: (demo: DemoId) => void;
}

export function Scenarios({ demo, disabled, onSelect }: Props) {
  return (
    <div className="picker">
      <label htmlFor="trip">Trip</label>
      <select
        id="trip"
        value={demo ?? ""}
        disabled={disabled}
        onChange={(e) => onSelect(e.target.value as DemoId)}
      >
        {demo === null && (
          <option value="" disabled>
            Your own
          </option>
        )}
        {DEMOS.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
