import { lazy, Suspense, useEffect, useState } from "react";
import { format, time } from "./data.js";
import GrowthMarks from "./GrowthMarks.jsx";
import { sampleNights, SHOW_SAMPLE_GROWTH } from "./growthSample.js";
import { Chart } from "./History.jsx";
import InfoTip from "./InfoTip.jsx";
import Skeleton from "./Skeleton.jsx";
import { Head, Reading, Row, Seg } from "./ui.jsx";

// Soil loads the 3D scene, so it only loads while the Sample data switch is on.
const SoilSection = lazy(() => import("./Soil.jsx"));

const FRAME = { width: 3840, height: 2160 };
// Wide crops for the desktop frame; the tight crops fit a phone.
const views = {
  pots: {
    path: "",
    frame: "/api/growth/frame",
    box: "1060 1170 2500 890",
    tight: "1780 1170 1060 890",
  },
  slope: {
    path: "/slope",
    frame: "/api/growth/slope/frame",
    box: "710 650 2590 924",
    tight: "1450 650 1100 924",
  },
};
const measures = [
  ["heightCm", "Height", "cm"],
  ["widthCm", "Width", "cm"],
  ["coverage", "Leaf cover", "%"],
];
const trees = [
  { view: "pots", id: "left", key: "mango", where: "Left pot" },
  { view: "pots", id: "right", key: "lime", where: "Right pot" },
  { view: "slope", id: "left", key: "ghaf", where: "Slope, channel" },
  { view: "slope", id: "right", key: "sidr", where: "Slope, rise" },
];
const treeColors = trees.map(({ key }) => `var(--tree-${key})`);
const DAY = 86400000;
const DAYS = 30;
export function useGrowth(enabled = true, path = "") {
  // Data stays tied to its path, so a new view never renders the old result.
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(enabled);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    fetch(`/api/growth${path}`, { signal: ctrl.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        return result;
      })
      .then((result) => setLoaded({ path, result }))
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        setLoaded(null);
        setError(e.message || "Plant measurements could not be loaded.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [enabled, path, retry]);
  const data = loaded?.path === path ? loaded.result : null;
  return { data, error, loading, retry: () => setRetry((n) => n + 1) };
}

const percent = (value) => (value == null ? null : value * 100);
const dayTime = (date) => Date.parse(`${date}T00:00:00+04:00`);

function usePhone() {
  const query = "(max-width: 700px)";
  const [phone, setPhone] = useState(
    () => typeof matchMedia === "function" && matchMedia(query).matches,
  );
  useEffect(() => {
    const list = matchMedia(query);
    const changed = () => setPhone(list.matches);
    list.addEventListener("change", changed);
    return () => list.removeEventListener("change", changed);
  }, []);
  return phone;
}

// Nights for one camera view. The pots use the approved sample history for the
// pitch; its last night is the real latest measurement.
function nightsOf(view, data) {
  if (!data) return [];
  return view === "pots" && SHOW_SAMPLE_GROWTH
    ? sampleNights(data)
    : data.nights;
}

// One value per tree per day for the last 30 days. Missing nights stay gaps.
function treeSeries(results, key) {
  const latest = Math.max(
    ...Object.values(results)
      .filter(Boolean)
      .map((data) => dayTime(data.date)),
  );
  if (!Number.isFinite(latest)) return null;
  const days = Array.from(
    { length: DAYS },
    (_, i) => latest - (DAYS - 1 - i) * DAY,
  );
  const series = trees.map((tree) => {
    const data = results[tree.view];
    const byDay = new Map(
      nightsOf(tree.view, data)
        .filter((night) => night.status === "ok")
        .map((night) => [dayTime(night.date), night.plants[tree.id]]),
    );
    const name =
      data?.plants.find((plant) => plant.id === tree.id)?.name ??
      tree.key.charAt(0).toUpperCase() + tree.key.slice(1);
    return {
      name,
      points: days.map((time) => {
        const reading = byDay.get(time)?.[key];
        return {
          time,
          value: key === "coverage" ? percent(reading) : (reading ?? null),
        };
      }),
    };
  });
  return { start: days[0], end: days.at(-1), series };
}

function Spark({ points, label }) {
  const shown = points.filter((p) => p.value != null);
  if (shown.length < 2) return null;
  const values = shown.map((p) => p.value);
  const low = Math.floor(Math.min(...values));
  const high = Math.ceil(Math.max(...values));
  const span = Math.max(1, high - low);
  const W = 300;
  const H = 96;
  const left = 30;
  const x = (i) => left + ((W - left - 6) * i) / (points.length - 1);
  const y = (v) => 8 + (H - 30) * (1 - (v - low) / span);
  let move = true;
  const d = points
    .map((p, i) => {
      if (p.value == null) {
        move = true;
        return "";
      }
      const step = `${move ? "M" : "L"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`;
      move = false;
      return step;
    })
    .join("");
  const lastIndex = points.findLastIndex((p) => p.value != null);
  return (
    <svg
      className="tree-spark"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${label}: ${format(shown[0].value, 0)} to ${format(shown.at(-1).value, 0)} cm`}
    >
      {[low, high].map((v) => (
        <g key={v}>
          <line
            className="chart-grid"
            x1={left}
            x2={W - 6}
            y1={y(v)}
            y2={y(v)}
          />
          <text x={left - 6} y={y(v) + 4} textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      <path className="tree-spark-line" d={d} />
      <circle
        className="tree-spark-end"
        cx={x(lastIndex)}
        cy={y(points[lastIndex].value)}
        r="3"
      />
      <text x={left} y={H - 4}>
        {time(points[0].time, {
          day: "numeric",
          month: "short",
          hour: undefined,
          minute: undefined,
        })}
      </text>
      <text x={W - 6} y={H - 4} textAnchor="end">
        {time(points.at(-1).time, {
          day: "numeric",
          month: "short",
          hour: undefined,
          minute: undefined,
        })}
      </text>
    </svg>
  );
}

function TreeCard({ tree, result, heights }) {
  const plant = result.data?.plants.find(({ id }) => id === tree.id);
  const name =
    plant?.name ?? tree.key.charAt(0).toUpperCase() + tree.key.slice(1);
  return (
    <section className="tree-card" aria-labelledby={`tree-${tree.key}`}>
      <div className="tree-name">
        <h3 id={`tree-${tree.key}`}>{name}</h3>
        <span>{tree.where}</span>
      </div>
      {plant ? (
        <>
          <Reading value={format(plant.heightCm, 0)} unit="cm tall" />
          <dl className="g-rows">
            <Row k="Width" v={`${format(plant.widthCm, 0)} cm`} />
            <Row
              k="Canopy"
              v={`${format(plant.canopyCm2 == null ? null : plant.canopyCm2 / 10000, 2)} m²`}
            />
            <Row k="Leaf cover" v={`${format(percent(plant.coverage), 0)} %`} />
          </dl>
          {heights && (
            <>
              <p className="tree-chart-title">Height, 30 days</p>
              <Spark
                points={heights.points}
                label={`${name} height, 30 days`}
              />
            </>
          )}
        </>
      ) : result.loading ? (
        <Skeleton kind="chart" label={`Loading ${name}`} />
      ) : (
        <p className="g-note">Measurement unavailable.</p>
      )}
    </section>
  );
}

function Compare({ results }) {
  const [measure, setMeasure] = useState("heightCm");
  const [key, label, unit] = measures.find(([id]) => id === measure);
  const chart = treeSeries(results, key);
  const nights = chart
    ? Math.max(
        ...chart.series.map(
          (s) => s.points.filter((p) => p.value != null).length,
        ),
      )
    : 0;
  return (
    <section className="g-panel plants-compare" aria-labelledby="compare-title">
      <Head
        title={`${label}, all trees, 30 days`}
        id="compare-title"
        info="Measured from the daily camera snapshots. Mango and Lime come from the Camera 1 night frame, Ghaf and Sidr from the Camera 2 daylight frame, which gives a coarser size. Missing nights stay as gaps."
      >
        {chart && (
          <span className="g-legend">
            {chart.series.map((s, i) => (
              <span key={s.name}>
                <i className="g-sw" style={{ background: treeColors[i] }} />
                {s.name}
              </span>
            ))}
          </span>
        )}
        <Seg
          label="Growth measure"
          options={measures.map(([id, text]) => [id, text])}
          value={measure}
          onChange={setMeasure}
        />
      </Head>
      {chart && nights >= 2 ? (
        <Chart
          data={chart}
          metric={{
            label,
            unit,
            daily: true,
            quiet: true,
            endLabels: true,
            colors: treeColors,
            decimals: 0,
          }}
        />
      ) : (
        <p className="g-note">
          {Object.values(results).some(Boolean)
            ? "The growth chart starts after the second measurement. Each job runs once a day."
            : "Plant measurements are unavailable right now."}
        </p>
      )}
    </section>
  );
}

export default function PlantsPage({ sample = false, dark = false }) {
  const [view, setView] = useState("pots");
  // The frame shows the chosen view only once its image has loaded, so the
  // marks never sit on top of the other camera's picture.
  const [shownView, setShownView] = useState("pots");
  // Each loaded frame is kept as a local blob URL, so switching back and forth
  // never shows an empty frame while the image downloads again.
  const [frames, setFrames] = useState({});
  useEffect(() => {
    if (view === shownView) return;
    let live = true;
    const ready = (url) => {
      const img = new Image();
      img.onload = img.onerror = () => {
        if (!live) return;
        setFrames((previous) => ({ ...previous, [view]: url }));
        setShownView(view);
      };
      img.src = url;
    };
    if (frames[view]) ready(frames[view]);
    else
      fetch(views[view].frame)
        .then((response) => (response.ok ? response.blob() : Promise.reject()))
        .then((blob) => ready(URL.createObjectURL(blob)))
        .catch(() => live && setShownView(view));
    return () => {
      live = false;
    };
  }, [view, shownView, frames]);
  const pots = useGrowth(true, views.pots.path);
  const slope = useGrowth(true, views.slope.path);
  const phone = usePhone();
  const shown = shownView === "pots" ? pots : slope;
  const { data, error, loading, retry } = shown;
  const results = { pots: pots.data, slope: slope.data };
  const heights = treeSeries(results, "heightCm");
  const stamp =
    data &&
    time(data.capturedAt, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  const box = phone ? views[shownView].tight : views[shownView].box;
  return (
    <section className="g-page plants-page" aria-label="Plants">
      <h2 className="sr-only">Plant size</h2>
      <figure className="plants-frame">
        {data ? (
          <svg
            key={shownView}
            className="plants-frame-art"
            viewBox={box}
            preserveAspectRatio="xMidYMid slice"
            role="img"
            aria-label={`${shownView === "pots" ? "Night view of both pots" : "Daylight view of Ghaf and Sidr"}, measured ${stamp}`}
          >
            <image
              href={frames[shownView] || views[shownView].frame}
              {...FRAME}
            />
            <GrowthMarks
              plants={data.plants}
              labelSize={phone ? (shownView === "pots" ? 30 : 26) : 40}
            />
          </svg>
        ) : (
          <div className="plants-frame-empty">
            {loading ? (
              <Skeleton kind="scene" label="Loading plant measurements" />
            ) : (
              <div className="chart-empty">
                <p>{error}</p>
                <button className="quiet-button" onClick={retry}>
                  Try again
                </button>
              </div>
            )}
          </div>
        )}
        <Seg
          label="Measured camera"
          className="plants-switch"
          options={[
            ["pots", "Mango and Lime"],
            ["slope", "Ghaf and Sidr"],
          ]}
          value={view}
          onChange={setView}
        />
        {data && (
          <figcaption className="plants-caption">
            {shownView === "pots"
              ? "Camera 1, 4K night"
              : "Camera 2, 4K daylight"}
            , {stamp}
            <InfoTip label="How these values are measured">
              {shownView === "pots" ? (
                <>
                  Camera estimate, measured from the pot rim. Scale assumes pots{" "}
                  {format(data.potWidths.left, 0)} cm and{" "}
                  {format(data.potWidths.right, 0)} cm wide.
                </>
              ) : (
                <>
                  Camera estimate from SAM 2.1, measured from the trunk base.
                  Scale assumes Ghaf started at{" "}
                  {format(data.referenceHeights.left, 0)} cm and Sidr at{" "}
                  {format(data.referenceHeights.right, 0)} cm.
                </>
              )}{" "}
              Leaf cover shows fullness, not a leaf count.
            </InfoTip>
          </figcaption>
        )}
      </figure>
      <div className="plants-trees">
        {trees.map((tree, i) => (
          <TreeCard
            key={tree.key}
            tree={tree}
            result={tree.view === "pots" ? pots : slope}
            heights={heights?.series[i]}
          />
        ))}
      </div>
      <Compare results={results} />
      <section id="soil" className="plants-soil" aria-labelledby="soil-title">
        <Head
          title="Soil moisture"
          id="soil-title"
          info="Soil moisture needs one sensor at each tree. Bands need calibrating for each pot."
        />
        {sample ? (
          <Suspense
            fallback={<Skeleton kind="chart" label="Loading soil moisture" />}
          >
            <SoilSection sample={sample} dark={dark} />
          </Suspense>
        ) : (
          <div className="g-panel plants-soil-empty">
            <p className="soil-empty-title">No soil sensors yet</p>
            <p className="g-note">
              Soil moisture appears here once a sensor is installed at each
              tree.
            </p>
          </div>
        )}
      </section>
    </section>
  );
}
