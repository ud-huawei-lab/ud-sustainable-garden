import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ChartLine,
  CloudRain,
  Droplet,
  Droplets,
  Factory,
  Gauge,
  Sun,
  SunMedium,
  Thermometer,
  ThermometerSun,
  Wind,
} from "lucide-react";
import { metrics } from "../shared/catalog.js";
import { absoluteHumidity } from "../shared/water.js";
import { read, getNumber, format, bearing, time } from "./data.js";
import { Chart } from "./History.jsx";
import MeasurementScale from "./MeasurementScale.jsx";
import AllReadings from "./Sensors.jsx";
import Skeleton from "./Skeleton.jsx";
import { Head, RangeSelect } from "./ui.jsx";

export function Panel({ title, children, className = "", ...props }) {
  return (
    <section className={`panel ${className}`} {...props}>
      {title && <h2 className="panel-title">{title}</h2>}
      {children}
    </section>
  );
}
export function Stat({ label, children, onClick }) {
  return (
    <div className="stat">
      <dt>
        {onClick ? (
          <button onClick={onClick}>
            {label}
            <ArrowUpRight size={11} />
          </button>
        ) : (
          label
        )}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

const ranges = [
  ["24h", "24 hours"],
  ["7d", "7 days"],
  ["30d", "30 days"],
];
const conditions = {
  sunny: "Sunny",
  "clear-night": "Clear night",
  partlycloudy: "Partly cloudy",
  cloudy: "Cloudy",
  rainy: "Rain",
};
const pollutants = {
  p2: "PM2.5",
  p1: "PM10",
  o3: "O₃",
  n2: "NO₂",
  s2: "SO₂",
  co: "CO",
};
const known = (value) =>
  value != null && !["unknown", "unavailable", ""].includes(value);

export const uvLabel = (uv) =>
  uv == null
    ? ""
    : uv < 3
      ? "Low"
      : uv < 6
        ? "Moderate"
        : uv < 8
          ? "High"
          : uv < 11
            ? "Very high"
            : "Extreme";

function aqiText(entities) {
  const aqi = getNumber(entities, "sensor.u_s_air_quality_index");
  const category = entities["sensor.u_s_air_pollution_level"]?.state;
  if (known(category))
    return category.charAt(0).toUpperCase() + category.slice(1);
  if (aqi == null) return "";
  return aqi <= 50
    ? "Good"
    : aqi <= 100
      ? "Moderate"
      : aqi <= 150
        ? "Unhealthy for sensitive groups"
        : aqi <= 200
          ? "Unhealthy"
          : "Very unhealthy";
}

// The eleven current-condition cells. Each one picks the metric for the chart below.
function conditionCells(entities) {
  const n = (id) => getNumber(entities, id);
  const direction =
    n("sensor.ambient_weather_wind_direction_average_10_minutes") ??
    n("sensor.ambient_weather_wind_direction");
  const temperature = n("sensor.ambient_weather_temperature");
  const humidity = n("sensor.ambient_weather_humidity");
  const water = absoluteHumidity(temperature, humidity);
  const maxGust = n("sensor.ambient_weather_max_gust");
  const daily = n("sensor.ambient_weather_daily_rain");
  const uv = n("sensor.ambient_weather_uv_index");
  const rawPollutant = entities["sensor.u_s_main_pollutant"]?.state;
  const pollutant = known(rawPollutant)
    ? pollutants[rawPollutant] || rawPollutant.toUpperCase()
    : "";
  const aqiUpdated = entities["sensor.u_s_air_quality_index"]?.updated;
  const air = [
    aqiText(entities),
    pollutant && `mainly ${pollutant}`,
    aqiUpdated && `updated ${time(aqiUpdated)}`,
  ].filter(Boolean);
  const condition = entities["weather.forecast_home"]?.state;
  return [
    {
      key: "temperature",
      label: "Temperature",
      Icon: Thermometer,
      id: "sensor.ambient_weather_temperature",
      unit: "°C",
      sub: conditions[condition] || "Outdoor",
    },
    {
      key: "ambient_weather_feels_like",
      label: "Feels like",
      Icon: ThermometerSun,
      id: "sensor.ambient_weather_feels_like",
      unit: "°C",
      sub: "Heat and humidity together",
    },
    {
      key: "humidity",
      label: "Humidity",
      Icon: Droplets,
      id: "sensor.ambient_weather_humidity",
      unit: "%",
      decimals: 0,
      sub: "Relative humidity",
    },
    {
      key: "ambient_weather_dew_point",
      label: "Dew point",
      Icon: Droplet,
      id: "sensor.ambient_weather_dew_point",
      unit: "°C",
      sub:
        water == null
          ? "Absolute humidity unavailable"
          : `Absolute humidity ${format(water)} g/m³, calculated`,
    },
    {
      key: "wind",
      label: "Wind",
      Icon: Wind,
      id: "sensor.ambient_weather_wind_speed",
      unit: "km/h",
      sub:
        direction == null
          ? "Direction unavailable"
          : `From ${bearing(direction)}, ${format(direction, 0)}°`,
      direction,
    },
    {
      key: "ambient_weather_wind_gust",
      label: "Gusts",
      Icon: Wind,
      id: "sensor.ambient_weather_wind_gust",
      unit: "km/h",
      sub:
        maxGust == null
          ? "Highest today unavailable"
          : `Highest today ${format(maxGust)} km/h`,
    },
    {
      key: "pressure",
      label: "Pressure",
      Icon: Gauge,
      id: "sensor.ambient_weather_relative_pressure",
      unit: "hPa",
      sub: "Relative pressure",
    },
    {
      key: "rain",
      label: "Rain",
      Icon: CloudRain,
      id: "sensor.ambient_weather_precipitation_intensity",
      unit: "mm/h",
      sub:
        daily == null
          ? "Today's total unavailable"
          : `Today ${format(daily)} mm`,
    },
    {
      key: "uv",
      label: "UV index",
      Icon: Sun,
      id: "sensor.ambient_weather_uv_index",
      unit: "",
      sub: uvLabel(uv) || "No reading",
      scale: "uv",
    },
    {
      key: "solar",
      label: "Sunlight",
      Icon: SunMedium,
      id: "sensor.ambient_weather_irradiance",
      unit: "W/m²",
      decimals: 0,
      sub: "Irradiance",
      scale: "solar",
    },
    {
      key: "aqi",
      label: "US AQI",
      Icon: Factory,
      id: "sensor.u_s_air_quality_index",
      unit: "",
      decimals: 0,
      sub: air.length ? air.join(", ") : "No reading",
      scale: "aqi",
      wide: true,
    },
  ];
}

function Compass({ direction }) {
  return (
    <svg
      className="wx-compass"
      width="46"
      height="46"
      viewBox="-23 -23 46 46"
      aria-hidden="true"
    >
      <circle r="17" />
      <text x="0" y="-19" textAnchor="middle">
        N
      </text>
      {direction != null && (
        <g transform={`rotate(${direction})`}>
          <line className="tail" x1="0" y1="4" x2="0" y2="15" />
          <path className="needle" d="M0 -15 L4 -3 L0 -6 L-4 -3 Z" />
        </g>
      )}
    </svg>
  );
}

function useHistory(metricKey, range) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    setState({ data: null, error: "", loading: true });
    fetch(`/api/history?${new URLSearchParams({ metric: metricKey, range })}`, {
      signal: ctrl.signal,
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        return result;
      })
      .then((data) => setState({ data, error: "", loading: false }))
      .catch((e) => {
        if (!ctrl.signal.aborted)
          setState({
            data: null,
            error: e.message || "History could not be loaded.",
            loading: false,
          });
      });
    return () => ctrl.abort();
  }, [metricKey, range, attempt]);
  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

function ConditionChart({ cell, entities, onHistory, range, setRange }) {
  const { data, error, loading, retry } = useHistory(cell.key, range);
  const metric = metrics[cell.key];
  const single = metric.series.length === 1;
  const lead = data?.series[0];
  const decimals = cell.decimals ?? 1;
  const unit = cell.unit;
  const rangeName = ranges.find(([key]) => key === range)[1];
  return (
    <section
      className="g-panel wx-chart"
      aria-labelledby="wx-chart-title"
      aria-busy={loading}
    >
      <Head title={`${cell.label}, ${rangeName}`} id="wx-chart-title">
        {!single && (
          <span className="g-legend">
            {metric.series.map(([name], i) => (
              <span key={name}>
                <i className={`g-sw line s${i}`} />
                {name}
              </span>
            ))}
          </span>
        )}
        <RangeSelect
          label="Chart range"
          options={ranges}
          value={range}
          onChange={setRange}
        />
        <button
          type="button"
          className="g-link"
          onClick={() => onHistory(cell.key)}
        >
          Full history
          <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </Head>
      <dl className="g-stats">
        {[
          ["Now", getNumber(entities, cell.id)],
          ["Lowest", lead?.stats?.min],
          ["Highest", lead?.stats?.max],
          ["Average", lead?.stats?.average],
        ].map(([label, value]) => (
          <div className="g-stat" key={label}>
            <dt>
              {label}
              {!single && label !== "Now" ? `, ${lead?.name ?? ""}` : ""}
            </dt>
            <dd>
              {format(value, decimals)}
              {unit && <span className="g-u">{unit}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {loading ? (
        <Skeleton kind="chart" label="Loading recorded readings" />
      ) : error ? (
        <div className="chart-empty">
          <p>{error}</p>
          <button className="quiet-button" onClick={retry}>
            Try again
          </button>
        </div>
      ) : (
        data && (
          <Chart
            data={data}
            metric={{
              ...metric,
              quiet: true,
              area: single && !metric.bars && !metric.scatter,
            }}
          />
        )
      )}
    </section>
  );
}

function SunPanel({ entities, onHistory }) {
  const nextRise = Date.parse(
    entities["sensor.sun_next_rising"]?.state ||
      entities["sun.sun"]?.attributes?.next_rising,
  );
  const nextSet = Date.parse(
    entities["sensor.sun_next_setting"]?.state ||
      entities["sun.sun"]?.attributes?.next_setting,
  );
  const up = entities["sun.sun"]?.state === "above_horizon";
  const rise = nextRise > nextSet && up ? nextRise - 86400000 : nextRise;
  const set = nextSet < rise ? nextSet + 86400000 : nextSet;
  const valid = Number.isFinite(rise) && Number.isFinite(set) && set > rise;
  const progress = valid
    ? Math.max(0, Math.min(1, (Date.now() - rise) / (set - rise)))
    : null;
  const length = valid
    ? `${Math.floor((set - rise) / 3600000)} h ${Math.floor((set - rise) / 60000) % 60} min`
    : "—";
  return (
    <section className="g-panel wx-sun" aria-labelledby="wx-sun-title">
      <Head title="Sun" id="wx-sun-title" />
      <svg
        className="wx-sun-path"
        viewBox="0 0 720 150"
        role="img"
        aria-label={
          valid
            ? `Sunrise ${time(rise)}, sunset ${time(set)}`
            : "Sun times unavailable"
        }
      >
        <path d="M 30 122 Q 360 -15 690 122" className="sun-guide" />
        <line x1="24" y1="122" x2="696" y2="122" className="sun-base" />
        {progress != null && (
          <>
            <path
              d="M 30 122 Q 360 -15 690 122"
              className="sun-arc"
              pathLength="100"
              strokeDasharray={`${progress * 100} 100`}
            />
            <circle
              cx={30 + 660 * progress}
              cy={122 - 274 * progress * (1 - progress)}
              r="7"
              className="sun-now"
            />
          </>
        )}
      </svg>
      <dl className="g-rows">
        <div className="g-row">
          <dt>Sunrise</dt>
          <dd>{valid ? time(rise) : "—"}</dd>
        </div>
        <div className="g-row">
          <dt>Sunset</dt>
          <dd>{valid ? time(set) : "—"}</dd>
        </div>
        <div className="g-row">
          <dt>Daylight</dt>
          <dd>{length}</dd>
        </div>
        <div className="g-row">
          <dt>Next sunrise</dt>
          <dd>{Number.isFinite(nextRise) ? time(nextRise) : "—"}</dd>
        </div>
        <div className="g-row">
          <dt>
            <button
              type="button"
              className="g-row-link"
              onClick={() => onHistory("ambient_weather_illuminance")}
              aria-label="Open Illuminance history"
            >
              Illuminance
              <ChartLine size={13} aria-hidden="true" />
            </button>
          </dt>
          <dd>
            {read(entities, "sensor.ambient_weather_illuminance", 0)}
            <span className="g-u">lx</span>
          </dd>
        </div>
      </dl>
    </section>
  );
}

export default function WeatherPage({ entities, onHistory, loading }) {
  const [selected, setSelected] = useState("temperature");
  const [range, setRange] = useState("24h");
  if (loading) return <Skeleton kind="overview" />;
  const cells = conditionCells(entities);
  const cell = cells.find(({ key }) => key === selected);
  return (
    <section className="g-page weather-page" aria-label="Weather">
      <h2 className="sr-only">Current conditions</h2>
      <div
        className="wx"
        role="group"
        aria-label="Current conditions. Choose one to chart it below."
      >
        {cells.map(
          ({
            key,
            label,
            Icon,
            id,
            unit,
            decimals,
            sub,
            scale,
            wide,
            ...c
          }) => (
            <button
              key={key}
              type="button"
              className={`wx-cell${wide ? " wide" : ""}`}
              aria-pressed={selected === key}
              onClick={() => setSelected(key)}
            >
              <span className="g-lab">
                <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
                {label}
              </span>
              <ChartLine
                className="wx-corner"
                size={15}
                strokeWidth={1.6}
                aria-hidden="true"
              />
              <span className="g-val">
                {read(entities, id, decimals ?? 1)}
                {unit && <span className="g-u">{unit}</span>}
              </span>
              <span className="g-sub">{sub}</span>
              {scale && (
                <MeasurementScale
                  type={scale}
                  value={getNumber(entities, id)}
                  compact
                />
              )}
              {"direction" in c && <Compass direction={c.direction} />}
            </button>
          ),
        )}
      </div>
      <div className="wx-lower">
        <ConditionChart
          cell={cell}
          range={range}
          setRange={setRange}
          entities={entities}
          onHistory={onHistory}
        />
        <SunPanel entities={entities} onHistory={onHistory} />
      </div>
      <AllReadings entities={entities} onSelect={onHistory} />
    </section>
  );
}
