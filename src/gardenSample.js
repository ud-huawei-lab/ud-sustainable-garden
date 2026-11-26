// Pitch preview only. Nothing on site measures these yet, so the values must
// stay behind the Sample data switch. They never reach `entities` or the
// assistant. Each `entity` is the slot for the real reading once a device exists.
export function sampleGarden(enabled) {
  if (!enabled) return null;
  return {
    extractors: [
      {
        id: "a",
        name: "Extractor A",
        litresToday: 4.1,
        device: "Flow meter",
        entity: null,
      },
      {
        id: "b",
        name: "Extractor B",
        litresToday: 3.7,
        device: "Flow meter",
        entity: null,
      },
    ],
    tank: {
      percent: 64,
      litres: 128,
      capacity: 200,
      device: "Tank level sensor",
      entity: null,
    },
    battery: {
      percent: 72,
      charging: true,
      device: "Battery monitor",
      entity: null,
    },
    solar: {
      kilowatts: 2.36,
      device: "Solar inverter reading (not allowlisted)",
      entity: null,
    },
  };
}
