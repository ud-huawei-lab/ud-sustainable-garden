import {
  createElement,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  buildIsoScene,
  isoLabels,
  isoTankLevel,
  isoViewBox,
  spreadLabels,
} from "./isoGarden.js";

// Below this container width the label boxes would cover the drawing, so the
// labels move to a list under it, as in the mock's phone layout.
const NARROW = 600;
const LABEL_HEIGHT = 40;

function Shape({ shape }) {
  const { el, ...attributes } = shape;
  return createElement(el, attributes);
}

export default function IsoGarden({
  entities,
  sample = false,
  dark,
  labels = true,
  selected = null,
  onSelect,
}) {
  const wrap = useRef(null);
  const svg = useRef(null);
  const [narrow, setNarrow] = useState(false);
  const [fit, setFit] = useState(null);
  const tankLevel = isoTankLevel(sample);
  const scene = useMemo(() => buildIsoScene({ tankLevel }), [tankLevel]);
  const text = useMemo(() => isoLabels(entities, sample), [entities, sample]);
  const viewBox = isoViewBox(scene.bounds, narrow);
  const showBoxes = labels && !narrow;
  const items = Object.keys(text).map((key) =>
    scene.layers.find((layer) => layer.key === key),
  );

  // Label boxes keep a fixed screen size, so they are placed after layout.
  const place = useCallback(() => {
    const element = svg.current;
    const width = wrap.current?.getBoundingClientRect().width ?? 0;
    if (!element || !width) return;
    const isNarrow = width < NARROW;
    setNarrow(isNarrow);
    if (!labels || isNarrow) return;
    const ctm = element.getScreenCTM();
    if (!ctm?.a) return;
    const k = 1 / ctm.a;
    const boxes = [];
    for (const group of element.querySelectorAll("[data-label]")) {
      const layer = scene.layers.find(
        (entry) => entry.key === group.dataset.label,
      );
      let w = 0;
      try {
        w =
          Math.max(
            ...[...group.querySelectorAll("text")].map((node) =>
              node.getComputedTextLength(),
            ),
          ) + 16;
      } catch {
        w = 0;
      }
      if (!w || w < 20) w = 100;
      boxes.push({
        key: layer.key,
        x: layer.ax + layer.dx * k,
        y: layer.ay + layer.dy * k,
        w: w * k,
        h: LABEL_HEIGHT * k,
        width: w,
      });
    }
    const placed = spreadLabels(boxes, 6 * k);
    const next = {
      k,
      boxes: Object.fromEntries(placed.map((b) => [b.key, b])),
    };
    setFit((previous) =>
      JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
    );
    // `text` is a dependency because it changes the measured widths.
  }, [labels, scene, text]);

  useLayoutEffect(() => {
    place();
  }, [place, viewBox]);
  useLayoutEffect(() => {
    if (!wrap.current) return;
    const observer = new ResizeObserver(() => place());
    observer.observe(wrap.current);
    document.fonts?.ready.then(() => place()).catch(() => {});
    return () => observer.disconnect();
  }, [place]);

  const activate = (id) => onSelect?.(id);
  const onKeyDown = (event, id) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    activate(id);
  };

  return (
    <div
      ref={wrap}
      className={`iso-garden${narrow ? " is-narrow" : ""}`}
      data-theme={dark == null ? undefined : dark ? "dark" : "light"}
    >
      <svg
        ref={svg}
        className="iso-garden-svg"
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label="Site drawing of the garden"
      >
        {scene.layers.map((layer, index) => {
          if (!layer.key)
            return (
              <g key={index} aria-hidden="true">
                {layer.shapes.map((shape, n) => (
                  <Shape key={n} shape={shape} />
                ))}
              </g>
            );
          const label = text[layer.key];
          const box = fit?.boxes[layer.key];
          const k = fit?.k ?? 1;
          const lx = box?.x ?? layer.ax + layer.dx;
          const ly = box?.y ?? layer.ay + layer.dy;
          const ex = box
            ? Math.max(box.x, Math.min(box.x + box.w, layer.ax))
            : layer.ax;
          const ey = box
            ? Math.max(box.y, Math.min(box.y + box.h, layer.ay))
            : layer.ay;
          return (
            <g
              key={layer.key}
              className={`iso-item is-${layer.accent}${selected === layer.id ? " is-selected" : ""}`}
              tabIndex={0}
              role="button"
              aria-label={label.aria}
              onClick={() => activate(layer.id)}
              onKeyDown={(event) => onKeyDown(event, layer.id)}
            >
              {layer.shapes.map((shape, n) => (
                <Shape key={n} shape={shape} />
              ))}
              {showBoxes && (
                <g
                  className="iso-label"
                  data-label={layer.key}
                  style={box ? undefined : { visibility: "hidden" }}
                >
                  <line
                    className="iso-label-line"
                    x1={layer.ax.toFixed(1)}
                    y1={layer.ay.toFixed(1)}
                    x2={ex.toFixed(1)}
                    y2={ey.toFixed(1)}
                    style={{ strokeWidth: (0.9 * k).toFixed(2) }}
                  />
                  <g
                    transform={`translate(${lx.toFixed(1)} ${ly.toFixed(1)}) scale(${k.toFixed(4)})`}
                  >
                    <rect
                      className="iso-label-bg"
                      rx="2"
                      width={(box?.width ?? 100).toFixed(1)}
                      height={LABEL_HEIGHT}
                    />
                    <text className="iso-label-name" x="8" y="16">
                      {label.name}
                    </text>
                    <text
                      className={`iso-label-value${label.dry ? " is-dry" : ""}`}
                      x="8"
                      y="32"
                    >
                      {label.value}
                    </text>
                  </g>
                </g>
              )}
            </g>
          );
        })}
      </svg>
      <p className="iso-garden-legend" aria-hidden="true">
        <span>
          <i className="is-pipe" />
          Water pipe
        </span>
        <span>
          <i className="is-cable" />
          Power cable
        </span>
      </p>
      {labels && narrow && (
        <ul className="iso-garden-list" aria-label="Garden items">
          {items.map((layer) => {
            const label = text[layer.key];
            return (
              <li key={layer.key}>
                <button type="button" onClick={() => activate(layer.id)}>
                  <span>{label.name}</span>
                  <span className={label.dry ? "is-dry" : undefined}>
                    {label.value}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
