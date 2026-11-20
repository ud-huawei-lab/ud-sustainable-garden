import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "./data.js";
import { Chart } from "./History.jsx";
import { createTwinScene, SOIL_VIEW } from "./twinScene.js";
import { sampleSoil, soilBands } from "./soilSample.js";
import { Head, RangeSelect, Reading, Row, Seg } from "./ui.jsx";

const ranges = [
  ["7d", "7 days", 7],
  ["30d", "30 days", 30],
];
const DAY = 86400000;
const FIRST_TREE_LABEL = 5;

function SoilScene({ trees, dark }) {
  const host = useRef(null);
  const scene = useRef(null);
  const markers = useRef([]);
  const [failed, setFailed] = useState(false);
  const rings = trees.map((tree) => soilBands[tree.band].color).join();
  useEffect(() => {
    try {
      setFailed(false);
      scene.current = createTwinScene(host.current, dark, markers.current, {
        focus: SOIL_VIEW,
        // The pots stand close together, so their labels split left and right.
        labelOffsets: {
          [FIRST_TREE_LABEL]: [-60, -6],
          [FIRST_TREE_LABEL + 1]: [60, -6],
        },
        canopy: new URLSearchParams(location.search).get("canopy") !== "off",
      });
      scene.current.setLabelsVisible(true);
    } catch {
      setFailed(true);
    }
    return () => scene.current?.dispose();
  }, [dark]);
  useEffect(() => {
    scene.current?.setSoilRings(rings.split(","));
  }, [rings, dark]);
  return (
    <div className="soil-scene">
      <div ref={host} className="twin-canvas" />
      {failed && (
        <div className="scene-fallback">
          This browser could not open the garden view.
        </div>
      )}
      <div className="scene-labels">
        {trees.map((tree, index) => (
          <div
            key={tree.id}
            ref={(element) =>
              (markers.current[FIRST_TREE_LABEL + index] = element)
            }
            className="scene-label"
            data-tree={tree.id}
          >
            <strong>{tree.name}</strong>
            <span>
              {format(tree.moisture, 0)} %, {soilBands[tree.band].label}
            </span>
          </div>
        ))}
      </div>
      <ul className="soil-legend" aria-label="Soil moisture bands">
        {Object.values(soilBands).map(({ label, color }) => (
          <li key={label} style={{ "--band": color }}>
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Soil moisture for each tree. The readings only exist while the Sample data
// switch is on, because no soil sensor is installed yet.
function SoilSection({ sample, dark }) {
  const soil = useMemo(() => sampleSoil(sample), [sample]);
  const [treeId, setTreeId] = useState("mango");
  const [range, setRange] = useState("7d");
  if (!soil) return null;
  const tree = soil.trees.find(({ id }) => id === treeId);
  const days = ranges.find(([key]) => key === range)[2];
  const start = soil.end - days * DAY;
  return (
    <>
      <div className="soil-cards">
        {soil.trees.map((item) => (
          <section
            key={item.id}
            className="soil-card"
            aria-labelledby={`soil-${item.id}`}
          >
            <h3 id={`soil-${item.id}`}>{item.name}</h3>
            <Reading value={format(item.moisture, 0)} unit="%" />
            <div
              className="soil-scale"
              role="img"
              aria-label={`${soilBands[item.band].label} band`}
            >
              {Object.entries(soilBands).map(([key, { color }]) => (
                <i
                  key={key}
                  style={{ background: color }}
                  className={key === item.band ? "on" : ""}
                />
              ))}
            </div>
            <dl className="g-rows">
              <Row
                k="24 hours"
                v={`${item.change > 0 ? "+" : ""}${format(item.change)} %`}
              />
              <Row k="Status" v={soilBands[item.band].label} />
              <Row
                k="Last watered"
                v={
                  item.daysSinceWater === 0
                    ? "Today"
                    : `${item.daysSinceWater} d ago`
                }
              />
            </dl>
          </section>
        ))}
      </div>
      <div className="soil-lower">
        <SoilScene trees={soil.trees} dark={dark} />
        <section
          className="g-panel soil-history"
          aria-labelledby="soil-history-title"
        >
          <Head
            title="Soil moisture history"
            id="soil-history-title"
            as="h3"
            info="Soil moisture at each tree, from one WH51 sensor per tree. Readings depend on calibration for each pot."
          >
            <RangeSelect
              label="Soil history range"
              options={ranges.map(([key, text]) => [key, text])}
              value={range}
              onChange={setRange}
            />
          </Head>
          <Seg
            label="Tree"
            className="soil-trees"
            options={soil.trees.map(({ id, name }) => [id, name])}
            value={treeId}
            onChange={setTreeId}
          />
          <p className="g-chart-title">
            {tree.name} soil moisture <span>(%)</span>
          </p>
          <Chart
            data={{
              start,
              end: soil.end,
              series: [
                {
                  name: tree.name,
                  points: tree.points.filter((point) => point.time >= start),
                },
              ],
            }}
            metric={{
              label: "Soil moisture",
              unit: "%",
              nonNegative: true,
              quiet: true,
              area: true,
            }}
          />
        </section>
      </div>
    </>
  );
}

export default function SoilPage({ sample = false, dark = false }) {
  return (
    <section className="g-page soil-page" aria-labelledby="soil-title">
      <Head
        title="Soil moisture"
        id="soil-title"
        info="Soil moisture needs one sensor at each tree. Bands need calibrating for each pot."
      />
      {sample ? (
        <SoilSection sample={sample} dark={dark} />
      ) : (
        <div className="g-panel soil-page-empty">
          <p className="soil-empty-title">No soil sensors yet</p>
          <p className="g-note">
            Soil moisture appears here once a sensor is installed at each tree.
          </p>
        </div>
      )}
    </section>
  );
}
