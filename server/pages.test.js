import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";
import { sensorReadings } from "../shared/catalog.js";

async function load(t, file) {
  const vite = await createServer({
    configFile: false,
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
  t.after(() => vite.close());
  return (await vite.ssrLoadModule(file)).default;
}

const entities = Object.fromEntries(
  sensorReadings.map((sensor) => [
    sensor.entity,
    { state: sensor.categorical ? "moderate" : "12.5" },
  ]),
);

test("the weather page keeps every sensor with its value and history action", async (t) => {
  const WeatherPage = await load(t, "/src/Weather.jsx");
  const html = renderToString(
    createElement(WeatherPage, { entities, onHistory: () => {} }),
  );
  assert.ok(html.includes('id="all-readings"'));
  for (const sensor of sensorReadings) {
    const label = sensor.label.replace("&", "&amp;");
    assert.ok(html.includes(`>${label}<`), sensor.label);
  }
  const actions = html.match(/class="wx-reading"/g) ?? [];
  assert.equal(actions.length, sensorReadings.length);
  assert.equal((html.match(/, open history/g) ?? []).length, actions.length);
  assert.ok(html.includes("Absolute humidity"));
  assert.ok(html.includes("calculated"));
});

test("the plants page shows soil only with the sample switch on", async (t) => {
  const PlantsPage = await load(t, "/src/Plants.jsx");
  const off = renderToString(createElement(PlantsPage, { sample: false }));
  assert.ok(off.includes('id="soil"'));
  assert.ok(off.includes("No soil sensors yet"));
  for (const word of ["WH51 sensor per tree", "Last watered", "soil-cards"])
    assert.ok(!off.includes(word), word);
  const on = renderToString(createElement(PlantsPage, { sample: true }));
  assert.ok(on.includes('id="soil"'));
  assert.ok(!on.includes("No soil sensors yet"));
});
