import { number } from "./data.js";
const scales = {
  uv: {
    label: "UV index",
    max: 12,
    unit: "",
    bands: [
      [3, "var(--s1)"],
      [3, "var(--s2)"],
      [2, "var(--s3)"],
      [3, "var(--s4)"],
      [1, "var(--s5)"],
    ],
    ticks: ["0", "6", "12+"],
  },
  aqi: {
    label: "US AQI",
    max: 500,
    unit: "",
    bands: [
      [50, "var(--s1)"],
      [50, "var(--s2)"],
      [50, "var(--s3)"],
      [50, "var(--s4)"],
      [100, "var(--s5)"],
      [200, "var(--s6)"],
    ],
    ticks: ["0", "150", "500"],
  },
  solar: {
    label: "Irradiance",
    max: 1200,
    unit: "W/m²",
    bands: [
      [400, "var(--ir1)"],
      [400, "var(--ir2)"],
      [400, "var(--ir3)"],
    ],
    ticks: ["0", "600", "1,200 W/m²"],
  },
};
export default function MeasurementScale({ type, value, compact = false }) {
  const scale = scales[type];
  const measured = number(value);
  if (!scale) return null;
  const position =
    measured == null
      ? null
      : Math.max(0, Math.min(100, (measured / scale.max) * 100));
  return (
    <div
      className={`measurement-scale ${compact ? "compact" : ""}`}
      role="img"
      aria-label={`${scale.label} scale${measured == null ? ", reading unavailable" : `, current reading ${measured} ${scale.unit}`}${type === "solar" ? ". Solar intensity; not a safety classification." : ""}`}
    >
      <div className="scale-track">
        {scale.bands.map(([width, color], index) => (
          <span key={index} style={{ flex: width, background: color }} />
        ))}
        {position !== null && (
          <i className="scale-marker" style={{ left: `${position}%` }} />
        )}
      </div>
      {!compact && (
        <div className="scale-ticks">
          {scale.ticks.map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
      )}
    </div>
  );
}
