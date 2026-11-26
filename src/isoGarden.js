// Isometric site drawing of the garden: pure geometry and label text.
// Ported from the approved Graphite mock (artifacts/ui-options/themes/graphite2.html).
// Positions are illustrative, like the 3D twin, not surveyed dimensions.
import { format, getNumber, read } from "./data.js";
import { gardenTrees } from "../shared/garden-layout.js";
import { sampleSoil } from "./soilSample.js";
import { sampleGarden } from "./gardenSample.js";

const S = 44;
const CX = 0.8660254;
const f = (v) => v.toFixed(1);

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function project(x, y, z) {
  return [(x - y) * CX * S, (x + y) * 0.5 * S - z * S];
}

const LIGHT = (() => {
  const v = [0.35, -0.6, 0.72];
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
})();
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const slopeZ = (y) => (y / 4.5) * 0.7;

// Collects shapes and the drawing's extent, so the viewBox needs no DOM measuring.
function canvas() {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grow = (x, y) => {
    box.x0 = Math.min(box.x0, x);
    box.y0 = Math.min(box.y0, y);
    box.x1 = Math.max(box.x1, x);
    box.y1 = Math.max(box.y1, y);
  };
  const pts = (list) =>
    list
      .map((p) => {
        const [x, y] = project(...p);
        grow(x, y);
        return `${f(x)},${f(y)}`;
      })
      .join(" ");
  const poly = (className, list) => ({
    el: "polygon",
    className,
    points: pts(list),
  });
  const pline = (className, list) => ({
    el: "polyline",
    className,
    points: pts(list),
  });
  const seg = (className, a, b) => {
    const p = project(...a);
    const q = project(...b);
    grow(...p);
    grow(...q);
    return {
      el: "line",
      className,
      x1: f(p[0]),
      y1: f(p[1]),
      x2: f(q[0]),
      y2: f(q[1]),
    };
  };
  const ell = (className, x, y, z, r) => {
    const [cx, cy] = project(x, y, z);
    const rx = r * S * 1.2247;
    const ry = r * S * 0.7071;
    grow(cx - rx, cy - ry);
    grow(cx + rx, cy + ry);
    return {
      el: "ellipse",
      className,
      cx: f(cx),
      cy: f(cy),
      rx: f(rx),
      ry: f(ry),
    };
  };
  const box3 = (x, y, z, dx, dy, dz, k) => {
    const x1 = x + dx;
    const y1 = y + dy;
    const z1 = z + dz;
    return [
      poly(`fc ${k}-l`, [
        [x, y1, z],
        [x1, y1, z],
        [x1, y1, z1],
        [x, y1, z1],
      ]),
      poly(`fc ${k}-r`, [
        [x1, y, z],
        [x1, y1, z],
        [x1, y1, z1],
        [x1, y, z1],
      ]),
      poly(`fc ${k}-t`, [
        [x, y, z1],
        [x1, y, z1],
        [x1, y1, z1],
        [x, y1, z1],
      ]),
    ];
  };
  const cyl = (cx, cy, z, r, h, k, extra) => {
    const b = project(cx, cy, z);
    const t = project(cx, cy, z + h);
    const rx = r * S * 1.2247;
    const ry = r * S * 0.7071;
    grow(b[0] - rx, b[1] + ry);
    grow(b[0] + rx, b[1] + ry);
    grow(t[0] - rx, t[1] - ry);
    grow(t[0] + rx, t[1] - ry);
    const arc = `${f(rx)} ${f(ry)} 0`;
    return [
      {
        el: "path",
        className: `fc ${k}-l`,
        d: `M${f(t[0] - rx)} ${f(t[1])} L${f(b[0] - rx)} ${f(b[1])} A${arc} 0 0 ${f(b[0])} ${f(b[1] + ry)} L${f(t[0])} ${f(t[1] + ry)} A${arc} 0 1 ${f(t[0] - rx)} ${f(t[1])}Z`,
      },
      {
        el: "path",
        className: `fc ${k}-r`,
        d: `M${f(t[0])} ${f(t[1] + ry)} L${f(b[0])} ${f(b[1] + ry)} A${arc} 0 0 ${f(b[0] + rx)} ${f(b[1])} L${f(t[0] + rx)} ${f(t[1])} A${arc} 0 1 ${f(t[0])} ${f(t[1] + ry)}Z`,
      },
      ...(extra ? extra(b, t, rx, ry) : []),
      {
        el: "ellipse",
        className: `fc ${k}-t`,
        cx: f(t[0]),
        cy: f(t[1]),
        rx: f(rx),
        ry: f(ry),
      },
    ];
  };
  const crown = (x, y, z, r, hu, hd, seed, count = 7) => {
    const rr = rng(seed);
    const A = [];
    const C = [];
    const faces = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 2 * Math.PI + 0.3;
      const k1 = 0.9 + rr() * 0.2;
      const k2 = 0.88 + rr() * 0.2;
      A.push([
        x + Math.cos(a) * r * k1,
        y + Math.sin(a) * r * k1,
        z + (rr() - 0.5) * 0.05,
      ]);
      C.push([
        x + Math.cos(a + Math.PI / count) * r * 0.68 * k2,
        y + Math.sin(a + Math.PI / count) * r * 0.68 * k2,
        z + hu * 0.5,
      ]);
    }
    const top = [x, y, z + hu];
    const bottom = [x, y, z - hd];
    const face = (fs) => {
      const n = cross(sub3(fs[1], fs[0]), sub3(fs.at(-1), fs[0]));
      if (n[0] + n[1] + n[2] <= 0) return;
      const d =
        (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) /
        Math.hypot(...n);
      const tone = d > 0.7 ? "r" : d > 0.4 ? "t" : d > 0.05 ? "l" : "d";
      const depth =
        fs.reduce((sum, p) => sum + p[0] + p[1] + p[2], 0) / fs.length;
      faces.push([depth, poly(`fc leaf leaf-${tone}`, fs)]);
    };
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      face([A[j], A[i], bottom]);
      face([A[i], A[j], C[i]]);
      face([A[j], C[j], C[i]]);
      face([C[i], C[j], top]);
    }
    return faces.sort((p, q) => p[0] - q[0]).map((entry) => entry[1]);
  };
  const shrub = (x, y, z, r) =>
    poly("shrub", [
      [x - r, y, z],
      [x, y, z + r * 0.8],
      [x, y - r, z],
      [x + r, y, z],
      [x, y + r, z],
    ]);
  return { box, poly, pline, seg, ell, box3, cyl, crown, shrub };
}

const [mango, lemon] = gardenTrees.filter((tree) => tree.potted);
const [ghaf, sidr] = gardenTrees.filter((tree) => !tree.potted);

// Label anchors are in drawing units; dx and dy are screen pixels, as in the mock.
const anchor = (x, y, z, dx, dy) => {
  const [ax, ay] = project(x, y, z);
  return { ax, ay, dx, dy };
};

// Builds the drawing in paint order. `tankLevel` (0 to 1) draws water in the
// tank and is only passed while sample data is on.
export function buildIsoScene({ tankLevel = null } = {}) {
  const c = canvas();
  const layers = [];
  const add = (...shapes) => layers.push({ shapes: shapes.flat() });
  const item = (key, id, accent, shapes, place) =>
    layers.push({ key, id, accent, shapes: shapes.flat(), ...place });

  // Slope and its trees.
  add(
    c.poly("fc sand-t", [
      [0, 0, 0],
      [8, 0, 0],
      [8, -4.5, -0.7],
      [0, -4.5, -0.7],
    ]),
    c.poly("fc sand-r", [
      [8, 0, 0],
      [8, -4.5, -0.7],
      [8, -4.5, -1.0],
      [8, 0, -1.0],
    ]),
    [-1.1, -2.2, -3.3].map((yy) =>
      c.pline("contour", [
        [0.15, yy, slopeZ(yy)],
        [7.85, yy, slopeZ(yy)],
      ]),
    ),
    [
      [1.3, -0.9, 0.26],
      [2.4, -3.0, 0.32],
      [3.2, -1.9, 0.2],
      [7.3, -1.7, 0.28],
      [3.8, -3.9, 0.28],
      [7.3, -4.0, 0.24],
      [1.0, -3.7, 0.28],
      [5.0, -2.6, 0.18],
    ].map(([x, y, r]) => c.shrub(x, y, slopeZ(y), r)),
  );
  const gz = slopeZ(-1.5);
  const sz = slopeZ(-3.3);
  add(
    c.pline("pipe", [
      [5.5, 0, 0.02],
      [5.5, -1.5, gz + 0.02],
      [4.72, -1.5, gz + 0.02],
    ]),
    c.pline("pipe", [
      [5.5, -1.5, gz + 0.02],
      [5.5, -3.3, sz + 0.02],
      [5.98, -3.3, sz + 0.02],
    ]),
  );
  item(
    "ghaf",
    ghaf.name.toLowerCase(),
    "sage",
    [
      c.ell("soil", 4.4, -1.5, gz, 0.3),
      c.seg("trunk", [4.4, -1.5, gz], [4.4, -1.5, gz + 0.9]),
      c.crown(4.4, -1.5, gz + 0.95, 0.55, 1.05, 0.3, 3, 8),
    ],
    anchor(4.4, -1.5, gz + 2.0, 40, -46),
  );
  item(
    "sidr",
    sidr.name.toLowerCase(),
    "sage",
    [
      c.ell("soil", 6.3, -3.3, sz, 0.32),
      c.seg("trunk", [6.3, -3.3, sz], [6.3, -3.3, sz + 0.6]),
      c.crown(6.3, -3.3, sz + 0.7, 0.6, 0.5, 0.2, 5, 8),
      c.crown(6.68, -3.02, sz + 0.52, 0.3, 0.3, 0.12, 6, 6),
    ],
    anchor(6.3, -3.3, sz + 1.2, 44, -34),
  );

  // Pavement plinth.
  add(
    c.poly("fc pave-r", [
      [8, 0, 0],
      [8, 5.5, 0],
      [8, 5.5, -1.0],
      [8, 0, -1.0],
    ]),
    c.poly("fc pave-l", [
      [0, 5.5, 0],
      [8, 5.5, 0],
      [8, 5.5, -1.0],
      [0, 5.5, -1.0],
    ]),
    c.poly("fc pave-t", [
      [0, 0, 0],
      [8, 0, 0],
      [8, 5.5, 0],
      [0, 5.5, 0],
    ]),
    [1.6, 3.2, 4.8, 6.4].map((jx) =>
      c.pline("joint", [
        [jx, 0.05, 0],
        [jx, 5.45, 0],
      ]),
    ),
  );

  // Ground pipes and cables.
  const flat = (list) => list.map(([x, y]) => [x, y, 0.02]);
  add(
    c.pline(
      "pipe",
      flat([
        [3.55, 2.0],
        [4.3, 2.0],
        [4.3, 1.0],
        [4.95, 1.0],
      ]),
    ),
    c.pline(
      "pipe",
      flat([
        [3.55, 3.05],
        [4.3, 3.05],
        [4.3, 2.0],
      ]),
    ),
    c.pline(
      "pipe",
      flat([
        [5.5, 1.55],
        [5.5, 2.3],
        [4.7, 2.3],
        [4.7, 3.04],
      ]),
    ),
    c.pline(
      "pipe",
      flat([
        [5.5, 2.3],
        [5.9, 2.3],
        [5.9, 2.54],
      ]),
    ),
    c.pline(
      "pipe",
      flat([
        [5.5, 0.45],
        [5.5, 0.0],
      ]),
    ),
    c.pline(
      "cable",
      flat([
        [1.55, 0.58],
        [1.9, 0.58],
      ]),
    ),
    c.pline(
      "cable",
      flat([
        [2.45, 0.58],
        [2.6, 0.58],
        [2.6, 3.05],
        [2.8, 3.05],
      ]),
    ),
    c.pline(
      "cable",
      flat([
        [2.6, 2.0],
        [2.8, 2.0],
      ]),
    ),
  );

  // Solar row.
  const pv = [];
  for (let k = 0; k < 6; k++) {
    const y0 = 0.3 + k * 0.84;
    const y1 = y0 + 0.76;
    pv.push(
      c.seg("leg", [1.4, y0 + 0.1, 0], [1.4, y0 + 0.1, 0.37]),
      c.seg("leg", [0.4, y0 + 0.1, 0], [0.4, y0 + 0.1, 0.87]),
      c.seg("leg", [1.4, y1 - 0.1, 0], [1.4, y1 - 0.1, 0.37]),
      c.seg("leg", [0.4, y1 - 0.1, 0], [0.4, y1 - 0.1, 0.87]),
      c.poly("fc pv", [
        [1.5, y0, 0.32],
        [1.5, y1, 0.32],
        [0.3, y1, 0.92],
        [0.3, y0, 0.92],
      ]),
      c.pline("cell", [
        [1.5, y0 + 0.38, 0.32],
        [0.3, y0 + 0.38, 0.92],
      ]),
    );
    for (let n = 1; n < 4; n++) {
      const xx = 1.5 - n * 0.3;
      const zz = 0.32 + n * 0.15;
      pv.push(
        c.pline("cell", [
          [xx, y0, zz],
          [xx, y1, zz],
        ]),
      );
    }
  }
  item("solar", "solar", "ochre", pv, anchor(0.5, 2.8, 0.95, -160, 44));
  item(
    "battery",
    "battery",
    "ochre",
    [
      c.box3(1.9, 0.3, 0, 0.55, 0.55, 0.95, "grey"),
      c.pline("detail", [
        [2.0, 0.85, 0.8],
        [2.35, 0.85, 0.8],
      ]),
    ],
    anchor(2.15, 0.55, 0.95, -120, -84),
  );
  const extractor = (x, y) => [
    c.box3(x, y, 0, 0.75, 0.6, 2.0, "white"),
    c.poly("vent", [
      [x + 0.12, y + 0.6, 1.45],
      [x + 0.63, y + 0.6, 1.45],
      [x + 0.63, y + 0.6, 1.85],
      [x + 0.12, y + 0.6, 1.85],
    ]),
    c.pline("detail", [
      [x + 0.12, y + 0.6, 0.15],
      [x + 0.12, y + 0.6, 1.3],
      [x + 0.63, y + 0.6, 1.3],
      [x + 0.63, y + 0.6, 0.15],
      [x + 0.12, y + 0.6, 0.15],
    ]),
    c.pline("detail", [
      [x + 0.75, y + 0.1, 0.2],
      [x + 0.75, y + 0.1, 1.8],
    ]),
  ];
  item(
    "extractorA",
    "extractors",
    "sage",
    extractor(2.8, 1.7),
    anchor(3.2, 2.0, 2.0, 36, -76),
  );
  item(
    "extractorB",
    "extractors",
    "sage",
    extractor(2.8, 2.75),
    anchor(3.2, 3.05, 2.0, -170, -96),
  );
  const water = (b, t, rx, ry) => {
    if (!Number.isFinite(tankLevel)) return [];
    const level = Math.max(0, Math.min(1, tankLevel));
    const yl = b[1] - (b[1] - t[1]) * level;
    const arc = `${f(rx)} ${f(ry)} 0`;
    return [
      {
        el: "path",
        className: "water",
        d: `M${f(b[0])} ${f(yl + ry)} L${f(b[0])} ${f(b[1] + ry)} A${arc} 0 0 ${f(b[0] + rx)} ${f(b[1])} L${f(b[0] + rx)} ${f(yl)} A${arc} 0 1 ${f(b[0])} ${f(yl + ry)}Z`,
      },
    ];
  };
  item(
    "tank",
    "tank",
    "sage",
    [
      c.cyl(5.5, 1.0, 0, 0.55, 1.0, "tank", water),
      c.ell("fc tank-l", 5.5, 1.0, 1.0, 0.16),
    ],
    anchor(5.5, 1.0, 1.05, -50, -96),
  );
  item(
    "camera2",
    "camera2",
    "sage",
    [
      c.seg("pole", [7.4, 0.25, 0], [7.4, 0.25, 1.6]),
      c.box3(7.28, 0.05, 1.55, 0.24, 0.3, 0.2, "grey"),
    ],
    anchor(7.4, 0.2, 1.8, 40, 14),
  );
  const pot = (x, y, crown) => [
    c.cyl(x, y, 0, 0.36, 0.5, "white"),
    c.ell("soil", x, y, 0.5, 0.3),
    c.seg("trunk", [x, y, 0.5], [x, y, 0.95]),
    crown,
  ];
  item(
    "mango",
    mango.name.toLowerCase(),
    "sage",
    pot(4.7, 3.4, c.crown(4.7, 3.4, 1.0, 0.42, 0.5, 0.22, 8, 7)),
    anchor(4.7, 3.4, 0.3, -60, 56),
  );
  item(
    "lemon",
    lemon.name.toLowerCase(),
    "sage",
    pot(5.9, 2.9, c.crown(5.9, 2.9, 1.12, 0.5, 0.62, 0.25, 9, 8)),
    anchor(5.9, 2.9, 1.75, 56, -10),
  );
  item(
    "weather",
    "weather",
    "sage",
    [
      c.seg("pole", [2.0, 4.7, 0], [2.0, 4.7, 2.5]),
      c.seg("thin", [2.0, 4.7, 2.5], [2.0, 4.7, 2.75]),
      c.seg("thin", [1.7, 4.7, 2.75], [2.3, 4.7, 2.75]),
      c.seg("thin", [2.0, 4.4, 2.75], [2.0, 5.0, 2.75]),
      c.box3(1.88, 4.58, 1.8, 0.24, 0.24, 0.32, "white"),
      c.poly("fc grey-t", [
        [2.0, 4.8, 1.4],
        [2.4, 4.8, 1.6],
        [2.4, 5.2, 1.6],
        [2.0, 5.2, 1.4],
      ]),
    ],
    anchor(2.0, 4.7, 2.8, -176, -36),
  );
  item(
    "camera1",
    "camera1",
    "sage",
    [
      c.seg("pole", [7.3, 4.8, 0], [7.3, 4.8, 1.9]),
      c.box3(7.15, 4.6, 1.85, 0.3, 0.26, 0.22, "white"),
      c.ell("lens", 7.15, 4.73, 1.96, 0.05),
    ],
    anchor(7.3, 4.8, 2.1, 40, 10),
  );
  const { x0, y0, x1, y1 } = c.box;
  return { layers, bounds: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } };
}

// Padding around the geometry, in drawing units. Wide views leave room for labels.
export function isoViewBox(bounds, narrow) {
  const [left, right, top, bottom] = narrow ? [8, 8, 8, 8] : [120, 110, 50, 6];
  return [
    Math.round(bounds.x - left),
    Math.round(bounds.y - top),
    Math.round(bounds.width + left + right),
    Math.round(bounds.height + top + bottom),
  ].join(" ");
}

const NO_SENSOR = "No sensor yet";
const soilId = (name) => (name === "Lemon" ? "lime" : name.toLowerCase());

// Label text for each drawn item. Real values come only from `entities`.
// Sample values appear only while `sample` is true.
export function isoLabels(entities, sample, now = Date.now()) {
  const preview = sampleGarden(sample);
  const soil = sampleSoil(sample, now);
  const temperature = getNumber(entities, "sensor.ambient_weather_temperature");
  const humidity = getNumber(entities, "sensor.ambient_weather_humidity");
  // A missing reading is left out of the line, not shown as a placeholder.
  const weather =
    [
      temperature != null &&
        `${read(entities, "sensor.ambient_weather_temperature")} °C`,
      humidity != null &&
        `${read(entities, "sensor.ambient_weather_humidity", 0)} %`,
    ]
      .filter(Boolean)
      .join(", ") || "No reading";
  const extractor = (index) =>
    preview
      ? `${format(preview.extractors[index].litresToday, 1)} L today`
      : NO_SENSOR;
  const tree = (entry) => {
    const reading = soil?.trees.find((t) => t.id === soilId(entry.name));
    if (!reading) return { value: "No soil sensor yet", dry: false };
    const dry = reading.band === "dry";
    return {
      value: `Soil ${format(reading.moisture, 0)} %${dry ? ", dry" : ""}`,
      dry,
    };
  };
  const list = {
    weather: { name: "Weather station", value: weather },
    extractorA: { name: "Extractor A", value: extractor(0) },
    extractorB: { name: "Extractor B", value: extractor(1) },
    tank: {
      name: "Tank",
      value: preview
        ? `${format(preview.tank.percent, 0)} %, ${format(preview.tank.litres, 0)} of ${format(preview.tank.capacity, 0)} L`
        : NO_SENSOR,
    },
    camera1: { name: "Camera 1", value: "Pots" },
    camera2: { name: "Camera 2", value: "Slope" },
    solar: {
      name: "Solar array",
      value: preview
        ? `${format(preview.solar.kilowatts, 2)} kW now`
        : NO_SENSOR,
    },
    battery: {
      name: "Battery",
      value: preview
        ? `${format(preview.battery.percent, 0)} %${preview.battery.charging ? ", charging" : ""}`
        : NO_SENSOR,
    },
    mango: { name: mango.name, ...tree(mango) },
    lemon: { name: lemon.name, ...tree(lemon) },
    ghaf: { name: ghaf.name, ...tree(ghaf) },
    sidr: { name: sidr.name, ...tree(sidr) },
  };
  for (const entry of Object.values(list)) {
    entry.dry = Boolean(entry.dry);
    entry.aria = `${entry.name}, ${entry.value}`;
  }
  return list;
}

// Water level for the tank drawing, or null when nothing measures it.
export const isoTankLevel = (sample) => {
  const preview = sampleGarden(sample);
  return preview ? preview.tank.percent / 100 : null;
};

// Pushes overlapping label boxes apart vertically (all values in drawing units).
export function spreadLabels(boxes, gap) {
  const out = boxes.map((b) => ({ ...b }));
  for (let pass = 0; pass < 8; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const A = out[i];
        const B = out[j];
        if (
          A.x < B.x + B.w + gap &&
          B.x < A.x + A.w + gap &&
          A.y < B.y + B.h + gap &&
          B.y < A.y + A.h + gap
        ) {
          const down = B.y + B.h / 2 >= A.y + A.h / 2;
          const d = down ? A.y + A.h + gap - B.y : B.y + B.h + gap - A.y;
          if (down) {
            B.y += d / 2 + 0.5;
            A.y -= d / 2 + 0.5;
          } else {
            B.y -= d / 2 + 0.5;
            A.y += d / 2 + 0.5;
          }
          moved = true;
        }
      }
    if (!moved) break;
  }
  return out;
}
