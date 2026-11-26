import test from "node:test";
import assert from "node:assert/strict";
import {
  COUNTER_KEYS,
  POWER_KEYS,
  dailyTotals,
  dropGlitches,
  energyWindows,
  summariseEnergy,
} from "./energy.js";
import {
  ENERGY_ENTITIES,
  allowedEntities,
  metrics,
} from "../shared/catalog.js";
import {
  batteryKwh,
  flowLinks,
  inverterNow,
  inverterTime,
} from "../shared/energy.js";

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// 00:00 Dubai time on 19 Nov 2026 is 20:00 UTC on 18 Nov.
const MIDNIGHT = Date.UTC(2026, 10, 18, 20);
const NOW = MIDNIGHT + 10 * HOUR + 40 * MINUTE;
const iso = (time) => new Date(time).toISOString();
const row = (time, state) => ({
  state: String(state),
  last_changed: iso(time),
});
const point = (time, value) => ({ time, value });

// Five-minute inverter rows, like the recorder returns, from start to end.
function inverterRows(start, end, at) {
  const rows = { solar: [], load: [], battery: [], soc: [] };
  for (let time = start; time <= end; time += 5 * MINUTE) {
    const values = at(time);
    if (!values) continue;
    for (const key of POWER_KEYS) rows[key].push(row(time, values[key]));
  }
  return rows;
}

test("every inverter entity the page reads is allowlisted", () => {
  for (const id of Object.values(ENERGY_ENTITIES))
    assert.ok(allowedEntities.has(id), id);
  for (const key of [
    "solar_power",
    "site_power",
    "battery_level",
    "solar_today",
    "used_today",
    "battery_in_today",
  ])
    for (const [, id] of metrics[key].series)
      assert.ok(Object.values(ENERGY_ENTITIES).includes(id), key);
});

test("the night view is 02:00 today, or 02:00 yesterday before 02:00", () => {
  assert.equal(energyWindows(NOW).night, MIDNIGHT + 2 * HOUR);
  assert.equal(energyWindows(MIDNIGHT + HOUR).night, MIDNIGHT + 2 * HOUR - DAY);
  const { days } = energyWindows(NOW);
  assert.equal(days.start, MIDNIGHT - 13 * DAY);
});

test("a counter's daily total is its peak before the midnight reset", () => {
  const totals = dailyTotals([
    point(MIDNIGHT - 2 * DAY + 14 * HOUR, 11.2),
    point(MIDNIGHT - 2 * DAY + 20 * HOUR, 17.0),
    point(MIDNIGHT - DAY + 2 * MINUTE, 17.5),
    point(MIDNIGHT - DAY + 7 * MINUTE, 0),
    point(MIDNIGHT - DAY + 10 * HOUR, 9.4),
    point(MIDNIGHT - 3 * MINUTE, 15.3),
    point(MIDNIGHT + 2 * MINUTE, null),
    point(MIDNIGHT + 7 * MINUTE, 0.1),
    point(MIDNIGHT + 9 * HOUR, 6.2),
  ]);
  // The first day is seen only from 14:00, but the counter holds the full day.
  assert.equal(totals.get("2026-11-17"), 17.5);
  assert.equal(totals.get("2026-11-18"), 15.3);
  assert.equal(totals.get("2026-11-19"), 6.2);
});

test("daily totals come from the counters and missing days stay missing", () => {
  const rows = {
    solarToday: [
      row(MIDNIGHT - DAY + 12 * HOUR, 12.4),
      row(MIDNIGHT - 2 * MINUTE, 18.2),
      row(MIDNIGHT + 5 * MINUTE, 0),
      row(NOW - HOUR, 13.5),
    ],
    usedToday: [
      row(MIDNIGHT - 2 * MINUTE, 13.8),
      row(MIDNIGHT + 5 * MINUTE, 0.1),
      row(NOW - HOUR, 9),
    ],
    chargedToday: [row(MIDNIGHT - 2 * MINUTE, 11.4), row(NOW - HOUR, 8.6)],
    dischargedToday: [],
  };
  const { days } = summariseEnergy(rows, NOW);
  assert.equal(days.list.length, 14);
  const [yesterday, today] = days.list.slice(-2);
  assert.deepEqual(
    [yesterday.solar, yesterday.used, yesterday.charged, yesterday.discharged],
    [18.2, 13.8, 11.4, null],
  );
  assert.equal(yesterday.partial, false);
  assert.deepEqual([today.solar, today.used, today.partial], [13.5, 9, true]);
  assert.ok(days.list.slice(0, 12).every((day) => day.solar === null));
  assert.equal(days.recordedFrom, MIDNIGHT - DAY + 12 * HOUR);
});

test("battery charge is positive while the inverter reports negative power", () => {
  const rows = inverterRows(NOW - DAY, NOW, (time) => {
    const night = time < MIDNIGHT + 7 * HOUR;
    return night
      ? { solar: 0, load: 700, battery: 800, soc: 60 }
      : { solar: 3400, load: 720, battery: -2400, soc: 80 };
  });
  const { day, night } = summariseEnergy(rows, NOW);
  assert.equal(day.charge.at(-1).value, 2400);
  assert.equal(day.charge[0].value, -800);
  assert.deepEqual(night, {
    time: MIDNIGHT + 2 * HOUR,
    solar: 0,
    load: 700,
    charge: -800,
    soc: 60,
  });
  assert.equal(day.solar.length, 144);
});

test("night-long zero solar is a reading, not a gap", () => {
  const rows = inverterRows(NOW - DAY, NOW, () => ({
    solar: 0,
    load: 330,
    battery: 430,
    soc: 90,
  }));
  // HA writes solar once at dusk and then nothing until sunrise.
  rows.solar = [row(NOW - DAY, 0)];
  const { day } = summariseEnergy(rows, NOW);
  assert.ok(day.solar.every((p) => p.value === 0));
});

test("the zeros written during a cloud dropout become a gap", () => {
  const drop = MIDNIGHT + 8 * HOUR + 30 * MINUTE;
  const rows = inverterRows(NOW - DAY, NOW, (time) =>
    time >= drop && time < drop + 75 * MINUTE
      ? null
      : { solar: 900, load: 690, battery: -200, soc: 45 },
  );
  for (const key of POWER_KEYS) {
    rows[key].push(row(drop, 0));
    rows[key].sort((a, b) => a.last_changed.localeCompare(b.last_changed));
  }
  const { day } = summariseEnergy(rows, NOW);
  const during = day.soc.filter(
    (p) => p.time > drop + 10 * MINUTE && p.time < drop + 65 * MINUTE,
  );
  assert.ok(during.length > 3);
  assert.ok(during.every((p) => p.value === null));
  assert.ok(!day.soc.some((p) => p.value === 0));
  assert.ok(!day.load.some((p) => p.value === 0));
});

test("a zero that is not a dropout is kept", () => {
  const points = {
    soc: [point(1000, 50)],
    load: [point(1000, 0)],
    solar: [point(1000, 0)],
  };
  assert.deepEqual(dropGlitches(points), points);
});

test("no recorder data means no values at all", () => {
  const { day, night, days } = summariseEnergy({}, NOW);
  for (const key of ["solar", "load", "charge", "soc"])
    assert.ok(day[key].every((p) => p.value === null));
  assert.deepEqual(
    [night.solar, night.load, night.charge, night.soc],
    [null, null, null, null],
  );
  assert.equal(days.recordedFrom, null);
  assert.ok(days.list.every((d) => COUNTER_KEYS.length && d.used === null));
});

test("live inverter values: sign, timestamp, capacity and dropouts", () => {
  const entities = {
    [ENERGY_ENTITIES.solar]: { state: "3377" },
    [ENERGY_ENTITIES.load]: { state: "720" },
    [ENERGY_ENTITIES.battery]: { state: "-2423" },
    [ENERGY_ENTITIES.soc]: { state: "77.0" },
    [ENERGY_ENTITIES.capacity]: { state: "314.0" },
    [ENERGY_ENTITIES.updated]: { state: "2026/11/19 13:48:30" },
  };
  const now = inverterNow(entities);
  assert.equal(now.charge, 2423);
  assert.equal(now.grid, null);
  assert.equal(Math.round(now.capacityKwh * 10) / 10, 16.1);
  assert.equal(now.updatedAt, Date.UTC(2026, 10, 19, 9, 48, 30));
  assert.equal(inverterTime("not a time"), null);
  assert.equal(inverterTime("2026-11-19 13:48"), Date.UTC(2026, 10, 19, 9, 48));
  assert.equal(batteryKwh(0), null);
  const dropped = inverterNow({
    ...entities,
    [ENERGY_ENTITIES.load]: { state: "0" },
    [ENERGY_ENTITIES.soc]: { state: "0.0" },
  });
  assert.equal(dropped.glitch, true);
  assert.deepEqual(
    [dropped.solar, dropped.load, dropped.charge, dropped.soc],
    [null, null, null, null],
  );
  assert.equal(inverterNow({}).solar, null);
});

test("each flow link carries one measured number", () => {
  assert.deepEqual(flowLinks({ solar: 3377, load: 720, charge: 2423 }), {
    solarToSite: 720,
    solarToBattery: 2423,
    batteryToSite: 0,
    batteryState: "charging",
  });
  assert.deepEqual(flowLinks({ solar: 0, load: 700, charge: -800 }), {
    solarToSite: 0,
    solarToBattery: 0,
    batteryToSite: 800,
    batteryState: "discharging",
  });
  assert.equal(
    flowLinks({ solar: 400, load: 324, charge: 10 }).batteryState,
    "idle",
  );
  assert.equal(
    flowLinks({ solar: null, load: null, charge: null }).batteryState,
    null,
  );
});

test("longer ranges reach further back with a coarser step", () => {
  const week = summariseEnergy({}, NOW, "7d").day;
  assert.equal(week.range, "7d");
  assert.equal(week.end - week.start, 7 * DAY);
  assert.equal(week.step, HOUR);
  const month = summariseEnergy({}, NOW, "30d").day;
  assert.equal(month.end - month.start, 30 * DAY);
  assert.equal(month.step, 4 * HOUR);
  assert.equal(summariseEnergy({}, NOW, "nope").day.range, "24h");
});
