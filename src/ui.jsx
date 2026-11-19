import { ChevronDown } from "lucide-react";
import InfoTip from "./InfoTip.jsx";

// Small Graphite building blocks shared by the Water, Plants, Weather and
// Cameras pages. Styles live in src/pages.css under the `g-` prefix.

export function Seg({ label, options, value, onChange, className = "" }) {
  return (
    <div className={`g-seg ${className}`} role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function RangeSelect({ label, options, value, onChange }) {
  return (
    <label className="g-select">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </label>
  );
}

export function Head({ title, id, info, infoLabel, children, as: Tag = "h2" }) {
  return (
    <div className="g-head">
      <Tag id={id}>{title}</Tag>
      {info && <InfoTip label={infoLabel || `About ${title}`}>{info}</InfoTip>}
      <span className="g-grow" />
      {children}
    </div>
  );
}

export function Reading({ value, unit, className = "" }) {
  return (
    <span className={`g-big ${className}`}>
      {value}
      {unit && <span className="g-u">{unit}</span>}
    </span>
  );
}

// One small figure in a stats row. With onHistory the label opens that
// sensor's history dialog.
export function Figure({ label, value, unit, onHistory, historyLabel }) {
  return (
    <div className="g-stat">
      <dt>
        {onHistory ? (
          <button
            type="button"
            onClick={onHistory}
            aria-label={historyLabel || `Open ${label} history`}
          >
            {label}
          </button>
        ) : (
          label
        )}
      </dt>
      <dd>
        {value}
        {unit && <span className="g-u">{unit}</span>}
      </dd>
    </div>
  );
}

export function Row({ k, v, className = "" }) {
  return (
    <div className={`g-row ${className}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
