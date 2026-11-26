import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Sun,
  Moon,
  CloudSun,
  Cctv,
  Map as MapIcon,
  X,
  LogOut,
  Droplets,
  Sprout,
  Zap,
  Shovel,
} from "lucide-react";
import { useReadings } from "./data.js";
import WeatherPage from "./Weather.jsx";
import History from "./History.jsx";
import Cameras from "./Cameras.jsx";
import Skeleton from "./Skeleton.jsx";
import Assistant from "./Assistant.jsx";
import WaterPage from "./Water.jsx";
import PlantsPage from "./Plants.jsx";
import EnergyPage from "./Energy.jsx";
const Home = lazy(() => import("./Home.jsx"));
// Soil opens the 3D scene, so it loads on demand like Home.
const SoilPage = lazy(() => import("./Soil.jsx"));
const pages = {
  home: "Garden: digital twin",
  water: "Water: air moisture and plant demand",
  energy: "Energy: solar and battery",
  plants: "Plants: plant size from the cameras",
  soil: "Soil: moisture at each tree",
  weather: "Weather: current conditions and all readings",
  cameras: "Cameras: garden CCTV",
};
const navItems = [
  ["home", "Garden", MapIcon],
  ["water", "Water", Droplets],
  ["energy", "Energy", Zap],
  ["plants", "Plants", Sprout],
  ["soil", "Soil", Shovel],
  ["weather", "Weather", CloudSun],
  ["cameras", "Cameras", Cctv],
];
// Old pages were merged. Their hashes redirect to the new page and, where it
// helps, to the section that holds the old content.
const redirects = {
  overview: ["weather", null],
  readings: ["weather", "all-readings"],
  history: ["weather", "all-readings"],
  reading: ["weather", "all-readings"],
  columnar: ["weather", "all-readings"],
};
const resolveRoute = () => {
  const route = location.hash.replace("#/", "");
  if (Object.hasOwn(redirects, route)) {
    const [page, section] = redirects[route];
    history.replaceState(null, "", `#/${page}`);
    return { page, section };
  }
  return { page: Object.hasOwn(pages, route) ? route : "home", section: null };
};

export default function App({ onSignOut, signingOut }) {
  const data = useReadings();
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem("garden-theme") === "dark";
    } catch {
      return false;
    }
  });
  const [route, setRoute] = useState(resolveRoute);
  const page = route.page;
  const [metric, setMetric] = useState(null);
  const [sample, setSample] = useState(false);
  const dialog = useRef(null);
  useEffect(() => {
    const changed = () => {
      setRoute(resolveRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem("garden-theme", dark ? "dark" : "light");
    } catch {}
  }, [dark]);
  useEffect(() => {
    if (metric && !dialog.current.open) dialog.current.showModal();
  }, [metric]);
  // A redirected route scrolls to its section once that section has rendered.
  useEffect(() => {
    if (!route.section) return;
    let frame;
    const started = performance.now();
    const seek = () => {
      const target = document.getElementById(route.section);
      if (target) target.scrollIntoView({ block: "start" });
      else if (performance.now() - started < 4000)
        frame = requestAnimationFrame(seek);
    };
    frame = requestAnimationFrame(seek);
    return () => cancelAnimationFrame(frame);
  }, [route]);
  const fullPage = page === "plants" || page === "water";
  const navigate = (target) => {
    location.hash = `/${target}`;
  };
  const showHistory = (key) => setMetric(key);
  const shellActions = (
    <>
      <button
        type="button"
        className="rail-button"
        onClick={() => setDark((v) => !v)}
        aria-label={`Switch to ${dark ? "light" : "dark"} mode`}
      >
        {dark ? (
          <Sun size={20} strokeWidth={1.6} aria-hidden="true" />
        ) : (
          <Moon size={20} strokeWidth={1.6} aria-hidden="true" />
        )}
        <span className="tip" aria-hidden="true">
          {dark ? "Light mode" : "Dark mode"}
        </span>
      </button>
      {onSignOut && (
        <button
          type="button"
          className="rail-button"
          onClick={onSignOut}
          disabled={signingOut}
          aria-label={signingOut ? "Signing out" : "Sign out"}
        >
          <LogOut size={20} strokeWidth={1.6} aria-hidden="true" />
          <span className="tip" aria-hidden="true">
            Sign out
          </span>
        </button>
      )}
    </>
  );
  return (
    <>
      <a
        className="skip-link"
        href="#page-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("page-content")?.focus();
        }}
      >
        Skip to content
      </a>
      <nav className="rail" aria-label="Main navigation">
        <a
          className="rail-brand"
          href="#/home"
          aria-label="University of Dubai Sustainable Garden, Garden page"
        >
          <img src="/brand/ud-seal.png" alt="" />
          <span className="wordmark" aria-hidden="true">
            <span>Sustainable</span>
            <span>Garden</span>
          </span>
        </a>
        <div className="rail-nav">
          {navItems.map(([id, label, Icon]) => (
            <a
              key={id}
              href={`#/${id}`}
              className={page === id ? "active" : ""}
              aria-current={page === id ? "page" : undefined}
            >
              <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
              <span className="nl">{label}</span>
            </a>
          ))}
        </div>
        <div className="rail-foot">{shellActions}</div>
      </nav>
      <header className="mobile-bar">
        <a
          className="rail-brand"
          href="#/home"
          aria-label="University of Dubai Sustainable Garden, Garden page"
        >
          <img src="/brand/ud-seal.png" alt="" />
          <span className="wordmark" aria-hidden="true">
            <span>Sustainable</span>
            <span>Garden</span>
          </span>
        </a>
        <div className="mobile-actions">{shellActions}</div>
      </header>
      <main id="page-content" tabIndex={-1} className={`app-main page-${page}`}>
        <h1 className="sr-only">{pages[page]}</h1>
        {data.error && (
          <div className="error-message">
            <p>{data.error}</p>
            <button className="quiet-button" onClick={data.retry}>
              Reconnect
            </button>
          </div>
        )}
        {page === "home" && (
          <Suspense
            fallback={<Skeleton kind="scene" label="Loading garden view" />}
          >
            <Home
              entities={data.entities}
              dark={dark}
              onHistory={showHistory}
              onCameras={() => navigate("cameras")}
              sample={sample}
              onSample={setSample}
            />
          </Suspense>
        )}
        {page === "water" && (
          <WaterPage entities={data.entities} onHistory={showHistory} />
        )}
        {page === "energy" && (
          <EnergyPage
            entities={data.entities}
            sample={sample}
            onHistory={showHistory}
          />
        )}
        {page === "plants" && <PlantsPage />}
        {page === "soil" && (
          <Suspense
            fallback={<Skeleton kind="scene" label="Loading soil moisture" />}
          >
            <SoilPage sample={sample} dark={dark} />
          </Suspense>
        )}
        {page === "weather" && (
          <WeatherPage
            entities={data.entities}
            onHistory={showHistory}
            loading={!data.fetchedAt && !data.error}
          />
        )}
        {page === "cameras" && <Cameras />}
        {page !== "home" && !fullPage && (
          <footer className="page-footer">
            <span>University of Dubai · Sustainable Garden</span>
            <span>All times in Dubai · UTC+4</span>
          </footer>
        )}
      </main>
      <dialog
        ref={dialog}
        className="history-dialog"
        aria-label="Sensor history"
        onClose={() => setMetric(null)}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
      >
        <button
          className="icon-button close-history"
          aria-label="Close sensor history"
          onClick={() => dialog.current.close()}
        >
          <X size={20} />
        </button>
        {metric && (
          <History
            metricKey={metric}
            setMetricKey={setMetric}
            grafanaUrl={data.grafanaUrl}
          />
        )}
      </dialog>
      <Assistant />
    </>
  );
}
