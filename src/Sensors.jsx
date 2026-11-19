import {
  ChartLine,
  Thermometer,
  Droplets,
  Wind,
  Gauge,
  Sun,
  CloudRain,
  Factory,
} from "lucide-react";
import { sensorReadings } from "../shared/catalog.js";
import { format } from "./data.js";
import { Head } from "./ui.jsx";

// Every station and air sensor, grouped by measurement type. Each row keeps
// its label, current value and history action.
const groups = [
  {
    key: "temperature",
    label: "Temperature",
    types: ["temperature"],
    Icon: Thermometer,
  },
  { key: "solar", label: "Solar and UV", types: ["solar", "uv"], Icon: Sun },
  { key: "wind", label: "Wind", types: ["wind", "direction"], Icon: Wind },
  { key: "humidity", label: "Humidity", types: ["humidity"], Icon: Droplets },
  { key: "pressure", label: "Pressure", types: ["pressure"], Icon: Gauge },
  { key: "air", label: "Air quality", types: ["aqi"], Icon: Factory },
  { key: "rain", label: "Rainfall", types: ["rain"], Icon: CloudRain },
];
const columns = [
  ["temperature", "solar"],
  ["wind", "humidity", "pressure"],
  ["air", "rain"],
];
const pollutantLabels = {
  p2: "PM2.5",
  p1: "PM10",
  o3: "O₃",
  n2: "NO₂",
  s2: "SO₂",
  co: "CO",
};

function value(sensor, entities) {
  const raw = entities[sensor.entity]?.state;
  if (sensor.categorical) {
    if (!raw || ["unknown", "unavailable"].includes(raw)) return "—";
    return sensor.key === "u_s_main_pollutant"
      ? pollutantLabels[raw] || raw
      : raw.charAt(0).toUpperCase() + raw.slice(1);
  }
  return format(raw, ["lx", "US AQI", "°"].includes(sensor.unit) ? 0 : 1);
}

export default function AllReadings({ entities, onSelect }) {
  return (
    <section
      id="all-readings"
      className="g-panel wx-all"
      aria-labelledby="all-readings-title"
    >
      <Head
        title="All readings"
        id="all-readings-title"
        info="Every sensor at the weather station and the air monitor. Choose a reading to open its history, with a custom range and CSV export."
      />
      <div className="wx-all-cols">
        {columns.map((keys, index) => (
          <div className="wx-all-col" key={index}>
            {keys.map((key) => {
              const group = groups.find((g) => g.key === key);
              const sensors = sensorReadings.filter((sensor) =>
                group.types.includes(sensor.group),
              );
              return (
                <section
                  key={key}
                  className="wx-group"
                  aria-labelledby={`reading-${key}`}
                >
                  <h3 id={`reading-${key}`}>
                    <group.Icon
                      size={15}
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />
                    {group.label}
                  </h3>
                  <ul>
                    {sensors.map((sensor) => (
                      <li key={sensor.key}>
                        <button
                          type="button"
                          className="wx-reading"
                          onClick={() => onSelect(sensor.key)}
                        >
                          <span className="wx-reading-label">
                            {sensor.label}
                          </span>
                          <span className="wx-reading-value">
                            {value(sensor, entities)}
                            {sensor.unit && (
                              <span className="g-u">{sensor.unit}</span>
                            )}
                          </span>
                          <span className="sr-only">, open history</span>
                          <ChartLine
                            size={14}
                            strokeWidth={1.6}
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
