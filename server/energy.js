import { ENERGY_ENTITIES } from "../shared/catalog.js";
import { isInverterGlitch } from "../shared/energy.js";
import { normalizeHistory } from "./data.js";
import { bucketed, heldSegments, outdoorSilences } from "./water.js";

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const DUBAI_OFFSET = 4 * HOUR;
// The inverter reports every five minutes. Thirty minutes with no row from any
// inverter sensor means the link was down, even when HA shows no gap.
const SILENCE_LIMIT = 30 * MINUTE;
const DAYS = 14;
// A daily counter that falls by more than this has been reset at midnight.
const RESET_DROP = 0.05;

// Chart ranges: how far back the power and battery charts reach, and the
// averaging step that keeps each one at a readable number of points.
export const ENERGY_RANGES = {
  "24h": { span: DAY, bucket: 10 * MINUTE },
  "7d": { span: 7 * DAY, bucket: HOUR },
  "30d": { span: 30 * DAY, bucket: 4 * HOUR },
};

export const POWER_KEYS = ["solar", "load", "battery", "soc"];
export const COUNTER_KEYS = [
  "solarToday",
  "usedToday",
  "chargedToday",
  "dischargedToday",
];
const dubaiMidnight = (time) =>
  Math.floor((time + DUBAI_OFFSET) / DAY) * DAY - DUBAI_OFFSET;
const dubaiDate = (time) =>
  new Date(time + DUBAI_OFFSET).toISOString().slice(0, 10);

export function energyWindows(now = Date.now(), range = "24h") {
  const { span } = ENERGY_RANGES[range] || ENERGY_RANGES["24h"];
  const today = dubaiMidnight(now);
  let night = today + 2 * HOUR;
  if (night > now) night -= DAY;
  return {
    day: { start: now - span, end: now },
    days: { start: today - (DAYS - 1) * DAY, end: now },
    night,
  };
}

// Rows written while the cloud link was down: a 0 % battery, and the zero
// power rows recorded with it. They become missing values.
export function dropGlitches(points) {
  const close = (a, b) => Math.abs(a - b) <= 2 * MINUTE;
  const glitches = (points.soc || [])
    .filter((point) => point.value === 0)
    .map((point) => point.time)
    .filter((time) =>
      (points.load || []).some(
        (point) => isInverterGlitch(point.value, 0) && close(point.time, time),
      ),
    );
  if (!glitches.length) return points;
  return Object.fromEntries(
    Object.entries(points).map(([key, series]) => [
      key,
      series.map((point) =>
        point.value === 0 && glitches.some((time) => close(time, point.time))
          ? { ...point, value: null }
          : point,
      ),
    ]),
  );
}

// The held value at one moment, or null when nothing was known then.
export function valueAt(segments, time) {
  const segment = segments.find((part) => part.from <= time && time < part.to);
  return segment ? segment.value : null;
}

// One total per Dubai day from a counter that resets at midnight. Each run
// between resets belongs to the day around its middle, and its largest value
// is that day's total. Seeing only the end of a day still gives its total.
export function dailyTotals(points) {
  const totals = new Map();
  const known = points.filter((point) => point.value != null);
  let run = [];
  const close = () => {
    if (!run.length) return;
    const middle = (run[0].time + run.at(-1).time) / 2;
    const date = dubaiDate(middle);
    const peak = Math.max(...run.map((point) => point.value));
    totals.set(date, Math.max(totals.get(date) ?? -Infinity, peak));
    run = [];
  };
  for (const point of known) {
    if (run.length && point.value < run.at(-1).value - RESET_DROP) close();
    run.push(point);
  }
  close();
  return totals;
}

const round = (number, digits = 1) =>
  number == null ? null : Number(number.toFixed(digits));

// rows holds raw HA recorder rows for each key of ENERGY_ENTITIES.
export function summariseEnergy(rows, now = Date.now(), range = "24h") {
  const windows = energyWindows(now, range);
  const BUCKET = (ENERGY_RANGES[range] || ENERGY_RANGES["24h"]).bucket;
  const { start, end } = windows.day;
  const points = dropGlitches(
    Object.fromEntries(
      POWER_KEYS.map((key) => [key, normalizeHistory(rows[key] || [])]),
    ),
  );
  const silences = outdoorSilences(
    POWER_KEYS.map((key) => points[key]),
    start,
    end,
    SILENCE_LIMIT,
  );
  const segments = Object.fromEntries(
    POWER_KEYS.map((key) => [
      key,
      heldSegments(points[key], start, end, { silences }),
    ]),
  );
  const series = (key, sign = 1) =>
    bucketed(segments[key], start, end, BUCKET).map((point) => ({
      time: point.time,
      value: point.value == null ? null : round(sign * point.value, 1),
    }));
  const at = (key) => valueAt(segments[key], windows.night);
  const battery = at("battery");
  const counters = Object.fromEntries(
    COUNTER_KEYS.map((key) => [
      key,
      dailyTotals(normalizeHistory(rows[key] || [])),
    ]),
  );
  const firstRow = Math.min(
    ...COUNTER_KEYS.flatMap((key) => {
      const first = normalizeHistory(rows[key] || []).find(
        (point) => point.value != null,
      );
      return first ? [first.time] : [];
    }),
  );
  const today = dubaiDate(now);
  const days = [];
  for (let day = windows.days.start; day < end; day += DAY) {
    const date = dubaiDate(day);
    const total = (key) => round(counters[key].get(date) ?? null);
    days.push({
      date,
      time: day + DAY / 2,
      partial: date === today,
      solar: total("solarToday"),
      used: total("usedToday"),
      charged: total("chargedToday"),
      discharged: total("dischargedToday"),
    });
  }
  return {
    source: "Home Assistant",
    day: {
      range: ENERGY_RANGES[range] ? range : "24h",
      start,
      end,
      step: BUCKET,
      // Watts. charge is positive while the battery charges.
      solar: series("solar"),
      load: series("load"),
      charge: series("battery", -1),
      soc: series("soc"),
    },
    night: {
      time: windows.night,
      solar: at("solar"),
      load: at("load"),
      charge: battery == null ? null : -battery,
      soc: at("soc"),
    },
    days: {
      start: windows.days.start,
      end,
      recordedFrom: Number.isFinite(firstRow) ? firstRow : null,
      list: days,
    },
  };
}

async function recorded(ha, keys, start, end) {
  const query = new URLSearchParams({
    filter_entity_id: keys.map((key) => ENERGY_ENTITIES[key]).join(","),
    end_time: new Date(end).toISOString(),
    no_attributes: "1",
    minimal_response: "1",
    significant_changes_only: "0",
  });
  const payload = await ha.get(
    `/api/history/period/${new Date(start).toISOString()}?${query}`,
  );
  return Object.fromEntries(
    keys.map((key) => [
      key,
      payload.find((series) => series[0]?.entity_id === ENERGY_ENTITIES[key]) ||
        [],
    ]),
  );
}

export async function energyInsights(ha, now = Date.now(), range = "24h") {
  const windows = energyWindows(now, range);
  const [power, counters] = await Promise.all([
    recorded(ha, POWER_KEYS, windows.day.start, windows.day.end),
    recorded(ha, COUNTER_KEYS, windows.days.start, windows.days.end),
  ]);
  return summariseEnergy({ ...power, ...counters }, now, range);
}
