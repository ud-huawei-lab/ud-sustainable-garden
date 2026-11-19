// Pitch preview only. No smart plug is installed, so per-device power must
// stay behind the Sample data switch. It never reaches `entities` or the
// assistant. `entity` is the slot for the real smart plug reading once it exists.
const HOUR = 3600000;
const DUBAI_OFFSET = 4 * HOUR;

// Hours in Dubai time. The extractor schedule and the two ratings match the
// step in the real site load (about 325 W to 700 W), but which device draws
// what is sample. Extractor ratings are still a question for people on site.
export const sampleDevices = [
  {
    id: "extractorA",
    name: "Extractor A",
    watts: 185,
    runs: [
      [0, 12.25],
      [23 + 10 / 60, 24],
    ],
    device: "Smart plug",
    entity: null,
  },
  {
    id: "extractorB",
    name: "Extractor B",
    watts: 190,
    runs: [
      [0, 12.25],
      [23 + 10 / 60, 24],
    ],
    device: "Smart plug",
    entity: null,
  },
  {
    id: "pump",
    name: "Pump",
    watts: 120,
    runs: [[6, 6.2]],
    device: "Smart plug",
    entity: null,
  },
];

const hourOf = (time) => (((time + DUBAI_OFFSET) % 86400000) / HOUR + 24) % 24;
const running = (device, hour) =>
  device.runs.some(([from, to]) => hour >= from && hour < to);

// Per-device split of a site load at a moment. Returns null unless the Sample
// data switch is on, so nothing is computed for the real view. Always-on is
// what is left of the site load after the sample devices.
export function sampleBreakdown(enabled, siteWatts, time) {
  if (enabled !== true || siteWatts == null || !Number.isFinite(time))
    return null;
  const hour = hourOf(time);
  // Each running device takes its rating, capped by what the site used, so
  // the sample parts always add up to the measured total.
  let left = Math.max(0, Math.round(siteWatts));
  const devices = sampleDevices.map((device) => {
    const watts = running(device, hour) ? Math.min(device.watts, left) : 0;
    left -= watts;
    return {
      id: device.id,
      name: device.name,
      watts,
      device: device.device,
      entity: device.entity,
    };
  });
  return [
    ...devices,
    {
      id: "alwaysOn",
      name: "Always-on",
      watts: left,
      device: "Smart plug",
      entity: null,
    },
  ];
}
