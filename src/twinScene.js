import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { dayCycleSun } from "../shared/scene-weather.js";
import { gardenTrees } from "../shared/garden-layout.js";

// Digital twin of the garden, ported from artifacts/twin-v1/index.html.
// Units are metres, +y up. Origin is under Camera 1, which looks along -z.
// Positions were worked out from bearings and depression angles in the two
// camera views (about 100 degrees wide). Nothing here is surveyed.

// Default 3D view: the setup on the paving, seen from behind Camera 1.
export const OVERVIEW = { position: [7.5, 5.2, 5.5], target: [-0.9, 0.7, -4] };
// Soil page view: the two pots in front, Ghaf and Sidr on the field behind.
// Soil page: all four trees, pots in front and the slope behind.
export const SOIL_VIEW = {
  position: [13.5, 11, 5.5],
  target: [5, -0.5, -12.5],
};
export const TREE_VIEW = { position: [2, 8, 6], target: [4, -1, -13] };

// ---------- ground shape ----------
const hash = (x, y) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
function vnoise(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi),
    b = hash(xi + 1, yi),
    c = hash(xi, yi + 1),
    d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, o = 4) => {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < o; i++) {
    s += a * vnoise(x * f, y * f);
    a *= 0.5;
    f *= 2;
  }
  return s;
};
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// The paving ends at a corner just past the pots: one edge in front (z = -4.7),
// one on the right (x = 2.5). The sand field falls away beyond both edges.
const PAVE = { x0: -18, x1: 2.5, z0: -4.7, z1: 14 };
const bankDist = (x, z) =>
  Math.hypot(Math.max(0, PAVE.z0 - z), Math.max(0, x - PAVE.x1));
// Camera 2 stands on the left bank of a shallow sandy channel that bends away to the left.
const gullyX = (z) => 13.4 + (z < -15 ? 0.65 : 0.3) * (z + 15);
const RIDGE = { x: -8, z: -34, dx: -0.67, dz: -0.74 };
const ridgeCoords = (x, z) => {
  const px = x - RIDGE.x,
    pz = z - RIDGE.z;
  return [px * -RIDGE.dz + pz * RIDGE.dx, px * RIDGE.dx + pz * RIDGE.dz];
};
function height(x, z) {
  const d = bankDist(x, z);
  if (d <= 0) return 0;
  const along = Math.max(0, PAVE.z0 - z);
  let h = -1.9 * ss(0, 5, d); // bank below the paving
  h += -0.03 * Math.max(0, d - 5); // the field keeps falling
  const g = Math.exp(-(((x - gullyX(z)) / (3.2 + 0.05 * along)) ** 2));
  h += -1.2 * g * ss(6, 13, d); // sandy channel Camera 2 looks down
  const lx = gullyX(z) - x,
    fade = ss(4, 9, d) * (1 - ss(70, 95, along));
  h += 1.7 * ss(1.0, 3.6, lx) * (1 - ss(7, 13, lx)) * fade * ss(8, 12, d); // steep bank left of the channel
  const [rr, rt] = ridgeCoords(x, z); // ridge running off toward the glass office
  h +=
    2.8 * Math.exp(-((rr / 6.5) ** 2)) * ss(-6, 6, rt) * (1 - ss(150, 200, rt));
  h += (fbm(x * 0.07 + 3, z * 0.07) - 0.5) * 2.2 * ss(5, 14, d); // low dunes
  h += (fbm(x * 0.45, z * 0.45) - 0.5) * 0.3 * ss(1, 4, d); // hummocks around the shrubs
  h += 1.2 * ss(26, 40, x) * ss(8, 18, d); // rise toward the hotel side
  if (h < -3.6) h = -3.6 - 0.3 * Math.tanh((-3.6 - h) / 0.3);
  const edge = Math.max(ss(48, 62, Math.abs(x - 6)), ss(100, 118, along));
  return h * (1 - edge) + -3.9 * edge;
}

// The cut-out block shown without surroundings.
const B = { x0: -15, x1: 17.5, z0: -29, z1: 3 };
const BASE = -4.2;
const CAB_L = [-3.25, -4.25],
  CAB_R = [-1.5, -3.6];
const CAM1 = { x: 0, z: 0.15, h: 1.68 };
const CAM2 = { x: 9.2, z: -15.0, h: 2.3 };
const GHAF = [6.9, -25.0],
  SIDR = [14.2, -22.5];
const MANGO = [-0.05, -3.3],
  LEMON = [1.17, -3.12];
// Trunk spots in the twin, looked up by name so the order follows gardenTrees.
const TREE_SPOTS = {
  Mango: { x: MANGO[0], z: MANGO[1], potted: true, top: 1.05, glow: 1.2 },
  Lemon: { x: LEMON[0], z: LEMON[1], potted: true, top: 1.4, glow: 1.2 },
  Ghaf: { x: GHAF[0], z: GHAF[1], potted: false, top: 1.85, glow: 2.4 },
  Sidr: { x: SIDR[0], z: SIDR[1], potted: false, top: 1.3, glow: 2.4 },
};
const treeSpots = gardenTrees.map((t) => TREE_SPOTS[t.name]);
const PLAN_CENTRE = [(B.x0 + B.x1) / 2, (B.z0 + B.z1) / 2];

export function createTwinScene(
  host,
  dark,
  markerElements,
  {
    view = "3d",
    sunHour = 6,
    onSunTime = () => {},
    focus = null,
    canopy = false,
    surroundings = false,
    labelOffsets = {},
  } = {},
) {
  const plan = view === "2d";
  const startPosition =
    focus?.position ??
    (plan ? [PLAN_CENTRE[0], 60, PLAN_CENTRE[1]] : OVERVIEW.position);
  const startTarget =
    focus?.target ??
    (plan ? [PLAN_CENTRE[0], 0, PLAN_CENTRE[1]] : OVERVIEW.target);
  const minDistance = 2,
    maxDistance = surroundings ? 160 : 70;

  // Transparent canvas so the page background shows behind the model.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  // PCFSoftShadowMap was removed in r180; PCFShadowMap is the soft filter now.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute(
    "aria-label",
    plan
      ? "Interactive 2D plan of the sustainable garden"
      : "Interactive 3D digital twin of the sustainable garden",
  );
  renderer.domElement.setAttribute("role", "img");

  const scene = new THREE.Scene();
  const HAZE = new THREE.Color("#d5dade");
  if (surroundings) scene.fog = new THREE.Fog(HAZE, 140, 3200);
  const camera = plan
    ? new THREE.OrthographicCamera(-17, 17, 17, -17, 0.1, 200)
    : new THREE.PerspectiveCamera(40, 1, 0.05, surroundings ? 9000 : 400);
  camera.position.set(...startPosition);
  if (plan) camera.up.set(0, 0, -1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...startTarget);
  controls.enableDamping = true;
  controls.enableRotate = !plan;
  controls.enablePan = true;
  controls.minZoom = 0.5;
  controls.maxZoom = 4;
  controls.minDistance = minDistance;
  controls.maxDistance = maxDistance;
  if (!plan) controls.maxPolarAngle = Math.PI * 0.495;

  // ---------- helpers ----------
  const mats = new Map();
  const mat = (color, rough = 0.85, metal = 0) => {
    const k = `${color}|${rough}|${metal}`;
    if (!mats.has(k))
      mats.set(
        k,
        new THREE.MeshStandardMaterial({
          color,
          roughness: rough,
          metalness: metal,
        }),
      );
    return mats.get(k);
  };
  const add = (geo, m, x = 0, y = 0, z = 0, parent = scene) => {
    const o = new THREE.Mesh(geo, typeof m === "string" ? mat(m) : m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const box = (w, h, d, m, x, y, z, p) =>
    add(new THREE.BoxGeometry(w, h, d), m, x, y, z, p);
  const cyl = (rt, rb, h, m, x, y, z, p, seg = 16) =>
    add(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z, p);
  // Seeded, so every build of the scene looks the same. Keep the call order.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const textures = [];
  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  function grainTexture(jitter, ripple) {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d"),
      img = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;
        const r =
          1 +
          (rnd() - 0.5) * jitter +
          ripple *
            Math.sin((x * 0.9 + y * 0.35 + Math.sin(y * 0.11) * 6) * 0.35);
        img.data[i] =
          img.data[i + 1] =
          img.data[i + 2] =
            Math.min(255, 235 * r);
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    textures.push(t);
    return t;
  }
  const sandTex = grainTexture(0.12, 0.01);
  sandTex.repeat.set(80, 80);

  // Two ways to show the ground: "setup" is a cut-out block around the water loop on an
  // empty background; "surroundings" adds the wider field, ridge, fence, city and sky.
  const world = new THREE.Group(),
    dio = new THREE.Group();
  world.visible = surroundings;
  dio.visible = !surroundings;
  scene.add(world, dio);
  const C_SAND = new THREE.Color("#dcd3c0"),
    C_DRY = new THREE.Color("#cdc3ad"),
    C_GRIT = new THREE.Color("#a9a497"),
    C_FLAT = new THREE.Color("#d4ccb8");
  function groundColor(x, z, c) {
    const d = bankDist(x, z);
    if (d <= 0) return c.copy(C_FLAT);
    c.copy(C_SAND).lerp(C_DRY, fbm(x * 0.12, z * 0.12));
    const lx = gullyX(z) - x,
      face = ss(0.8, 2, lx) * (1 - ss(3.5, 5, lx)) * ss(5, 9, d);
    return c.lerp(
      C_GRIT,
      Math.max(0.5 * (1 - ss(1.5, 6, d)), 0.6 * face) *
        (0.6 + 0.4 * fbm(x * 0.8, z * 0.8)),
    );
  }
  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: sandTex,
    roughness: 1,
  });
  function groundPatch(x0, x1, z0, z1, perMetre, parent) {
    const geo = new THREE.PlaneGeometry(
      x1 - x0,
      z1 - z0,
      Math.round((x1 - x0) * perMetre),
      Math.round((z1 - z0) * perMetre),
    );
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position,
      col = new Float32Array(p.count * 3),
      c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + (x0 + x1) / 2,
        z = p.getZ(i) + (z0 + z1) / 2;
      p.setXYZ(i, x, bankDist(x, z) <= 0 ? -0.04 : height(x, z), z);
      groundColor(x, z, c);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const m = add(geo, groundMat, 0, 0, 0, parent);
    m.castShadow = false;
    return m;
  }
  if (surroundings) {
    groundPatch(6 - 62, 6 + 62, -124, 16, 2, world);
    const far = add(
      new THREE.CircleGeometry(6000, 64),
      new THREE.MeshStandardMaterial({ color: "#d4c8ab", roughness: 1 }),
      0,
      -3.93,
      0,
      world,
    );
    far.rotation.x = -Math.PI / 2;
    far.castShadow = false;
  } else {
    groundPatch(B.x0, B.x1, B.z0, B.z1, 2.5, dio);
    // the cut sides of the block show a plain section of the ground
    const top = (x, z) => (bankDist(x, z) <= 0 ? 0.005 : height(x, z));
    const v = [],
      edges = [
        [B.x0, B.z1, B.x1, B.z1],
        [B.x1, B.z1, B.x1, B.z0],
        [B.x1, B.z0, B.x0, B.z0],
        [B.x0, B.z0, B.x0, B.z1],
      ];
    for (const [ax, az, bx, bz] of edges) {
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2.5);
      for (let k = 0; k < n; k++) {
        const x1 = ax + ((bx - ax) * k) / n,
          z1 = az + ((bz - az) * k) / n,
          x2 = ax + ((bx - ax) * (k + 1)) / n,
          z2 = az + ((bz - az) * (k + 1)) / n;
        const y1 = top(x1, z1),
          y2 = top(x2, z2);
        v.push(
          x1,
          y1,
          z1,
          x1,
          BASE,
          z1,
          x2,
          y2,
          z2,
          x2,
          y2,
          z2,
          x1,
          BASE,
          z1,
          x2,
          BASE,
          z2,
        );
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    geo.computeVertexNormals();
    add(
      geo,
      new THREE.MeshStandardMaterial({
        color: "#c3b597",
        roughness: 1,
        side: THREE.DoubleSide,
      }),
      0,
      0,
      0,
      dio,
    ).castShadow = false;
  }

  // ---------- paving ----------
  function paverTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 1024;
    const g = c.getContext("2d");
    g.fillStyle = "#8f908c";
    g.fillRect(0, 0, 1024, 1024);
    // 1024 px = 2 m, so a 20 x 10 cm paver is 102 x 51 px. Herringbone: a staircase of
    // one flat and one upright brick, repeated every (2S, -2S); the tile repeats every 20 S.
    const S = 51.2,
      gap = 3;
    const brick = (x, y, w, h) => {
      const v = 166 + Math.floor((rnd() - 0.5) * 22) + (rnd() < 0.012 ? 50 : 0);
      g.fillStyle = `rgb(${v},${v + 1},${v - 2})`;
      g.fillRect(x + gap / 2, y + gap / 2, w - gap, h - gap);
    };
    for (let k = -30; k < 60; k++)
      for (let m = -30; m < 30; m++) {
        const x = (k + 2 * m) * S,
          y = (k - 2 * m) * S;
        if (x < -3 * S || x > 1024 || y < -3 * S || y > 1024) continue;
        brick(x, y, 2 * S, S);
        brick(x, y + S, S, 2 * S);
      }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    textures.push(t);
    return t;
  }
  const paverTex = paverTexture();
  function pavingPatch(x0, x1, z0, z1, parent) {
    const w = x1 - x0,
      d = z1 - z0,
      t = paverTex.clone();
    textures.push(t);
    t.repeat.set(w / 2, d / 2);
    t.rotation = Math.PI / 4;
    t.needsUpdate = true;
    const m = add(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 }),
      (x0 + x1) / 2,
      0.005,
      (z0 + z1) / 2,
      parent,
    );
    m.rotation.x = -Math.PI / 2;
    m.castShadow = false;
  }
  function kerb(x0, z0, x1, z1, parent) {
    const len = Math.hypot(x1 - x0, z1 - z0) + 0.16,
      k = box(
        len,
        0.14,
        0.16,
        "#cbcac3",
        (x0 + x1) / 2,
        0.05,
        (z0 + z1) / 2,
        parent,
      );
    k.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
  }
  for (const [x0, z1, parent] of surroundings
    ? [[PAVE.x0, PAVE.z1, world]]
    : [[B.x0, B.z1, dio]]) {
    pavingPatch(x0, PAVE.x1, PAVE.z0, z1, parent);
    kerb(x0, PAVE.z0 - 0.08, PAVE.x1 + 0.08, PAVE.z0 - 0.08, parent);
    kerb(PAVE.x1 + 0.08, PAVE.z0 - 0.08, PAVE.x1 + 0.08, z1, parent);
  }

  // ---------- equipment on the paving ----------
  // Extractor cabinet: one full-height door on the front (+z), rain hoods on the right side (+x).
  // The hoods are rain hoods: open and deepest at the bottom, the top slanting back to the wall.
  function rainHood(g, y, h, w, depth, x) {
    const shape = new THREE.Shape();
    shape.moveTo(0, -h / 2);
    shape.lineTo(depth, -h / 2);
    shape.lineTo(depth, -h * 0.05);
    shape.lineTo(0.025, h / 2);
    shape.lineTo(0, h / 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: w,
      bevelEnabled: false,
    });
    geo.translate(0, 0, -w / 2);
    add(geo, mat("#c0c4c1", 0.55), x, y, 0, g);
  }
  function cabinet(x, z, h, rot, hoods) {
    const W = 0.62,
      D = 0.58,
      base = 0.2;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    scene.add(g);
    for (const [bx, bz] of [
      [-0.17, 0.12],
      [0.17, 0.12],
      [-0.17, -0.16],
      [0.17, -0.16],
    ])
      box(0.33, base, 0.27, mat("#b4b3ad", 0.95), bx, base / 2, bz, g);
    const body = mat("#c6cac7", 0.55);
    box(W, h, D, body, 0, base + h / 2, 0, g);
    box(
      W + 0.04,
      0.035,
      D + 0.04,
      mat("#d2d5d2", 0.5),
      0,
      base + h + 0.017,
      0,
      g,
    );
    // one door: a thin seam all round, inset from the edges, and a handle on the right
    const seam = "#9a9e9b",
      fz = D / 2 + 0.002,
      dw = W - 0.06,
      dh = h - 0.08,
      cy = base + h / 2;
    box(dw, 0.006, 0.004, seam, 0, cy + dh / 2, fz, g);
    box(dw, 0.006, 0.004, seam, 0, cy - dh / 2, fz, g);
    box(0.006, dh, 0.004, seam, -dw / 2, cy, fz, g);
    box(0.006, dh, 0.004, seam, dw / 2, cy, fz, g);
    box(
      0.022,
      0.09,
      0.02,
      "#55595a",
      dw / 2 - 0.06,
      base + h * 0.55,
      fz + 0.01,
      g,
    );
    for (const [yy, hh] of hoods) rainHood(g, base + yy, hh, 0.44, 0.18, W / 2);
    return g;
  }
  cabinet(...CAB_L, 1.95, 0.08, [[1.95 - 0.36, 0.46]]);
  cabinet(...CAB_R, 1.95, 0.08, [
    [1.95 - 0.36, 0.46],
    [0.36, 0.44],
  ]);

  // Hoses that lie on the ground are resampled so they follow the sand and never sink into it.
  function tube(points, r, color, lift = 0.02) {
    const onGround = points.every(([, y]) => y === undefined);
    let pts = points.map(
      ([x, y, z]) => new THREE.Vector3(x, y ?? height(x, z) + lift, z),
    );
    if (onGround) {
      const flat = new THREE.CatmullRomCurve3(pts, false, "centripetal"),
        n = Math.ceil(flat.getLength() * 10);
      pts = flat
        .getSpacedPoints(n)
        .map((v) => new THREE.Vector3(v.x, height(v.x, v.z) + r + 0.012, v.z));
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    return add(
      new THREE.TubeGeometry(
        curve,
        Math.max(24, pts.length * (onGround ? 2 : 14)),
        r,
        8,
        false,
      ),
      mat(color, 0.45),
    );
  }
  // cables from the cabinets toward the pots
  // They leave each cabinet at the bottom of its right side, run behind everything and climb
  // into the pots from the back, so they are hidden from the front.
  tube(
    [
      [-1.24, 0.07, -3.72],
      [-1.0, 0.02, -3.82],
      [-0.55, 0.02, -3.86],
      [-0.05, 0.02, -3.8],
      [-0.05, 0.3, -3.74],
      [-0.05, 0.535, -3.56],
      [-0.05, 0.47, -3.42],
    ],
    0.011,
    "#222",
  );
  tube(
    [
      [-2.97, 0.07, -4.37],
      [-2.6, 0.02, -4.4],
      [-1.8, 0.02, -4.1],
      [-1.0, 0.02, -3.83],
    ],
    0.011,
    "#222",
  );

  // planters: wide white bowls, Mango further back, Lemon nearer the camera
  const potProfile = [
    [0, 0],
    [0.2, 0],
    [0.29, 0.03],
    [0.36, 0.1],
    [0.4, 0.2],
    [0.41, 0.29],
    [0.39, 0.39],
    [0.35, 0.46],
    [0.3, 0.51],
    [0.285, 0.525],
    [0.268, 0.518],
    [0.268, 0.47],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const potGeo = new THREE.LatheGeometry(potProfile, 48);
  const leafGeo = new THREE.SphereGeometry(1, 5, 3);
  function foliage(parent, n, centres, leaf, colors, spread) {
    const im = new THREE.InstancedMesh(leafGeo, mat("#ffffff", 0.75), n);
    const o = new THREE.Object3D(),
      c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const [cx, cy, cz, r] = centres[i % centres.length];
      const t = rnd() * Math.PI * 2,
        u = rnd() * 2 - 1,
        k = Math.cbrt(rnd()) * r,
        s = Math.sqrt(1 - u * u);
      o.position.set(
        cx + Math.cos(t) * s * k * spread,
        cy + u * k * 0.8,
        cz + Math.sin(t) * s * k * spread,
      );
      o.rotation.set(rnd() * 3, rnd() * 6, rnd() * 3);
      o.scale.set(
        leaf[0] * (0.7 + rnd() * 0.6),
        leaf[1],
        leaf[2] * (0.7 + rnd() * 0.6),
      );
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      im.setColorAt(i, c.set(colors[Math.floor(rnd() * colors.length)]));
    }
    im.castShadow = true;
    im.receiveShadow = true;
    parent.add(im);
    return im;
  }
  function branch(parent, a, b, r, color = "#6e5a3c") {
    const A = new THREE.Vector3(...a),
      Bv = new THREE.Vector3(...b),
      len = A.distanceTo(Bv);
    const m = cyl(r * 0.6, r, len, color, 0, 0, 0, parent, 7);
    m.position.copy(A).add(Bv).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      Bv.clone().sub(A).normalize(),
    );
  }
  // Each tree's stems and leaves sit in a pivot group so wind sways them from the base.
  const swaying = [];
  function pivot(parent, y) {
    const p = new THREE.Group();
    p.position.y = y;
    parent.add(p);
    const inner = new THREE.Group();
    inner.position.y = -y;
    p.add(inner);
    swaying.push(p);
    return inner;
  }
  function pot(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    scene.add(g);
    add(potGeo, mat("#f1f0eb", 0.35), 0, 0, 0, g);
    const soil = add(
      new THREE.CircleGeometry(0.27, 32),
      "#4f4030",
      0,
      0.47,
      0,
      g,
    );
    soil.rotation.x = -Math.PI / 2;
    return pivot(g, 0.47);
  }
  // Mango: young, low and olive-grey, tied to a cane, with a reddish new flush on top
  {
    const g = pot(...MANGO);
    for (const [tx, ty, tz] of [
      [0.1, 0.72, 0.05],
      [-0.12, 0.7, -0.02],
      [0.02, 0.8, -0.1],
      [-0.04, 0.86, 0.08],
    ])
      branch(g, [0, 0.47, 0], [tx, ty, tz], 0.011);
    branch(g, [-0.05, 0.47, -0.02], [-0.03, 1.28, 0.0], 0.007, "#b9a26e");
    foliage(
      g,
      760,
      [
        [0, 0.62, 0, 0.2],
        [0.13, 0.68, 0.06, 0.16],
        [-0.13, 0.66, -0.04, 0.16],
        [0.04, 0.8, -0.09, 0.14],
        [-0.06, 0.76, 0.1, 0.15],
      ],
      [0.034, 0.008, 0.085],
      ["#5b6a45", "#66734f", "#526040", "#717c58", "#4c5a3a"],
      1.15,
    );
    foliage(
      g,
      26,
      [[0.02, 0.86, -0.06, 0.1]],
      [0.028, 0.007, 0.07],
      ["#7d6a45", "#776b48"],
      1.2,
    );
  }
  // Lemon: taller, dark green, several stems straight from the soil
  {
    const g = pot(...LEMON),
      centres = [[0, 0.66, 0, 0.24]];
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + 0.4,
        tip = [
          Math.cos(a) * (0.16 + rnd() * 0.1),
          1.0 + rnd() * 0.4,
          Math.sin(a) * (0.16 + rnd() * 0.1),
        ];
      branch(g, [0, 0.47, 0], tip, 0.012, "#5d4b33");
      for (const f of [0.45, 0.72, 1])
        centres.push([
          tip[0] * f,
          0.47 + (tip[1] - 0.47) * f,
          tip[2] * f,
          0.13 + rnd() * 0.06,
        ]);
    }
    foliage(
      g,
      1150,
      centres,
      [0.032, 0.008, 0.07],
      ["#2f4d2a", "#375a30", "#2a4426", "#3f6236", "#4a703e"],
      1.25,
    );
  }

  // Water tank behind the plants: a horizontal moulded tank lying along its long axis, with
  // rounded ends, raised ribs over the body, a seam round the middle, four moulded legs
  // and a screw lid on top.
  {
    const g = new THREE.Group();
    g.position.set(2.3, 0, -3.85);
    g.rotation.y = -0.3;
    scene.add(g);
    const shell = mat("#d9d3c5", 0.5),
      L = 1.1,
      R = 0.34,
      E = 0.15,
      cy = 0.06 + R;
    const radius = (x) => {
      const u = (Math.abs(x) - (L / 2 - E)) / E;
      return u <= 0 ? R : R * Math.max(0, 1 - u ** 4) ** 0.25;
    };
    const prof = [];
    for (let i = 0; i <= 60; i++) {
      const y = -L / 2 + (L * i) / 60;
      prof.push(new THREE.Vector2(radius(y), y));
    }
    const body = new THREE.LatheGeometry(prof, 48);
    body.rotateZ(Math.PI / 2);
    add(body, shell, 0, cy, 0, g);
    // raised ribs over the body
    for (let i = 0; i < 6; i++) {
      const x = -0.4 + i * 0.16,
        ring = new THREE.TorusGeometry(radius(x) + 0.004, 0.012, 6, 48);
      ring.rotateY(Math.PI / 2);
      add(ring, shell, x, cy, 0, g);
    }
    // seam round the middle
    const seam = [];
    for (let i = 0; i < 80; i++) {
      const t = (i / 80) * Math.PI * 2,
        x = Math.cos(t) * (L / 2 - 0.004);
      seam.push(
        new THREE.Vector3(
          x,
          cy,
          Math.sign(Math.sin(t)) *
            (radius(x) + 0.006) *
            Math.min(1, Math.abs(Math.sin(t)) * 4),
        ),
      );
    }
    add(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(seam, true),
        160,
        0.012,
        6,
        true,
      ),
      shell,
      0,
      0,
      0,
      g,
    );
    // four moulded legs, flat faced, from the ground up to the seam
    for (const x of [-0.39, -0.13, 0.13, 0.39])
      box(0.13, cy, R * 1.84, shell, x, cy / 2, 0, g);
    // screw lid
    cyl(0.12, 0.12, 0.05, shell, 0, cy + R + 0.01, 0, g, 32);
    cyl(0.1, 0.11, 0.035, mat("#cfc9bb", 0.5), 0, cy + R + 0.05, 0, g, 24);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      box(
        0.012,
        0.03,
        0.025,
        shell,
        Math.cos(a) * 0.105,
        cy + R + 0.05,
        Math.sin(a) * 0.105,
        g,
      ).rotation.y = -a;
    }
    // black rod with a crooked head, standing in front of the tank
    branch(g, [-0.42, 0, 0.46], [-0.3, 0.98, 0.42], 0.014, "#1c1c1c");
    branch(g, [-0.3, 0.98, 0.42], [-0.12, 1.02, 0.4], 0.016, "#1c1c1c");
    box(0.1, 0.05, 0.06, "#1c1c1c", -0.08, 1.02, 0.4, g);
    g.updateMatrixWorld();
    const w = (lx, ly, lz) => {
      const v = g.localToWorld(new THREE.Vector3(lx, ly, lz));
      return [v.x, v.y, v.z];
    };
    tube(
      [
        w(-0.1, 0.98, 0.42),
        w(-0.32, 0.55, 0.42),
        [1.62, 0.02, -3.78],
        [1.17, 0.02, -3.64],
        [1.17, 0.3, -3.58],
        [1.17, 0.535, -3.39],
        [1.17, 0.47, -3.26],
      ],
      0.009,
      "#1c1c1c",
    );
  }

  // gold cylinder lying in front of the left cabinet
  // (what it is is unknown; it lies on the ground with a thin white cable running off to the left)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const shineTarget = pmrem.fromScene(room, 0.04);
  const shine = shineTarget.texture;
  room.dispose();
  pmrem.dispose();
  {
    // A tapered drum with flat, hard-edged round ends: the big end toward the tripod (left),
    // the small end toward the right extractor. Both ends are dark; the long side facing the
    // front catches the light, the back and the big end fall into shade.
    const L = 0.95,
      RB = 0.2,
      RS = 0.155;
    const geo = new THREE.CylinderGeometry(RB, RS, L, 64, 8, false); // +y is the big end
    const p = geo.attributes.position,
      n = geo.attributes.normal,
      col = new Float32Array(p.count * 3);
    const shade = new THREE.Color("#6f5a33"),
      light = new THREE.Color("#d8bb7c"),
      c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const facing = THREE.MathUtils.clamp(
        0.5 + 0.5 * (0.85 * n.getZ(i) + 0.35 * n.getX(i)),
        0,
        1,
      );
      const along = (p.getY(i) + L / 2) / L; // 0 small end, 1 big end
      c.copy(shade).lerp(light, facing ** 1.6 * (1 - 0.5 * along));
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const side = new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.55,
      roughness: 0.45,
      envMap: shine,
      envMapIntensity: 0.35,
    });
    const end = new THREE.MeshStandardMaterial({
      color: "#5e4c2b",
      metalness: 0.5,
      roughness: 0.55,
      envMap: shine,
      envMapIntensity: 0.25,
    });
    const o = add(geo, [side, end, end], -2.7, (RB + RS) / 2, -3.55);
    o.rotation.set(0, 0.25, Math.PI / 2 - Math.atan((RB - RS) / L));
  }
  // thin white cable on the ground: from the tripod, past the front of the drum, to the bottom of the right extractor
  tube(
    [
      [-3.85, 0.012, -2.55],
      [-3.6, 0.012, -2.75],
      [-3.45, 0.012, -3.0],
      [-3.2, 0.012, -3.18],
      [-2.7, 0.012, -3.22],
      [-2.2, 0.012, -3.2],
      [-1.85, 0.012, -3.28],
      [-1.78, 0.06, -3.36],
    ],
    0.006,
    "#eeeeea",
  );

  // weather station tripod and its sensor head
  {
    const g = new THREE.Group();
    g.position.set(-3.8, 0, -2.7);
    scene.add(g);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.09;
      branch(
        g,
        [Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5],
        [0, 0.85, 0],
        0.014,
        "#a9adaf",
      );
    }
    branch(g, [0, 0.5, 0], [0, 1.72, 0], 0.017, "#a9adaf");
    // 5-in-1 sensor array on top: rain gauge over a louvred shield on the left, wind vane in
    // the middle, cup anemometer on the right
    const A = new THREE.Group();
    A.position.y = 1.74;
    A.rotation.y = 0.15;
    g.add(A);
    const w = mat("#f1f1ed", 0.4),
      k = mat("#1d1f20", 0.5);
    box(0.05, 0.07, 0.05, mat("#9ea2a4", 0.4, 0.6), 0, -0.02, 0, A);
    add(
      new RoundedBoxGeometry(0.52, 0.04, 0.06, 2, 0.012),
      w,
      0.04,
      0.03,
      0,
      A,
    );
    cyl(0.085, 0.085, 0.13, w, -0.24, 0.045, 0, A, 32);
    cyl(0.102, 0.09, 0.03, k, -0.24, 0.12, 0, A, 32);
    cyl(0.088, 0.03, 0.025, mat("#2c2f30", 0.6), -0.24, 0.125, 0, A, 32);
    for (let i = 0; i < 5; i++)
      cyl(0.058, 0.058, 0.012, w, -0.24, -0.03 - i * 0.022, 0, A, 24);
    cyl(0.042, 0.042, 0.11, w, -0.24, -0.07, 0, A, 20);
    cyl(0.014, 0.014, 0.05, w, -0.08, 0.07, 0, A, 12);
    // wind vane
    cyl(0.014, 0.018, 0.13, k, 0.0, 0.11, 0, A, 12);
    const vane = new THREE.Group();
    vane.position.set(0, 0.18, 0);
    vane.rotation.y = 0.6;
    A.add(vane);
    box(0.28, 0.008, 0.008, k, 0, 0, 0, vane);
    const tip = cyl(0, 0.014, 0.035, k, 0.155, 0, 0, vane, 8);
    tip.rotation.z = -Math.PI / 2;
    const fin = box(0.08, 0.06, 0.004, k, -0.12, 0.02, 0, vane);
    fin.rotation.z = 0.25;
    // cup anemometer
    cyl(0.02, 0.026, 0.1, k, 0.3, 0.07, 0, A, 12);
    const cups = new THREE.Group();
    cups.position.set(0.3, 0.13, 0);
    A.add(cups);
    const cupMat = new THREE.MeshStandardMaterial({
      color: "#1d1f20",
      roughness: 0.5,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2,
        arm = box(
          0.1,
          0.006,
          0.006,
          k,
          Math.cos(a) * 0.05,
          0,
          Math.sin(a) * 0.05,
          cups,
        );
      arm.rotation.y = -a;
      const cup = add(
        new THREE.SphereGeometry(0.03, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        cupMat,
        Math.cos(a) * 0.11,
        0,
        Math.sin(a) * 0.11,
        cups,
      );
      cup.rotation.set(0, -a, Math.PI / 2);
    }
    // air quality monitor: a rounded white box clamped in front of the mast, with a cap that
    // overhangs a little, an intake grille underneath and its cable down the mast
    {
      const M = new THREE.Group();
      M.position.set(0, 1.0, 0.115);
      M.rotation.y = 0.15;
      g.add(M);
      const w = mat("#f2f2ee", 0.35);
      add(new RoundedBoxGeometry(0.22, 0.25, 0.16, 4, 0.03), w, 0, 0, 0, M);
      add(
        new RoundedBoxGeometry(0.235, 0.035, 0.175, 3, 0.012),
        w,
        0,
        0.135,
        0.004,
        M,
      );
      box(0.004, 0.2, 0.002, "#c9c9c4", 0.055, -0.005, 0.0805, M);
      for (let i = 0; i < 6; i++)
        box(
          0.15,
          0.004,
          0.11,
          "#7b7e80",
          0,
          -0.128 - i * 0.0005,
          0,
          M,
        ).position.x = 0;
      box(0.16, 0.008, 0.12, "#5c5f61", 0, -0.127, 0, M);
      box(0.05, 0.06, 0.08, mat("#b8bbbd", 0.4, 0.5), 0, 0.02, -0.1, M);
    }
    tube(
      [
        [0.03, 0.87, 0.12],
        [0.03, 0.6, 0.06],
        [0.06, 0.25, 0.04],
        [0.15, 0.012, 0.1],
        [0.35, 0.012, 0.25],
      ].map(([x, y, z]) => {
        const v = new THREE.Vector3(x, y, z).add(g.position);
        return [v.x, v.y, v.z];
      }),
      0.005,
      "#3a3c3d",
    );
  }
  // orange plastic chair behind the tripod, to its right, with a white device on the seat
  {
    const g = new THREE.Group();
    g.position.set(-3.85, 0, -3.8);
    g.rotation.y = 0.25;
    scene.add(g);
    const red = mat("#d9542c", 0.55);
    box(0.42, 0.035, 0.4, red, 0, 0.46, 0, g);
    const back = box(0.42, 0.3, 0.03, red, 0, 0.66, -0.2, g);
    back.rotation.x = -0.15;
    for (const [x, z] of [
      [-0.19, -0.18],
      [0.19, -0.18],
      [-0.19, 0.18],
      [0.19, 0.18],
    ])
      cyl(0.011, 0.011, 0.46, mat("#8a8d8f", 0.4, 0.5), x, 0.23, z, g, 8);
    add(
      new RoundedBoxGeometry(0.26, 0.07, 0.2, 2, 0.015),
      mat("#f1f0eb", 0.4),
      0.02,
      0.515,
      0.02,
      g,
    );
  }
  box(0.34, 0.2, 0.22, mat("#9c9c97", 0.95), -4.3, 0.1, -2.15); // loose concrete block in front of the tripod

  // PV array on the paving, left of the extractors, lying along the kerb: 6 panels long,
  // 2 deep, on rails on concrete blocks; it tips up a little toward the kerb.
  function panelTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 310;
    const g = c.getContext("2d");
    g.fillStyle = "#b9bdc0";
    g.fillRect(0, 0, 512, 310);
    g.fillStyle = "#1f2a35";
    g.fillRect(8, 8, 496, 294);
    g.strokeStyle = "rgba(150,165,180,.35)";
    g.lineWidth = 1.2;
    for (let i = 1; i < 10; i++) {
      g.beginPath();
      g.moveTo(8 + i * 49.6, 8);
      g.lineTo(8 + i * 49.6, 302);
      g.stroke();
    }
    for (let j = 1; j < 6; j++) {
      g.beginPath();
      g.moveTo(8, 8 + j * 49);
      g.lineTo(504, 8 + j * 49);
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    textures.push(t);
    return t;
  }
  {
    const g = new THREE.Group();
    g.position.set(-7.95, 0, -2.88);
    g.rotation.y = -Math.PI / 2;
    scene.add(g);
    const tilt = 0.09,
      PW = 1.66,
      PD = 1.0,
      rows = 6,
      gap = 0.03;
    const panelMat = new THREE.MeshStandardMaterial({
      map: panelTexture(),
      roughness: 0.3,
      metalness: 0.2,
    });
    const frame = new THREE.Group();
    frame.position.y = 0.42;
    frame.rotation.z = -tilt;
    g.add(frame);
    const len = rows * (PD + gap);
    for (let c = 0; c < 2; c++)
      for (let r = 0; r < rows; r++) {
        const x = (c - 0.5) * (PW + gap),
          z = (r - (rows - 1) / 2) * (PD + gap);
        add(new THREE.BoxGeometry(PW, 0.035, PD), panelMat, x, 0, z, frame);
      }
    for (const x of [-1.45, -0.55, 0.55, 1.45])
      box(0.05, 0.05, len, mat("#a7abae", 0.4, 0.5), x, -0.045, 0, frame);
    // concrete blocks under the two outer rails; the far side stands taller
    for (let r = 0; r < rows; r++) {
      const z = (r - (rows - 1) / 2) * (PD + gap);
      for (const x of [1.45, -1.45]) {
        const top = 0.42 - 0.045 - 0.025 + Math.sin(tilt) * -x;
        box(0.3, top, 0.28, mat("#a5a49e", 0.95), x, top / 2, z, g);
      }
    }
  }
  for (const [x, z] of [
    [-10.7, -0.7],
    [-10.2, -0.35],
  ]) {
    cyl(0.02, 0.15, 0.55, mat("#e4572e", 0.55), x, 0.3, z);
    cyl(0.075, 0.1, 0.1, mat("#f4f4f0", 0.5), x, 0.33, z);
    box(0.36, 0.03, 0.36, "#2b2b2a", x, 0.015, z);
  }

  // ---------- the two cameras on their poles ----------
  function cameraPole(x, z, h, yaw) {
    const base = height(x, z),
      g = new THREE.Group();
    g.position.set(x, base, z);
    g.rotation.y = yaw;
    scene.add(g);
    const ring = add(
      new THREE.TorusGeometry(0.42, 0.025, 8, 32),
      mat("#dcdcd8", 0.5),
      0,
      0.08,
      0,
      g,
    );
    ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const a = i * 2.09 + 0.3;
      box(
        0.38,
        0.12,
        0.2,
        "#b9bab5",
        Math.cos(a) * 0.32,
        0.1,
        Math.sin(a) * 0.32,
        g,
      ).rotation.y = -a;
    }
    cyl(0.04, 0.045, h, mat("#dfe1df", 0.45), 0, h / 2, 0, g);
    box(0.16, 0.14, 0.2, mat("#f1f2ef", 0.4), 0, h - 0.12, -0.06, g);
    add(
      new THREE.SphereGeometry(0.07, 16, 10),
      mat("#1f2629", 0.2),
      0,
      h - 0.18,
      -0.15,
      g,
    );
    const panel = box(
      0.42,
      0.02,
      0.3,
      mat("#1d2328", 0.35, 0.3),
      0,
      h + 0.12,
      0.12,
      g,
    );
    panel.rotation.x = 0.55;
    return g;
  }
  cameraPole(CAM1.x, CAM1.z, CAM1.h, 0);
  cameraPole(CAM2.x, CAM2.z, CAM2.h, 0);

  // ---------- Ghaf and Sidr on the field ----------
  function slopeTree(x, z, kind) {
    const g = new THREE.Group();
    g.position.set(x, height(x, z), z);
    scene.add(g);
    const p = pivot(g, 0);
    if (kind === "ghaf") {
      branch(p, [0, 0, 0], [0.04, 0.9, 0.02], 0.028, "#7a6a50");
      const tips = [];
      for (let i = 0; i < 8; i++) {
        const a = i * 0.8,
          r = 0.18 + rnd() * 0.2;
        const t = [Math.cos(a) * r, 0.95 + rnd() * 0.75, Math.sin(a) * r];
        branch(p, [0.04, 0.7, 0.02], t, 0.01, "#86775b");
        tips.push([...t, 0.2]);
      }
      foliage(
        p,
        900,
        tips,
        [0.018, 0.006, 0.045],
        ["#8f9c70", "#829064", "#9daa7a"],
        1.15,
      );
    } else {
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05,
          t = [Math.cos(a) * 0.32, 0.6 + rnd() * 0.4, Math.sin(a) * 0.32];
        branch(p, [0, 0, 0], t, 0.018, "#6f5f45");
      }
      foliage(
        p,
        900,
        [
          [0, 0.7, 0, 0.42],
          [0.22, 0.85, 0.1, 0.28],
          [-0.2, 0.75, -0.15, 0.28],
        ],
        [0.028, 0.008, 0.045],
        ["#6b7d4b", "#5f7144", "#7a8b55"],
        1.3,
      );
    }
    const wet = add(
      new THREE.CircleGeometry(0.55, 24),
      new THREE.MeshStandardMaterial({
        color: "#b8a27c",
        roughness: 1,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
      0,
      0.03,
      0,
      g,
    );
    wet.rotation.x = -Math.PI / 2;
    wet.castShadow = false;
    return g;
  }
  slopeTree(...GHAF, "ghaf");
  slopeTree(...SIDR, "sidr");

  // Drip hoses: down the bank from the paving corner, then one line to each tree,
  // ending in a loop round the trunk. Thick enough to read from the overview.
  const HOSE = 0.022,
    HOSE_C = "#141414";
  const wiggle = (pts, amp) =>
    pts.map(([x, z], i) =>
      i === 0 || i === pts.length - 1
        ? [x, undefined, z]
        : [
            x + (i % 2 ? amp : -amp) * (0.5 + rnd()),
            undefined,
            z + (i % 3 ? amp : -amp) * 0.5 * rnd(),
          ],
    );
  tube(
    wiggle(
      [
        [2.4, -4.85],
        [4.4, -7.4],
        [7.6, -10.6],
        [10.4, -13.0],
        [12.6, -15.0],
      ],
      0.35,
    ),
    HOSE,
    HOSE_C,
  );
  tube(
    wiggle(
      [
        [12.6, -15.0],
        [12.0, -17.6],
        [10.2, -20.2],
        [8.4, -22.6],
        [GHAF[0] + 0.45, GHAF[1] + 0.1],
      ],
      0.45,
    ),
    HOSE,
    HOSE_C,
  );
  tube(
    wiggle(
      [
        [12.6, -15.0],
        [14.4, -16.8],
        [15.2, -19.2],
        [SIDR[0] + 0.5, SIDR[1] + 0.2],
      ],
      0.4,
    ),
    HOSE,
    HOSE_C,
  );
  for (const [x, z] of [GHAF, SIDR]) {
    const ring = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2 * 0.92;
      ring.push([x + Math.cos(a) * 0.45, undefined, z + Math.sin(a) * 0.45]);
    }
    tube(ring, HOSE, HOSE_C);
  }

  // ---------- desert scrub: each shrub is a loose clump of small lumps ----------
  {
    const lump = new THREE.IcosahedronGeometry(1, 1),
      p = lump.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.8 + hash(p.getX(i) * 9, p.getZ(i) * 7 + p.getY(i)) * 0.4;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    lump.computeVertexNormals();
    const N = 40000;
    // Shrubs outside the block are only kept with the surroundings, but the random
    // sequence still runs for them so the shrubs inside stay the same.
    const near = {
        im: new THREE.InstancedMesh(lump, mat("#ffffff", 1), N),
        n: 0,
      },
      out = {
        im: surroundings
          ? new THREE.InstancedMesh(lump, mat("#ffffff", 1), N)
          : null,
        n: 0,
      };
    const o = new THREE.Object3D(),
      c = new THREE.Color();
    const tones = [
      "#878a70",
      "#8f8a76",
      "#767f60",
      "#938a76",
      "#6c7558",
      "#838170",
      "#8a8070",
      "#7a7f68",
    ];
    for (let tries = 0; tries < 40000 && near.n + out.n < N - 12; tries++) {
      const x = -40 + rnd() * 92,
        z = 6 - rnd() * 104,
        d = bankDist(x, z);
      if (d < 1.2) continue;
      const dens = fbm(x * 0.09, z * 0.09 + 11) * (0.5 + 0.5 * ss(1, 6, d));
      const g = Math.exp(-(((x - gullyX(z)) / 2.4) ** 2));
      if (rnd() > dens * 1.7 - g * 0.6) continue;
      if (
        Math.hypot(x - GHAF[0], z - GHAF[1]) < 1.4 ||
        Math.hypot(x - SIDR[0], z - SIDR[1]) < 1.4 ||
        Math.hypot(x - CAM2.x, z - CAM2.z) < 1.2 ||
        Math.hypot(x - 12.6, z + 15) < 1.2
      )
        continue;
      const s = 0.22 + rnd() ** 2 * 0.65,
        tone = tones[Math.floor(rnd() * tones.length)],
        parts = 14 + Math.floor(rnd() * 12);
      const y0 = height(x, z),
        t =
          x > B.x0 + 0.6 && x < B.x1 - 0.6 && z > B.z0 + 0.6 && z < B.z1 - 0.6
            ? near
            : out;
      for (let k = 0; k < parts; k++) {
        const a = rnd() * 6.28,
          r = rnd() * s * 0.8,
          ls = s * (0.08 + rnd() * 0.12);
        o.position.set(
          x + Math.cos(a) * r,
          y0 + ls * 0.4 + rnd() * s * 0.35 * (1 - r / s),
          z + Math.sin(a) * r,
        );
        o.rotation.set(rnd(), rnd() * 6, rnd());
        o.scale.set(ls, ls * (0.6 + rnd() * 0.4), ls);
        const lightness = (rnd() - 0.5) * 0.06;
        if (t.im) {
          o.updateMatrix();
          t.im.setMatrixAt(t.n, o.matrix);
          t.im.setColorAt(t.n, c.set(tone).offsetHSL(0, 0, lightness));
        }
        t.n++;
      }
    }
    for (const [t, parent] of [
      [near, scene],
      [out, world],
    ]) {
      if (!t.im) continue;
      t.im.count = t.n;
      t.im.castShadow = true;
      t.im.receiveShadow = true;
      parent.add(t.im);
    }
  }
  // stones on the bank
  {
    const im = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      mat("#9c968a", 0.95),
      220,
    );
    const o = new THREE.Object3D();
    for (let i = 0; i < 220; i++) {
      let x, z;
      if (rnd() < 0.6) {
        x = -11 + rnd() * 13.5;
        z = PAVE.z0 - 0.4 - rnd() * 5;
      } else {
        x = PAVE.x1 + 0.4 + rnd() * 5;
        z = PAVE.z0 + 4 - rnd() * 9;
      }
      if (bankDist(x, z) < 0.35) {
        i--;
        continue;
      }
      const s = 0.035 + rnd() * 0.09;
      o.position.set(x, height(x, z), z);
      o.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      o.scale.set(s * 1.4, s, s);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    }
    im.castShadow = true;
    scene.add(im);
  }

  // Car park roof behind Camera 1. It stands off the paving block, so it only shows
  // with the surroundings.
  const roof = new THREE.Group();
  roof.visible = canopy;
  if (surroundings) {
    // fence along the top of the ridge on the left
    const pts = [];
    for (let i = 0; i < 44; i++) {
      const t = -2 + i * 2.3;
      pts.push([RIDGE.x + RIDGE.dx * t, RIDGE.z + RIDGE.dz * t]);
    }
    const posts = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.06, 2.0, 0.06),
        mat("#9aa0a2", 0.6),
        pts.length,
      ),
      o = new THREE.Object3D();
    pts.forEach(([x, z], i) => {
      o.position.set(x, height(x, z) + 1, z);
      o.updateMatrix();
      posts.setMatrixAt(i, o.matrix);
    });
    world.add(posts);
    const geo = new THREE.BufferGeometry(),
      v = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i],
        [bx, bz] = pts[i + 1],
        ay = height(ax, az),
        by = height(bx, bz);
      v.push(
        ax,
        ay + 0.1,
        az,
        bx,
        by + 0.1,
        bz,
        ax,
        ay + 1.9,
        az,
        ax,
        ay + 1.9,
        az,
        bx,
        by + 0.1,
        bz,
        bx,
        by + 1.9,
        bz,
      );
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    geo.computeVertexNormals();
    world.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: "#8d9496",
          transparent: true,
          opacity: 0.3,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );

    world.add(roof);
    for (const x of [-12, -6, 0]) {
      box(0.18, 3.2, 0.18, mat("#9aa2a5", 0.5, 0.3), x, 1.6, 4.5, roof);
      const arm = box(
        0.12,
        0.14,
        6.2,
        mat("#a5adb0", 0.5, 0.3),
        x,
        3.35,
        5.6,
        roof,
      );
      arm.rotation.x = -0.08;
    }
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 4; j++) {
        const p = box(
          1.32,
          0.05,
          1.5,
          mat("#2a3946", 0.35, 0.3),
          -13.4 + i * 1.38,
          3.7 - j * 0.12,
          3.1 + j * 1.55,
          roof,
        );
        p.rotation.x = -0.08;
      }

    // ---------- the city around the site ----------
    // Both cameras see the same two landmarks at the same bearings, so they are far
    // away: a dark glass office at about -41 degrees, a long white hotel at about +39.
    const bearing = (deg, dist, x0 = 0, z0 = 0) => [
      x0 + Math.sin((deg * Math.PI) / 180) * dist,
      z0 - Math.cos((deg * Math.PI) / 180) * dist,
    ];
    {
      const tints = [
        "#e7e3da",
        "#d8d3c8",
        "#c9cac5",
        "#e1dcd1",
        "#bcc4c9",
        "#efece5",
        "#cfc8ba",
      ];
      const N = 260,
        im = new THREE.InstancedMesh(
          new THREE.BoxGeometry(1, 1, 1),
          mat("#ffffff", 0.9),
          N,
        ),
        o = new THREE.Object3D(),
        c = new THREE.Color();
      for (let i = 0; i < N; i++) {
        const deg = -60 + rnd() * 125,
          dist = 700 + rnd() * 1800;
        const [x, z] = bearing(deg, dist);
        const w = 18 + rnd() * 30,
          h = 10 + rnd() ** 2.4 * (dist > 1500 ? 120 : 45),
          dd = 14 + rnd() * 24;
        o.position.set(x, -4 + h / 2, z);
        o.rotation.set(0, rnd() * 3, 0);
        o.scale.set(w, h, dd);
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        im.setColorAt(i, c.set(tints[Math.floor(rnd() * tints.length)]));
      }
      im.castShadow = false;
      world.add(im);
      const glass = bearing(-42, 270),
        hotel = bearing(40, 520);
      const gb = box(
        46,
        26,
        30,
        mat("#36424c", 0.3),
        glass[0],
        9,
        glass[1],
        world,
      );
      gb.rotation.y = 0.75;
      gb.castShadow = false;
      const hb = box(
        80,
        40,
        20,
        mat("#eeece6", 0.8),
        hotel[0],
        13,
        hotel[1],
        world,
      );
      hb.rotation.y = 0.7;
      hb.castShadow = false;
      const wl = box(
        260,
        6,
        3,
        mat("#ebe9e3", 0.8),
        hotel[0] - 150,
        -1,
        hotel[1] + 40,
        world,
      );
      wl.rotation.y = 0.15;
      wl.castShadow = false;
    }

    // ---------- sky ----------
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(8000, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color("#7f9fc0") },
          bottom: { value: HAZE },
        },
        vertexShader:
          "varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader:
          "uniform vec3 top; uniform vec3 bottom; varying vec3 v; void main(){ float t = smoothstep(-0.01, 0.55, v.y); gl_FragColor = vec4(mix(bottom, top, t), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
      }),
    );
    world.add(sky);
  }

  // ---------- light ----------
  const ambient = new THREE.HemisphereLight("#e6eef5", "#bfae8e", 1.3);
  scene.add(ambient);
  const SUN_OFFSET = new THREE.Vector3(28, 26, 18);
  const sunLight = new THREE.DirectionalLight("#fff2dc", 2.6);
  sunLight.target.position.set(4, -1, -10);
  sunLight.position.copy(sunLight.target.position).add(SUN_OFFSET);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(4096, 4096);
  Object.assign(sunLight.shadow.camera, {
    left: -38,
    right: 38,
    top: 38,
    bottom: -38,
    near: 1,
    far: 140,
  });
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight, sunLight.target);
  const sunDistance = SUN_OFFSET.length();

  // ---------- soil moisture glows, centred on each trunk ----------
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = glowCanvas.height = 256;
  const glowContext = glowCanvas.getContext("2d");
  const glowFill = glowContext.createRadialGradient(128, 128, 0, 128, 128, 128);
  glowFill.addColorStop(0, "rgba(255,255,255,0.95)");
  glowFill.addColorStop(0.4, "rgba(255,255,255,0.6)");
  glowFill.addColorStop(0.75, "rgba(255,255,255,0.16)");
  glowFill.addColorStop(1, "rgba(255,255,255,0)");
  glowContext.fillStyle = glowFill;
  glowContext.fillRect(0, 0, 256, 256);
  const glowTexture = new THREE.CanvasTexture(glowCanvas);
  textures.push(glowTexture);
  const soilRings = treeSpots.map((spot) => {
    const glow = new THREE.PlaneGeometry(spot.glow * 2, spot.glow * 2, 28, 28);
    glow.rotateX(-Math.PI / 2);
    const points = glow.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const ground = spot.potted
        ? 0.005
        : height(spot.x + points.getX(i), spot.z + points.getZ(i));
      points.setY(i, ground + 0.05);
    }
    const ring = new THREE.Mesh(
      glow,
      new THREE.MeshBasicMaterial({
        map: glowTexture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    ring.position.set(spot.x, 0, spot.z);
    ring.visible = false;
    if (spot.potted) {
      const soil = new THREE.CircleGeometry(0.27, 32);
      soil.rotateX(-Math.PI / 2);
      const top = new THREE.Mesh(soil, ring.material);
      top.position.y = 0.48;
      ring.add(top);
    }
    scene.add(ring);
    return ring;
  });

  // ---------- label anchors, in the order of Home.jsx labels ----------
  const markerPositions = [
    [-3.8, 2.0, -2.7], // weather station array
    [(CAB_L[0] + CAB_R[0]) / 2, 2.45, (CAB_L[1] + CAB_R[1]) / 2], // between the two extractors
    [2.3, 0.95, -3.85], // water tank
    [CAM1.x, CAM1.h + 0.2, CAM1.z], // Camera 1 pole head
    [CAM2.x, height(CAM2.x, CAM2.z) + CAM2.h + 0.2, CAM2.z], // Camera 2 pole head
    ...treeSpots.map((spot) => [
      spot.x,
      (spot.potted ? 0 : height(spot.x, spot.z)) + spot.top,
      spot.z,
    ]),
  ];
  // Pixel offsets per label so they do not pile up.
  const offsets = plan
    ? [
        [-20, 75],
        [-110, -40],
        [130, 25],
        [110, 25],
        [-90, 0],
        [-5, -60],
        [110, -50],
        [-80, 0],
        [80, 0],
      ]
    : [
        [-110, -15],
        [-20, -20],
        [120, 10],
        [-90, 40],
        [0, -20],
        [-40, -30],
        [70, -40],
        [0, -20],
        [0, -20],
      ];

  let measuredBrightness = null;
  let sunEnabled = false;
  let liveSun = null,
    sunMode = "live",
    cycleHour = sunHour,
    lastSunTick = -1;
  let wind = { speed: 0, direction: null },
    windSpeed = 0;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const vector = new THREE.Vector3();
  let labelsVisible = false;
  let labelSizes = markerElements.map((element) => ({
    width: element?.offsetWidth || 120,
    height: element?.offsetHeight || 42,
  }));
  let frame;
  let disposed = false;
  let lastFrameTime = performance.now();
  const resize = () => {
    const { width, height: tall } = host.getBoundingClientRect();
    renderer.setSize(width, tall, false);
    const aspect = width / Math.max(1, tall);
    if (plan) {
      // Fit the whole block with a small margin.
      const halfHeight = Math.max(17, 17.5 / aspect);
      camera.left = -halfHeight * aspect;
      camera.right = halfHeight * aspect;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
    } else {
      camera.aspect = aspect;
      camera.zoom = Math.min(1, aspect * 1.15);
    }
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  function render() {
    if (disposed) return;
    controls.update();
    const now = performance.now();
    const delta = Math.min(0.1, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    const time = now / 1000;
    if (sunEnabled && sunMode === "running")
      cycleHour = (cycleHour + (delta * 24) / 90) % 24;
    const sun = sunEnabled
      ? sunMode === "live"
        ? liveSun
        : dayCycleSun(cycleHour)
      : null;
    if (sun) {
      // North is taken as -z, as in the earlier scene. The twin is not surveyed.
      const elevation = THREE.MathUtils.degToRad(sun.elevation);
      const azimuth = THREE.MathUtils.degToRad(sun.azimuth);
      const horizontal = Math.cos(elevation) * sunDistance;
      sunLight.position.set(
        sunLight.target.position.x + Math.sin(azimuth) * horizontal,
        sunLight.target.position.y + Math.sin(elevation) * sunDistance,
        sunLight.target.position.z - Math.cos(azimuth) * horizontal,
      );
      sunLight.color.set(sun.elevation < 15 ? "#ffb76b" : "#fff2dc");
    } else {
      sunLight.position.copy(sunLight.target.position).add(SUN_OFFSET);
      sunLight.color.set("#fff2dc");
    }
    const daylight = sun
      ? Math.max(0, Math.sin(THREE.MathUtils.degToRad(sun.elevation)))
      : 0.75;
    const brightness =
      sunMode === "live" ? (measuredBrightness ?? daylight) : daylight;
    const directBrightness = sun && sun.elevation <= 0 ? 0 : brightness;
    const lightingBlend = 1 - Math.exp(-delta * 2);
    // Sun off keeps the twin's own lighting.
    sunLight.intensity +=
      ((sunEnabled ? 2.9 * directBrightness : 2.6) - sunLight.intensity) *
      lightingBlend;
    ambient.intensity +=
      ((sunEnabled ? 0.65 + brightness * 0.7 : 1.3) - ambient.intensity) *
      lightingBlend;
    if (sunEnabled && sunMode !== "live" && Math.floor(time) !== lastSunTick) {
      lastSunTick = Math.floor(time);
      onSunTime(cycleHour);
    }
    windSpeed += (wind.speed - windSpeed) * (1 - Math.exp(-delta * 2));
    const bearing = THREE.MathUtils.degToRad((wind.direction ?? 0) + 180);
    swaying.forEach((crown, index) => {
      const sway = reducedMotion
        ? 0
        : Math.min(0.13, windSpeed * 0.002) *
          (0.65 +
            0.25 * Math.sin(time * (1 + windSpeed / 30) + index * 1.7) +
            0.1 * Math.sin(time * 2.3 + index));
      crown.rotation.z = -Math.sin(bearing) * sway;
      crown.rotation.x = -Math.cos(bearing) * sway;
    });
    renderer.render(scene, camera);
    const width = host.clientWidth,
      tall = host.clientHeight;
    markerPositions.forEach((position, index) => {
      const element = markerElements[index];
      if (!element || !labelsVisible) return;
      vector.set(...position).project(camera);
      const scale = Math.min(1, width / 900);
      const [offsetX, offsetY] =
        labelOffsets[index] ?? (focus ? [0, -6] : offsets[index]);
      const size = labelSizes[index] ?? { width: 120, height: 42 };
      const left = THREE.MathUtils.clamp(
        (vector.x * 0.5 + 0.5) * width + offsetX * scale - size.width / 2,
        8,
        Math.max(8, width - size.width - 8),
      );
      const top = THREE.MathUtils.clamp(
        (-vector.y * 0.5 + 0.5) * tall - size.height + offsetY * scale,
        8,
        Math.max(8, tall - size.height - 8),
      );
      element.style.transform = `translate(${left}px,${top}px)`;
      element.style.visibility =
        vector.z < 1 && Math.abs(vector.x) < 1.05 && Math.abs(vector.y) < 1.05
          ? "visible"
          : "hidden";
    });
    frame = requestAnimationFrame(render);
  }
  render();

  const clampDistance = (length) =>
    THREE.MathUtils.clamp(length, minDistance, maxDistance);
  return {
    setSunEnabled(enabled) {
      sunEnabled = enabled;
    },
    setWeather(nextWind, sun, brightness = null) {
      wind = nextWind;
      measuredBrightness = brightness;
      const elevation = sun?.attributes?.elevation;
      const azimuth = sun?.attributes?.azimuth;
      liveSun =
        sun &&
        !["unknown", "unavailable"].includes(sun.state) &&
        typeof elevation === "number" &&
        typeof azimuth === "number" &&
        Number.isFinite(elevation) &&
        Number.isFinite(azimuth)
          ? { elevation, azimuth }
          : null;
    },
    setSunMode(mode) {
      sunMode = mode;
      lastSunTick = -1;
    },
    setSoilRings(colors) {
      soilRings.forEach((ring, index) => {
        ring.visible = Boolean(colors?.[index]);
        if (ring.visible) ring.material.color.set(colors[index]);
      });
    },
    setRevolving(enabled) {
      controls.autoRotate = enabled && !plan;
      controls.autoRotateSpeed = 0.55;
    },
    setLabelsVisible(visible) {
      labelsVisible = visible;
      if (visible)
        labelSizes = markerElements.map((element) => ({
          width: element?.offsetWidth || 120,
          height: element?.offsetHeight || 42,
        }));
    },
    orbit(delta) {
      if (plan) return;
      camera.position
        .sub(controls.target)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), delta)
        .add(controls.target);
      controls.update();
    },
    zoom(factor) {
      if (plan) {
        camera.zoom = THREE.MathUtils.clamp(
          camera.zoom / factor,
          controls.minZoom,
          controls.maxZoom,
        );
        camera.updateProjectionMatrix();
        return;
      }
      const offset = camera.position.clone().sub(controls.target);
      offset.setLength(clampDistance(offset.length() * factor));
      camera.position.copy(controls.target).add(offset);
      controls.update();
    },
    reset() {
      camera.position.set(...startPosition);
      controls.target.set(...startTarget);
      if (plan) {
        camera.zoom = 1;
        camera.updateProjectionMatrix();
      }
      controls.update();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      const materials = new Set();
      scene.traverse((object) => {
        object.geometry?.dispose();
        if (object.isInstancedMesh) object.dispose();
        for (const m of [object.material].flat()) if (m) materials.add(m);
      });
      materials.forEach((m) => m.dispose());
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      shineTarget.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
