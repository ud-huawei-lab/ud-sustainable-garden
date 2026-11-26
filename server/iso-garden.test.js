import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  buildIsoScene,
  isoLabels,
  isoTankLevel,
  isoViewBox,
  spreadLabels,
} from "../src/isoGarden.js";
import { sampleGarden } from "../src/gardenSample.js";

const at = Date.UTC(2026, 10, 19, 6);
const live = {
  "sensor.ambient_weather_temperature": { state: "27.14" },
  "sensor.ambient_weather_humidity": { state: "61.6" },
};
const sampleNumbers = ["4.1", "3.7", "72", "64", "128", "200", "2.36"];
const ids = [
  "weather",
  "extractors",
  "tank",
  "camera1",
  "camera2",
  "solar",
  "battery",
  "mango",
  "lemon",
  "ghaf",
  "sidr",
];

test("garden sample data is absent while the switch is off", () => {
  for (const value of [false, undefined, null, 0, ""]) {
    assert.equal(sampleGarden(value), null);
    assert.equal(isoTankLevel(value), null);
  }
});

test("labels show no numbers without sample data or readings", () => {
  for (const [key, label] of Object.entries(isoLabels({}, false, at))) {
    assert.ok(!/\d/.test(label.value), `${key}: ${label.value}`);
    assert.equal(label.dry, false, key);
  }
  const labels = isoLabels({}, false, at);
  assert.equal(labels.weather.value, "No reading");
  assert.equal(labels.tank.value, "No sensor yet");
  assert.equal(labels.mango.value, "No soil sensor yet");
});

test("with sample off only real readings appear in the labels", () => {
  const labels = isoLabels(live, false, at);
  assert.equal(labels.weather.value, "27.1 °C, 62 %");
  const others = Object.entries(labels)
    .filter(([key]) => key !== "weather")
    .map(([, label]) => `${label.value} ${label.aria}`)
    .join(" ");
  assert.ok(!/\d/.test(others.replace(/Camera [12]/g, "")), others);
  for (const number of sampleNumbers)
    assert.ok(!others.includes(number), number);
});

test("a missing humidity reading stays missing", () => {
  const labels = isoLabels(
    { "sensor.ambient_weather_temperature": { state: "30" } },
    false,
    at,
  );
  assert.equal(labels.weather.value, "30.0 °C");
});

test("sample switch fills device labels and keeps weather real", () => {
  const labels = isoLabels(live, true, at);
  assert.equal(labels.extractorA.value, "4.1 L today");
  assert.equal(labels.extractorB.value, "3.7 L today");
  assert.equal(labels.tank.value, "64 %, 128 of 200 L");
  assert.equal(labels.battery.value, "72 %, charging");
  assert.equal(labels.solar.value, "2.36 kW now");
  assert.equal(labels.weather.value, "27.1 °C, 62 %");
  assert.equal(labels.camera1.value, "Pots");
  assert.equal(labels.camera2.value, "Slope");
  for (const tree of ["mango", "lemon", "ghaf", "sidr"]) {
    assert.match(labels[tree].value, /^Soil \d+ %(, dry)?$/);
    assert.equal(labels[tree].dry, labels[tree].value.endsWith(", dry"));
  }
  assert.equal(isoTankLevel(true), 0.64);
});

test("labels use the app's tree names", () => {
  const labels = isoLabels({}, true, at);
  assert.deepEqual(
    ["mango", "lemon", "ghaf", "sidr"].map((key) => labels[key].name),
    ["Mango", "Lemon", "Ghaf", "Sidr"],
  );
  assert.ok(!JSON.stringify(labels).includes("Lime"));
});

test("every labelled item has a label and a selectable id", () => {
  const { layers, bounds } = buildIsoScene();
  const items = layers.filter((layer) => layer.key);
  const labels = isoLabels({}, false, at);
  assert.deepEqual(
    items.map((item) => item.key).sort(),
    Object.keys(labels).sort(),
  );
  assert.deepEqual(
    [...new Set(items.map((item) => item.id))].sort(),
    [...ids].sort(),
  );
  for (const item of items) {
    assert.ok(item.shapes.length > 0, item.key);
    assert.ok(Number.isFinite(item.ax) && Number.isFinite(item.ay), item.key);
    assert.ok(labels[item.key].aria.startsWith(labels[item.key].name));
  }
  for (const value of Object.values(bounds)) assert.ok(Number.isFinite(value));
  assert.ok(bounds.width > 500 && bounds.height > 200);
});

test("the tank shows water only when a level is given", () => {
  const water = (scene) =>
    scene.layers
      .find((layer) => layer.key === "tank")
      .shapes.filter((shape) => shape.className === "water");
  assert.equal(water(buildIsoScene()).length, 0);
  assert.equal(water(buildIsoScene({ tankLevel: null })).length, 0);
  assert.equal(water(buildIsoScene({ tankLevel: 0.64 })).length, 1);
});

test("the view box pads less on narrow screens", () => {
  const { bounds } = buildIsoScene();
  const wide = isoViewBox(bounds, false).split(" ").map(Number);
  const narrow = isoViewBox(bounds, true).split(" ").map(Number);
  assert.ok(wide[2] > narrow[2] && wide[3] > narrow[3]);
  assert.ok(narrow[2] >= bounds.width);
});

test("overlapping labels are pushed apart", () => {
  const placed = spreadLabels(
    [
      { key: "a", x: 0, y: 0, w: 100, h: 40 },
      { key: "b", x: 20, y: 10, w: 100, h: 40 },
    ],
    6,
  );
  const [a, b] = placed;
  assert.ok(b.y >= a.y + a.h + 6 - 1e-9 || a.y >= b.y + b.h + 6 - 1e-9);
});

test("garden sample data stays out of real data and the assistant", async () => {
  for (const file of [
    "src/Assistant.jsx",
    "src/data.js",
    "server/app.js",
    "server/vision.js",
    "shared/catalog.js",
  ]) {
    const source = await readFile(file, "utf8");
    assert.ok(!source.includes("gardenSample"), file);
    assert.ok(!source.includes("sampleGarden"), file);
  }
});
