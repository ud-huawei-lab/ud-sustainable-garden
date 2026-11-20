import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";
import { ENERGY_ENTITIES } from "../shared/catalog.js";
import { sampleBreakdown, sampleDevices } from "../src/energySample.js";

const NIGHT = Date.UTC(2026, 10, 18, 22); // 02:00 in Dubai
const NOON = Date.UTC(2026, 10, 19, 9); // 13:00 in Dubai
const deviceNames = [...sampleDevices.map((d) => d.name), "Base load"];

const entities = {
  [ENERGY_ENTITIES.solar]: { state: "3377" },
  [ENERGY_ENTITIES.load]: { state: "720" },
  [ENERGY_ENTITIES.battery]: { state: "-2423" },
  [ENERGY_ENTITIES.soc]: { state: "77" },
  [ENERGY_ENTITIES.grid]: { state: "0" },
  [ENERGY_ENTITIES.capacity]: { state: "314" },
  [ENERGY_ENTITIES.updated]: { state: "2026/11/19 13:48:30" },
  [ENERGY_ENTITIES.solarToday]: { state: "13.5" },
  [ENERGY_ENTITIES.usedToday]: { state: "9.0" },
  "sensor.ambient_weather_irradiance": { state: "640" },
};

test("no per-device numbers are computed while the switch is off", () => {
  for (const value of [false, undefined, null, 0, "", "true"])
    assert.equal(sampleBreakdown(value, 720, NIGHT), null);
});

test("sample devices add up to the measured site load", () => {
  for (const [load, time] of [
    [700, NIGHT],
    [330, NOON],
    [500, Date.UTC(2026, 10, 19, 2, 5)],
  ]) {
    const parts = sampleBreakdown(true, load, time);
    assert.deepEqual(
      parts.map((d) => d.name),
      deviceNames,
    );
    assert.equal(
      parts.reduce((sum, d) => sum + d.watts, 0),
      load,
    );
    for (const part of parts) {
      assert.equal(part.entity, null);
      assert.ok(part.watts >= 0);
    }
  }
  const night = sampleBreakdown(true, 700, NIGHT);
  assert.equal(night.find((d) => d.id === "extractorA").watts, 185);
  const day = sampleBreakdown(true, 330, NOON);
  assert.equal(day.find((d) => d.id === "extractorA").watts, 0);
  assert.equal(sampleBreakdown(true, null, NIGHT), null);
});

test("the energy page lists devices but shows device power only with sample data on", async (t) => {
  const vite = await createServer({
    configFile: false,
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
  t.after(() => vite.close());
  const { default: EnergyPage } = await vite.ssrLoadModule("/src/Energy.jsx");
  const render = (sample) =>
    renderToString(
      createElement(EnergyPage, { entities, sample, onHistory: () => {} }),
    );
  const off = render(false);
  assert.ok(off.includes("Site uses"));
  assert.match(off, /2\.42 kW|2,420 W/);
  // Devices are listed by name with no number until a smart plug measures them.
  for (const name of deviceNames) assert.ok(off.includes(name), name);
  assert.ok(off.includes("No plug yet"));
  for (const d of sampleDevices)
    assert.ok(!off.includes(`${d.watts} W`), d.name);
  const on = render(true);
  for (const name of deviceNames) assert.ok(on.includes(name), name);
  assert.ok(!on.includes("No plug yet"));
});

test("sample energy data stays out of real data and the assistant", async () => {
  for (const file of [
    "src/Assistant.jsx",
    "src/data.js",
    "server/app.js",
    "server/energy.js",
    "server/vision.js",
    "shared/catalog.js",
    "shared/energy.js",
  ]) {
    const source = await readFile(file, "utf8");
    assert.ok(!source.includes("energySample"), file);
    assert.ok(!source.includes("sampleBreakdown"), file);
  }
});
