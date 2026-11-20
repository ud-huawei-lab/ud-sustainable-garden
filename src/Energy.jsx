import "./energy.css";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BatteryCharging,
  BatteryMedium,
  PlugZap,
  Sun,
  SunMedium,
} from "lucide-react";
import { ENERGY_ENTITIES } from "../shared/catalog.js";
import {
  BATTERY_NOMINAL_VOLTS,
  flowLinks,
  inverterNow,
} from "../shared/energy.js";
import { format, getNumber, time } from "./data.js";
import { sampleBreakdown, sampleDevices } from "./energySample.js";
import InfoTip from "./InfoTip.jsx";
import Skeleton from "./Skeleton.jsx";

const MISSING = format(null);
const HOUR = 3600000;
const DUBAI_OFFSET = 4 * HOUR;
const REFRESH = 5 * 60000;
const STALE = 30 * 60000;
const dayMonth = {
  day: "numeric",
  month: "short",
  hour: undefined,
  minute: undefined,
};
const dubaiHour = (t) => new Date(t + DUBAI_OFFSET).getUTCHours();
const dubaiMinute = (t) => new Date(t + DUBAI_OFFSET).getUTCMinutes();

// [number, unit] for a power reading in watts.
const power = (watts, kwFrom = 1000) =>
  watts == null
    ? [MISSING, "W"]
    : Math.abs(watts) >= kwFrom
      ? [format(watts / 1000, 2), "kW"]
      : [format(watts, 0), "W"];
const powerText = (watts) => power(watts).join(" ");
const kw = (watts) => (watts == null ? MISSING : format(watts / 1000, 2));
// + while charging, minus sign while discharging.
const signedKw = (charge) =>
  charge == null
    ? MISSING
    : `${charge > 0 ? "+" : charge < 0 ? "−" : ""}${format(Math.abs(charge) / 1000, 2)}`;

function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * base).find((s) => s >= raw) || 10 * base;
  const top = Math.ceil(max / step - 1e-9) * step;
  const ticks = [];
  for (let v = 0; v <= top + step / 2; v += step)
    ticks.push(Number(v.toFixed(6)));
  return ticks;
}

function useWidth(fallback) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    if (!ref.current) return undefined;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(260, Math.floor(entry.contentRect.width))),
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function useEnergy(range) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let ctrl;
    const load = () => {
      ctrl?.abort();
      ctrl = new AbortController();
      const signal = ctrl.signal;
      fetch(`/api/energy?range=${range}`, { signal })
        .then(async (response) => {
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          return result;
        })
        .then((data) => setState({ data, error: "", loading: false }))
        .catch((e) => {
          if (signal.aborted) return;
          setState((previous) => ({
            data: previous.data,
            error: e.message || "Energy history could not be loaded.",
            loading: false,
          }));
        });
    };
    load();
    const timer = setInterval(load, REFRESH);
    return () => {
      clearInterval(timer);
      ctrl?.abort();
    };
  }, [attempt, range]);
  return {
    ...state,
    retry: () => {
      setState((previous) => ({ ...previous, loading: true, error: "" }));
      setAttempt((n) => n + 1);
    },
  };
}

function Toggle({ label, options, value, onChange }) {
  return (
    <div
      className="range-control energy-toggle"
      role="group"
      aria-label={label}
    >
      {options.map(([key, text]) => (
        <button
          key={key}
          className={value === key ? "selected" : ""}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function PanelHead({ title, info, children }) {
  return (
    <div className="energy-head">
      <h2 className="panel-title">{title}</h2>
      {info && <InfoTip label={`About ${title}`}>{info}</InfoTip>}
      {children && <div className="energy-head-end">{children}</div>}
    </div>
  );
}

function Legend({ items }) {
  return (
    <div className="chart-legend energy-legend">
      {items.map(([name, kind, color]) => (
        <span key={name}>
          <i
            className={`energy-swatch ${kind}`}
            style={{ "--swatch": color }}
          />
          {name}
        </span>
      ))}
    </div>
  );
}

/* ---------- KPI row ---------- */

function Kpi({ label, icon: Icon, value, unit, sub, metric, onHistory, info }) {
  return (
    <div className="energy-kpi">
      <div className="energy-kpi-label">
        {metric && onHistory ? (
          <button
            onClick={() => onHistory(metric)}
            aria-label={`${label} history`}
          >
            {label}
            <ArrowUpRight size={11} />
          </button>
        ) : (
          <span>{label}</span>
        )}
        {info && <InfoTip label={`About ${label}`}>{info}</InfoTip>}
      </div>
      <div className="energy-kpi-top">
        <p className="energy-kpi-value">
          {value}
          <span>{unit}</span>
        </p>
        <Icon
          className="energy-kpi-icon"
          size={40}
          strokeWidth={1.2}
          aria-hidden="true"
        />
      </div>
      <p className="energy-kpi-sub">{sub}</p>
    </div>
  );
}

function batteryLine(charge) {
  const { batteryState } = flowLinks({ solar: null, load: null, charge });
  if (batteryState === "charging") return `Charging at ${kw(charge)} kW`;
  if (batteryState === "discharging") return `Discharging at ${kw(-charge)} kW`;
  if (batteryState === "idle") return "Idle, about 0 kW";
  return "Battery power missing";
}

function Kpis({ live, irradiance, onHistory }) {
  const ampHours = live.capacityAh;
  const [siteValue, siteUnit] = power(live.load, Infinity);
  return (
    <section className="panel energy-kpis" aria-label="Energy now">
      <Kpi
        label="Solar now"
        icon={Sun}
        value={kw(live.solar)}
        unit="kW"
        sub={
          irradiance == null
            ? "Sunlight reading missing"
            : `${format(irradiance, 0)} W/m² sunlight`
        }
        metric="solar_power"
        onHistory={onHistory}
      />
      <Kpi
        label="Battery"
        icon={BatteryMedium}
        value={format(live.soc, 0)}
        unit="%"
        sub={batteryLine(live.charge)}
        metric="battery_level"
        onHistory={onHistory}
        info={
          live.capacityKwh == null
            ? "The inverter does not report the battery capacity right now."
            : `About ${format(live.capacityKwh, 0)} kWh, calculated. The inverter reports ${format(ampHours, 0)} Ah, and this assumes a ${BATTERY_NOMINAL_VOLTS} V pack.`
        }
      />
      <Kpi
        label="Site uses"
        icon={PlugZap}
        value={siteValue}
        unit={siteUnit}
        sub={`${format(live.usedToday)} kWh today`}
        metric="site_power"
        onHistory={onHistory}
      />
      <Kpi
        label="Solar generated today"
        icon={SunMedium}
        value={format(live.solarToday)}
        unit="kWh"
        sub={`Used ${format(live.usedToday)} kWh`}
        metric="solar_today"
        onHistory={onHistory}
      />
      <Kpi
        label="Battery in today"
        icon={BatteryCharging}
        value={format(live.chargedToday)}
        unit="kWh"
        sub={`Out ${format(live.dischargedToday)} kWh`}
        metric="battery_in_today"
        onHistory={onHistory}
      />
    </section>
  );
}

/* ---------- 24 h charts ---------- */

function linePath(points, x, y) {
  let move = true;
  return points
    .map((p, i) => {
      if (p.value == null) {
        move = true;
        return "";
      }
      const part = `${move ? "M" : "L"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`;
      move = false;
      return part;
    })
    .join("");
}

// Closed shapes between solar (above) and load (below) where solar is higher.
function extraAreas(solar, load, x, y) {
  const shapes = [];
  let run = [];
  const flush = () => {
    if (run.length > 1) {
      const top = run.map(
        (i) => `${x(i).toFixed(1)} ${y(solar[i].value).toFixed(1)}`,
      );
      const bottom = run
        .slice()
        .reverse()
        .map((i) => `${x(i).toFixed(1)} ${y(load[i].value).toFixed(1)}`);
      shapes.push(`M${top.join("L")}L${bottom.join("L")}Z`);
    }
    run = [];
  };
  solar.forEach((p, i) => {
    const l = load[i]?.value;
    if (p.value != null && l != null && p.value > l) run.push(i);
    else flush();
  });
  flush();
  return shapes;
}

function timeLabels(points, narrow, step) {
  if (!step || step < HOUR) return hourLabels(points, narrow);
  // Days: label each Dubai midnight, thinned on long ranges and narrow charts.
  const days = points.length * step > 10 * 24 * HOUR;
  const every = days ? (narrow ? 10 : 5) : narrow ? 2 : 1;
  const dayOf = (t) => Math.floor((t + 4 * HOUR) / (24 * HOUR));
  const out = [];
  points.forEach((p, i) => {
    if (i === 0 || i > points.length - 3) return;
    const d = dayOf(p.time);
    if (d !== dayOf(points[i - 1].time) && d % every === 0)
      out.push({ i, text: time(p.time, dayMonth) });
  });
  return out;
}

function hourLabels(points, narrow) {
  const every = narrow ? 6 : 3;
  return points
    .map((p, i) => ({ i, t: p.time - 5 * 60000 }))
    .filter(
      ({ i, t }, index) =>
        index > 2 &&
        index < points.length - 8 &&
        dubaiMinute(t) < 10 &&
        dubaiHour(t) % every === 0 &&
        dubaiMinute(points[i - 1]?.time - 5 * 60000) >= 50,
    )
    .map(({ i, t }) => ({
      i,
      text:
        dubaiHour(t) === 0
          ? time(t, { weekday: "short", hour: undefined, minute: undefined }) +
            " 00:00"
          : `${String(dubaiHour(t)).padStart(2, "0")}:00`,
    }));
}

function LineChart({
  label,
  height,
  points,
  series,
  ticks,
  unit,
  hover,
  setHover,
  active,
  setActive,
  id,
  extra,
  endLabels,
  tooltip,
  lowLabel,
  step,
}) {
  const [ref, width] = useWidth(640);
  const narrow = width < 560;
  const m = { l: 40, r: narrow ? 46 : 56, t: 24, b: 26 };
  const n = points.length;
  const plot = width - m.l - m.r;
  const x = (i) => m.l + (plot * i) / Math.max(1, n - 1);
  const top = ticks.at(-1);
  const y = (v) => m.t + (height - m.t - m.b) * (1 - Math.min(v, top) / top);
  const index = (clientX, box) =>
    Math.max(
      0,
      Math.min(
        n - 1,
        Math.round(((clientX - box.left - m.l) / plot) * (n - 1)),
      ),
    );
  const shown = hover != null;
  const tipLeft = shown ? x(hover) + 14 : 0;
  const ends = endLabels
    .map((e) => ({ ...e, y: y(e.value), ly: y(e.value) }))
    .sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k += 1)
    if (ends[k].ly < ends[k - 1].ly + 15) ends[k].ly = ends[k - 1].ly + 15;
  // Stretches with no reading from any series, inside the range. They are drawn
  // as a hatched band with a label, and each line is bridged with a faint dash,
  // so the break reads as missing data rather than an empty chart.
  const gaps = [];
  {
    const empty = (i) => series.every((s) => s.points[i]?.value == null);
    let a = null;
    for (let i = 0; i < n; i += 1) {
      if (empty(i)) a ??= i;
      else if (a != null) {
        if (a > 0) gaps.push([a, i - 1]);
        a = null;
      }
    }
  }
  const bridge = (pts, a, b) => {
    const before = pts[a - 1]?.value;
    const after = pts[b + 1]?.value;
    return before == null || after == null
      ? null
      : `M${x(a - 1)} ${y(before)}L${x(b + 1)} ${y(after)}`;
  };
  return (
    <div ref={ref} className="chart-wrap energy-chart">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        tabIndex={0}
        aria-label={label}
        onPointerMove={(event) => {
          setActive(id);
          setHover(
            index(event.clientX, event.currentTarget.getBoundingClientRect()),
          );
        }}
        onPointerDown={(event) => {
          setActive(id);
          setHover(
            index(event.clientX, event.currentTarget.getBoundingClientRect()),
          );
        }}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(event) => {
          const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
          if (!step && event.key !== "Home" && event.key !== "End") return;
          event.preventDefault();
          setActive(id);
          setHover((value) =>
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? n - 1
                : Math.max(0, Math.min(n - 1, (value ?? n - 1) + step)),
          );
        }}
      >
        <text className="energy-axis" x={m.l - 7} y={9} textAnchor="end">
          {unit}
        </text>
        {ticks.map((v) => (
          <g key={v}>
            <line
              className="chart-grid"
              x1={m.l}
              x2={width - m.r}
              y1={y(v)}
              y2={y(v)}
            />
            <text
              className="energy-axis"
              x={m.l - 7}
              y={y(v) + 3.5}
              textAnchor="end"
            >
              {format(v, Number.isInteger(v) ? 0 : 1)}
            </text>
          </g>
        ))}
        {timeLabels(points, narrow, step)
          .filter(({ i }) => x(n - 1) - x(i) > 40)
          .map(({ i, text }) => (
            <text
              key={i}
              className="energy-axis"
              x={x(i)}
              y={height - 6}
              textAnchor="middle"
            >
              {text}
            </text>
          ))}
        <text
          className="energy-axis"
          x={x(n - 1)}
          y={height - 6}
          textAnchor="middle"
        >
          Now
        </text>
        <defs>
          <pattern
            id={`energy-gap-${id}`}
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line className="energy-gap-hatch" x1="0" y1="0" x2="0" y2="7" />
          </pattern>
        </defs>
        {gaps.map(([a, b]) => {
          const x0 = x(a - 0.5);
          const x1 = x(b + 0.5);
          return (
            <g key={`gap-${a}`}>
              <rect
                className="energy-gap"
                x={x0}
                y={m.t}
                width={Math.max(2, x1 - x0)}
                height={y(0) - m.t}
                fill={`url(#energy-gap-${id})`}
              />
              {x1 - x0 > 14 && (
                <text
                  className="energy-gap-label"
                  x={(x0 + x1) / 2}
                  y={x1 - x0 > 70 ? m.t + 12 : m.t - 8}
                  textAnchor="middle"
                >
                  No reading
                </text>
              )}
              {series.map((s) => {
                const d = bridge(s.points, a, b);
                return d ? (
                  <path
                    key={s.key}
                    className="energy-bridge"
                    style={{ stroke: s.color }}
                    d={d}
                  />
                ) : null;
              })}
            </g>
          );
        })}
        {extra &&
          extraAreas(extra.solar, extra.load, x, y).map((d, i) => (
            <path key={i} className="energy-extra" d={d} />
          ))}
        {series.map((s) =>
          s.area ? (
            <path
              key={`${s.key}-area`}
              className="energy-area"
              style={{ fill: s.color }}
              d={areaPath(s.points, x, y, y(0))}
            />
          ) : null,
        )}
        {series.map((s) => (
          <path
            key={s.key}
            className="energy-line"
            style={{ stroke: s.color }}
            d={linePath(s.points, x, y)}
          />
        ))}
        <line
          className="energy-base"
          x1={m.l}
          x2={width - m.r}
          y1={y(0)}
          y2={y(0)}
        />
        {lowLabel && (
          <text
            className="energy-end"
            x={Math.min(width - m.r - 60, Math.max(m.l + 60, x(lowLabel.i)))}
            y={Math.min(height - m.b - 6, y(lowLabel.value) + 18)}
            textAnchor="middle"
          >
            {lowLabel.text}
          </text>
        )}
        {ends.map((e) => (
          <g key={e.name}>
            <circle
              className="energy-dot"
              cx={x(n - 1)}
              cy={e.y}
              r={4}
              style={{ fill: e.color }}
            />
            <text className="energy-end" x={x(n - 1) + 9} y={e.ly + 4}>
              {e.name}
            </text>
          </g>
        ))}
        {shown && (
          <g>
            <line
              className="energy-guide"
              x1={x(hover)}
              x2={x(hover)}
              y1={m.t}
              y2={height - m.b}
            />
            {series.map((s) =>
              s.points[hover]?.value == null ? null : (
                <circle
                  key={s.key}
                  className="energy-dot"
                  cx={x(hover)}
                  cy={y(s.points[hover].value)}
                  r={4}
                  style={{ fill: s.color }}
                />
              ),
            )}
          </g>
        )}
      </svg>
      {shown && active === id && (
        <div
          className="chart-tooltip energy-tooltip"
          aria-hidden="true"
          style={
            tipLeft + 230 > width
              ? { right: width - x(hover) + 14, top: 4 }
              : { left: tipLeft, top: 4 }
          }
        >
          {tooltip(hover)}
        </div>
      )}
    </div>
  );
}

function areaPath(points, x, y, base) {
  let d = "";
  let run = [];
  const flush = () => {
    if (run.length > 1)
      d += `M${x(run[0]).toFixed(1)} ${base}${run
        .map((i) => `L${x(i).toFixed(1)} ${y(points[i].value).toFixed(1)}`)
        .join("")}L${x(run.at(-1)).toFixed(1)} ${base}Z`;
    run = [];
  };
  points.forEach((p, i) => (p.value == null ? flush() : run.push(i)));
  flush();
  return d;
}

const RANGES = [
  ["24h", "24 hours"],
  ["7d", "7 days"],
  ["30d", "30 days"],
];
const SPAN_TEXT = {
  "24h": "the last 24 hours",
  "7d": "the last 7 days",
  "30d": "the last 30 days",
};

function DayCharts({ day, range, onRange }) {
  const long = (day.step || 0) >= HOUR;
  const tipTime = (t, last) =>
    `${time(t, long ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "short" })}${last ? ", now" : ""}`;
  const span = SPAN_TEXT[day.range] || SPAN_TEXT["24h"];
  const [hover, setHover] = useState(null);
  const [active, setActive] = useState("power");
  const kwPoints = (points) =>
    points.map((p) => ({
      time: p.time,
      value: p.value == null ? null : p.value / 1000,
    }));
  const solar = kwPoints(day.solar);
  const load = kwPoints(day.load);
  const charge = day.charge;
  const soc = day.soc;
  const n = solar.length;
  const known = (points) => points.some((p) => p.value != null);
  const peak = Math.max(0, ...[...solar, ...load].map((p) => p.value ?? 0));
  const ticks = niceTicks(peak * 1.05 || 1, 3);
  const lastSolar = solar.at(-1)?.value;
  const lastLoad = load.at(-1)?.value;
  const lastSoc = soc.at(-1)?.value;
  const low = soc.reduce(
    (best, p, i) =>
      p.value != null && (best == null || p.value < soc[best].value) ? i : best,
    null,
  );
  const colors = {
    solar: "var(--energy-solar)",
    load: "var(--energy-load)",
    battery: "var(--energy-battery)",
  };
  const readout =
    hover == null
      ? ""
      : `${tipTime(solar[hover].time, hover === n - 1)}: solar ${format(solar[hover].value, 2)} kW, used ${format(load[hover].value, 2)} kW, battery ${format(soc[hover]?.value, 0)} %`;
  return (
    <>
      <PanelHead
        title="Solar generated and power used"
        info={`When solar is above power used, the extra charges the battery (shaded). When it is below, the battery covers the gap. Once the battery is full, the inverter holds solar down to what the site uses. ${long ? (day.step >= 4 * HOUR ? "Four-hour" : "One-hour") : "Ten-minute"} averages of inverter readings. Gaps are times with no reading.`}
      >
        <Toggle
          label="Chart range"
          options={RANGES}
          value={range}
          onChange={onRange}
        />
      </PanelHead>
      {known(solar) || known(load) ? (
        <LineChart
          id="power"
          label={`Solar generated and power used over ${span}, in kilowatts`}
          step={day.step}
          height={200}
          points={solar}
          series={[
            { key: "load", points: load, color: colors.load },
            { key: "solar", points: solar, color: colors.solar },
          ]}
          ticks={ticks}
          unit="kW"
          hover={hover}
          setHover={setHover}
          active={active}
          setActive={setActive}
          extra={{ solar, load }}
          endLabels={[
            ...(lastSolar != null
              ? [{ name: "Solar", value: lastSolar, color: colors.solar }]
              : []),
            ...(lastLoad != null
              ? [{ name: "Used", value: lastLoad, color: colors.load }]
              : []),
          ]}
          tooltip={(i) => (
            <>
              <span>{tipTime(solar[i].time, i === n - 1)}</span>
              <div>
                <span>Solar generated</span>
                <strong>{format(solar[i].value, 2)} kW</strong>
              </div>
              <div>
                <span>Power used</span>
                <strong>{format(load[i].value, 2)} kW</strong>
              </div>
              <div>
                <span>Battery</span>
                <strong>{signedKw(charge[i]?.value)} kW</strong>
              </div>
            </>
          )}
        />
      ) : (
        <p className="chart-empty energy-empty">
          No inverter readings were recorded in {span}.
        </p>
      )}
      <div className="energy-legend-row">
        <Legend
          items={[
            ["Solar generated", "line", colors.solar],
            ["Power used", "line", colors.load],
            ["Extra solar", "fill", colors.solar],
          ]}
        />
      </div>
      <div className="energy-divider" />
      <PanelHead
        title="Battery level"
        info="State of charge reported by the inverter. The battery drains at night and solar fills it again in the morning. Gaps are times with no reading."
      />
      {known(soc) ? (
        <LineChart
          id="battery"
          label={`Battery level over ${span}, in percent`}
          step={day.step}
          height={250}
          points={soc}
          series={[
            { key: "soc", points: soc, color: colors.battery, area: true },
          ]}
          ticks={[0, 25, 50, 75, 100]}
          unit="%"
          hover={hover}
          setHover={setHover}
          active={active}
          setActive={setActive}
          endLabels={
            lastSoc != null
              ? [
                  {
                    name: `${format(lastSoc, 0)} %`,
                    value: lastSoc,
                    color: colors.battery,
                  },
                ]
              : []
          }
          lowLabel={
            low != null && low !== n - 1
              ? {
                  i: low,
                  value: soc[low].value,
                  text: `Low ${format(soc[low].value, 0)} % at ${time(soc[low].time, long ? { day: "numeric", month: "short" } : {})}`,
                }
              : null
          }
          tooltip={(i) => (
            <>
              <span>{tipTime(soc[i].time, i === n - 1)}</span>
              <div>
                <span>Battery level</span>
                <strong>{format(soc[i].value, 0)} %</strong>
              </div>
              <div>
                <span>Battery power</span>
                <strong>{signedKw(charge[i]?.value)} kW</strong>
              </div>
            </>
          )}
        />
      ) : (
        <p className="chart-empty energy-empty">
          No battery readings were recorded in {span}.
        </p>
      )}
      <p className="sr-only" aria-live="polite">
        {readout}
      </p>
    </>
  );
}

/* ---------- power flow ---------- */

const FLOW_SCALE = 4000;
const strokeFor = (watts) =>
  1.5 + 7 * Math.min(1, Math.max(0, watts) / FLOW_SCALE);

function Link({ d, watts, color, label, lx, ly, anchor = "middle", end, dir }) {
  const live = watts != null && watts > 0;
  const width = live ? strokeFor(watts) : 1.2;
  const head = Math.max(5, width / 2 + 3.5);
  const [ex, ey] = end;
  const arrow =
    dir === "up"
      ? `M${ex - head} ${ey + head * 1.6}L${ex} ${ey}L${ex + head} ${ey + head * 1.6}Z`
      : dir === "left"
        ? `M${ex + head * 1.6} ${ey - head}L${ex} ${ey}L${ex + head * 1.6} ${ey + head}Z`
        : `M${ex - head * 1.6} ${ey - head}L${ex} ${ey}L${ex - head * 1.6} ${ey + head}Z`;
  return (
    <g>
      <path
        className={live ? "energy-link" : "energy-link idle"}
        d={d}
        style={live ? { stroke: color, strokeWidth: width } : undefined}
      />
      {live && <path d={arrow} style={{ fill: color }} />}
      {label && (
        <text
          className={live ? "energy-link-label" : "energy-link-label idle"}
          x={lx}
          y={ly}
          textAnchor={anchor}
        >
          {label}
        </text>
      )}
    </g>
  );
}

// One small card in the flow: name and a status line on the left, an optional
// value on the right.
function RowCard({ x, y, w, h, name, sub, value }) {
  return (
    <g>
      <rect
        className="energy-card"
        x={x + 0.5}
        y={y + 0.5}
        width={w - 1}
        height={h - 1}
        rx={3}
      />
      <text className="energy-row-name" x={x + 12} y={y + h / 2 - 3}>
        {name}
      </text>
      {sub && (
        <text className="energy-card-sub" x={x + 12} y={y + h / 2 + 13}>
          {sub}
        </text>
      )}
      {value && (
        <text
          className="energy-row-value"
          x={x + w - 12}
          y={y + h / 2 + 7}
          textAnchor="end"
        >
          {value}
        </text>
      )}
    </g>
  );
}

// Bus layout: power in (solar) on the left feeds a vertical line; the battery
// and each device branch off to the right. The battery keeps its place and
// only its arrow turns round when it feeds the site.
function FlowDiagram({ values, devices, night, irradiance }) {
  const [ref, width] = useWidth(480);
  const narrow = width < 420;
  const lw = narrow ? 104 : 140;
  const rw = Math.round(Math.min(narrow ? 160 : 210, width * 0.46));
  const rx = width - rw;
  const busX = Math.round(lw + (rx - lw) * 0.42);
  const head = 22;
  const ch = narrow ? 44 : 48;
  const gap = 10;
  const rows = 1 + devices.length;
  const rowY = (i) => head + i * (ch + gap);
  const top = rowY(0) + ch / 2;
  const bottom = rowY(rows - 1) + ch / 2;
  const mid = Math.round((top + bottom) / 2);
  const height = bottom + ch / 2 + 58;
  const links = flowLinks(values);
  const state = links.batteryState;
  const charge = values.charge;
  const label = (watts) => (watts ? powerText(watts) : null);
  const solarLabel =
    values.solar == null
      ? null
      : values.solar >= 1000
        ? `${kw(values.solar)} kW`
        : powerText(values.solar);
  return (
    <div ref={ref} className="energy-flow">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={
          night
            ? `At 02:00 solar was ${powerText(values.solar)}, the site used ${powerText(values.load)}, and the battery at ${format(values.soc, 0)} % gave ${powerText(links.batteryToSite)}.`
            : `Solar ${powerText(values.solar)}. The site uses ${powerText(values.load)}. The battery is at ${format(values.soc, 0)} % and ${state || "not reporting"}.`
        }
      >
        <text className="energy-flow-head" x={0} y={12}>
          Power in
        </text>
        <text className="energy-flow-head" x={rx} y={12}>
          Power out
        </text>
        <line className="energy-bus" x1={busX} y1={top} x2={busX} y2={bottom} />
        <Link
          d={`M${lw + 2} ${mid}L${busX - 3} ${mid}`}
          watts={values.solar}
          color="var(--energy-solar)"
          label={solarLabel}
          lx={busX - 8}
          ly={mid - 10}
          anchor="end"
          end={[busX - 3, mid]}
        />
        {state === "discharging" ? (
          <Link
            d={`M${rx - 2} ${top}L${busX + 4} ${top}`}
            watts={-charge}
            color="var(--energy-battery)"
            label={label(-charge)}
            lx={busX + 10}
            ly={top - 8}
            anchor="start"
            end={[busX + 4, top]}
            dir="left"
          />
        ) : (
          <Link
            d={`M${busX} ${top}L${rx - 3} ${top}`}
            watts={state === "charging" ? charge : 0}
            color="var(--energy-solar)"
            label={
              label(state === "charging" ? charge : 0) ||
              (charge == null ? null : "0 W")
            }
            lx={busX + 10}
            ly={top - 8}
            anchor="start"
            end={[rx - 3, top]}
          />
        )}
        {devices.map((d, i) => {
          const y = rowY(i + 1) + ch / 2;
          return (
            <Link
              key={d.name}
              d={`M${busX} ${y}L${rx - 3} ${y}`}
              watts={d.watts}
              color="var(--energy-solar)"
              label={d.watts == null ? null : powerText(d.watts)}
              lx={busX + 10}
              ly={y - 8}
              anchor="start"
              end={[rx - 3, y]}
            />
          );
        })}
        <RowCard
          x={0}
          y={mid - ch / 2 - 6}
          w={lw}
          h={ch + 12}
          name="Solar"
          sub={
            night
              ? "Night"
              : irradiance == null
                ? "No sunlight reading"
                : `${format(irradiance, 0)} W/m²`
          }
        />
        <RowCard
          x={rx}
          y={rowY(0)}
          w={rw}
          h={ch}
          name="Battery"
          sub={
            state === "charging"
              ? "Charging"
              : state === "discharging"
                ? "Discharging"
                : state === "idle"
                  ? "Idle"
                  : "Not reporting"
          }
          value={values.soc == null ? MISSING : `${format(values.soc, 0)} %`}
        />
        {devices.map((d, i) => (
          <RowCard
            key={d.name}
            x={rx}
            y={rowY(i + 1)}
            w={rw}
            h={ch}
            name={d.name}
            sub={d.note ?? (d.watts > 0 ? "Running" : "Off")}
          />
        ))}
        <text
          className="energy-card-sub"
          x={busX}
          y={bottom + ch / 2 + 22}
          textAnchor="middle"
        >
          Site uses
        </text>
        <text
          className="energy-site-value"
          x={busX}
          y={bottom + ch / 2 + 48}
          textAnchor="middle"
        >
          {powerText(values.load)}
        </text>
      </svg>
    </div>
  );
}

function PowerFlow({ live, irradiance, history, sample }) {
  const [mode, setMode] = useState("now");
  const night = mode === "night";
  const recorded = history.data?.night;
  const values = night
    ? {
        solar: recorded?.solar ?? null,
        load: recorded?.load ?? null,
        charge: recorded?.charge ?? null,
        soc: recorded?.soc ?? null,
        grid: live.grid,
        time: recorded?.time ?? null,
      }
    : {
        solar: live.solar,
        load: live.load,
        charge: live.charge,
        soc: live.soc,
        grid: live.grid,
        time: live.updatedAt ?? Date.now(),
      };
  // Sample per-device power is computed only while the switch is on. Without
  // it each device is still listed, but with no number: no smart plug yet.
  const devices =
    sampleBreakdown(sample, values.load, values.time) ??
    [...sampleDevices.map((d) => d.name), "Base load"].map((name) => ({
      name,
      watts: null,
      note: "No plug yet",
    }));
  const missingNight =
    night &&
    recorded &&
    [recorded.solar, recorded.load, recorded.charge, recorded.soc].every(
      (v) => v == null,
    );
  let body;
  if (night && history.loading && !history.data)
    body = <Skeleton kind="chart" label="Loading 02:00 readings" />;
  else if (night && !history.data)
    body = (
      <div className="chart-empty energy-empty">
        <p>
          Recorded history could not be loaded, so the 02:00 values are not
          known.
        </p>
        <button className="quiet-button" onClick={history.retry}>
          Try again
        </button>
      </div>
    );
  else
    body = (
      <FlowDiagram
        values={values}
        devices={devices}
        night={night}
        irradiance={irradiance}
      />
    );
  return (
    <section className="panel energy-flow-panel" aria-label="Power flow">
      <PanelHead title="Power flow">
        <Toggle
          label="Power flow time"
          options={[
            ["now", "Now"],
            ["night", "02:00 at night"],
          ]}
          value={mode}
          onChange={setMode}
        />
      </PanelHead>
      {body}
      {missingNight && (
        <p className="energy-message">
          No inverter readings were recorded at 02:00.
        </p>
      )}
      <div className="energy-foot">
        <span />
        <span>
          {night
            ? recorded
              ? `Recorded at 02:00, ${time(recorded.time, dayMonth)}`
              : ""
            : live.updatedAt
              ? `Inverter reading at ${time(live.updatedAt)}`
              : ""}
        </span>
      </div>
    </section>
  );
}

/* ---------- energy per day ---------- */

function DaysChart({ days }) {
  const [ref, width] = useWidth(1100);
  const [hover, setHover] = useState(null);
  const narrow = width < 620;
  const list = days.list;
  const height = 240;
  const m = { l: 40, r: 8, t: 24, b: 24 };
  const series = [
    ["solar", "Solar generated", "fill", "var(--energy-solar)"],
    ["used", "Used", "fill", "var(--energy-load)"],
    ["charged", "Battery in", "outline", "var(--energy-battery)"],
    ["discharged", "Battery out", "outline", "var(--muted)"],
  ];
  const peak = Math.max(
    0,
    ...list.flatMap((day) => series.map(([key]) => day[key] ?? 0)),
  );
  const ticks = niceTicks(peak * 1.05 || 5, 5);
  const top = ticks.at(-1);
  const y = (v) => m.t + (height - m.t - m.b) * (1 - v / top);
  const gw = (width - m.l - m.r) / list.length;
  const bw = Math.min(14, (gw * 0.74) / series.length);
  const known = list.some((day) => series.some(([key]) => day[key] != null));
  const pick = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    setHover(
      Math.max(
        0,
        Math.min(
          list.length - 1,
          Math.floor((event.clientX - box.left - m.l) / gw),
        ),
      ),
    );
  };
  const shown = hover != null ? list[hover] : null;
  const tipX = hover != null ? m.l + gw * (hover + 1) + 6 : 0;
  return (
    <div ref={ref} className="chart-wrap energy-chart">
      {known ? (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          tabIndex={0}
          aria-label="Solar generated, energy used and battery in and out per day, in kilowatt hours"
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(event) => {
            const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
            if (!step) return;
            event.preventDefault();
            setHover((v) =>
              Math.max(
                0,
                Math.min(list.length - 1, (v ?? list.length - 1) + step),
              ),
            );
          }}
        >
          <text className="energy-axis" x={m.l - 7} y={10} textAnchor="end">
            kWh
          </text>
          {ticks.map((v) => (
            <g key={v}>
              <line
                className="chart-grid"
                x1={m.l}
                x2={width - m.r}
                y1={y(v)}
                y2={y(v)}
              />
              <text
                className="energy-axis"
                x={m.l - 7}
                y={y(v) + 3.5}
                textAnchor="end"
              >
                {format(v, 0)}
              </text>
            </g>
          ))}
          {hover != null && (
            <rect
              className="energy-day-hover"
              x={m.l + gw * hover}
              y={m.t}
              width={gw}
              height={height - m.t - m.b}
            />
          )}
          {list.map((day, i) => {
            const cx = m.l + gw * i + gw / 2;
            const total = series.length * bw + (series.length - 1) * 2;
            const left = cx - total / 2;
            const showLabel = !narrow || i === 0 || i % 3 === 0;
            return (
              <g key={day.date}>
                {series.map(([key, , kind, color], j) => {
                  const v = day[key];
                  if (v == null) return null;
                  const inset = kind === "outline" ? 0.6 : 0;
                  return (
                    <rect
                      key={key}
                      className={`energy-bar ${kind}`}
                      x={left + j * (bw + 2) + inset}
                      y={y(v) + inset}
                      width={Math.max(0.5, bw - 2 * inset)}
                      height={Math.max(0, y(0) - y(v) - inset)}
                      rx={1.5}
                      style={
                        kind === "outline" ? { stroke: color } : { fill: color }
                      }
                    />
                  );
                })}
                {showLabel && (
                  <text
                    className="energy-axis"
                    x={cx}
                    y={height - 6}
                    textAnchor="middle"
                  >
                    {i === 0
                      ? time(day.time, dayMonth)
                      : day.partial
                        ? "Today"
                        : time(day.time, {
                            day: "numeric",
                            month: undefined,
                            hour: undefined,
                            minute: undefined,
                          })}
                  </text>
                )}
              </g>
            );
          })}
          <line
            className="energy-base"
            x1={m.l}
            x2={width - m.r}
            y1={y(0)}
            y2={y(0)}
          />
        </svg>
      ) : (
        <p className="chart-empty energy-empty">
          No daily totals were recorded in the last 14 days.
        </p>
      )}
      {shown && (
        <div
          className="chart-tooltip energy-tooltip"
          aria-hidden="true"
          style={
            tipX + 230 > width
              ? { right: width - (m.l + gw * hover) + 6, top: 4 }
              : { left: tipX, top: 4 }
          }
        >
          <span>
            {time(shown.time, {
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: undefined,
              minute: undefined,
            })}
            {shown.partial ? ", so far" : ""}
          </span>
          {series.map(([key, name]) => (
            <div key={key}>
              <span>{name}</span>
              <strong>
                {shown[key] == null ? MISSING : `${format(shown[key])} kWh`}
              </strong>
            </div>
          ))}
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {shown
          ? `${time(shown.time, dayMonth)}: solar ${format(shown.solar)} kWh, used ${format(shown.used)} kWh, battery in ${format(shown.charged)} kWh, battery out ${format(shown.discharged)} kWh`
          : ""}
      </p>
    </div>
  );
}

function EnergyDays({ history }) {
  const days = history.data?.days;
  const limited = days?.recordedFrom != null && days.recordedFrom > days.start;
  return (
    <section className="panel energy-days" aria-label="Energy per day">
      <PanelHead
        title="Energy per day, 14 days"
        info="Daily totals from the inverter's own counters, which reset at midnight Dubai time. Today is so far."
      >
        <Legend
          items={[
            ["Solar generated", "fill", "var(--energy-solar)"],
            ["Used", "fill", "var(--energy-load)"],
            ["Battery in", "outline", "var(--energy-battery)"],
            ["Battery out", "outline", "var(--muted)"],
          ]}
        />
      </PanelHead>
      {history.loading && !days ? (
        <Skeleton kind="chart" shape="bars" label="Loading daily energy" />
      ) : !days ? (
        <HistoryError history={history} />
      ) : (
        <>
          <DaysChart days={days} />
          {limited && (
            <p className="energy-message">
              Home Assistant keeps inverter history from{" "}
              {time(days.recordedFrom, dayMonth)}, so earlier days are empty.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function HistoryError({ history }) {
  return (
    <div className="chart-empty energy-empty">
      <p>{history.error || "Energy history could not be loaded."}</p>
      <button className="quiet-button" onClick={history.retry}>
        Try again
      </button>
    </div>
  );
}

/* ---------- page ---------- */

export default function EnergyPage({ entities, sample, onHistory }) {
  const [range, setRange] = useState("24h");
  const history = useEnergy(range);
  const loaded = entities && Object.keys(entities).length > 0;
  const live = {
    ...inverterNow(entities),
    capacityAh: getNumber(entities, ENERGY_ENTITIES.capacity),
  };
  const irradiance = getNumber(entities, "sensor.ambient_weather_irradiance");
  const silent =
    loaded &&
    !live.glitch &&
    [live.solar, live.load, live.charge, live.soc].every((v) => v == null);
  const stale = live.updatedAt != null && Date.now() - live.updatedAt > STALE;
  return (
    <section className="energy-page" aria-label="Energy">
      {loaded ? (
        <Kpis live={live} irradiance={irradiance} onHistory={onHistory} />
      ) : (
        <Skeleton kind="overview" label="Loading energy readings" />
      )}
      {(live.glitch || silent || (loaded && stale)) && (
        <p className="energy-message energy-status">
          {live.glitch
            ? "The inverter sent zeros, which happens when its cloud link drops. Values return with its next reading."
            : silent
              ? "The inverter is not reporting right now."
              : `The last inverter reading is from ${time(live.updatedAt, { day: "numeric", month: "short" })}.`}
        </p>
      )}
      <div className="energy-main">
        <section
          className="panel energy-charts"
          aria-label="Solar, power used and battery level"
        >
          {history.loading && !history.data ? (
            <>
              <PanelHead title="Solar generated and power used">
                <Toggle
                  label="Chart range"
                  options={RANGES}
                  value={range}
                  onChange={setRange}
                />
              </PanelHead>
              <Skeleton kind="chart" label="Loading the charts" />
              <div className="energy-divider" />
              <PanelHead title="Battery level" />
              <Skeleton kind="chart" label="Loading battery level" />
            </>
          ) : history.data ? (
            <DayCharts
              day={history.data.day}
              range={range}
              onRange={setRange}
            />
          ) : (
            <>
              <PanelHead title="Solar generated and power used">
                <Toggle
                  label="Chart range"
                  options={RANGES}
                  value={range}
                  onChange={setRange}
                />
              </PanelHead>
              <HistoryError history={history} />
            </>
          )}
        </section>
        {loaded ? (
          <PowerFlow
            live={live}
            irradiance={irradiance}
            history={history}
            sample={sample}
          />
        ) : (
          <section className="panel energy-flow-panel" aria-label="Power flow">
            <PanelHead title="Power flow" />
            <Skeleton kind="chart" label="Loading power flow" />
          </section>
        )}
      </div>
      <EnergyDays history={history} />
    </section>
  );
}
