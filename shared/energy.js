import { ENERGY_ENTITIES } from "./catalog.js";

// The inverter reports capacity in Ah only. 51.2 V is the usual nominal voltage
// of a 16-cell LiFePO4 pack; it is an assumption, not a reading.
export const BATTERY_NOMINAL_VOLTS = 51.2;
const HOUR = 3600000;
const DUBAI_OFFSET = 4 * HOUR;

const value = (entities, id) => {
  const state = entities?.[id]?.state;
  if (state == null || String(state).trim() === "") return null;
  const number = Number(state);
  return Number.isFinite(number) ? number : null;
};

export const batteryKwh = (ampHours) =>
  ampHours == null || ampHours <= 0
    ? null
    : (ampHours * BATTERY_NOMINAL_VOLTS) / 1000;

// "2026/11/19 13:48:30" in Dubai time, as the integration writes it.
export function inverterTime(text) {
  const match =
    /^(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
      String(text ?? "").trim(),
    );
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match.map((part) => Number(part || 0));
  return Date.UTC(y, mo - 1, d, h, mi, s) - DUBAI_OFFSET;
}

// When the inverter's cloud link drops, the integration writes zero for power
// and a 0 % battery at the same moment. A site that runs cameras around the
// clock cannot use 0 W, and the battery cannot be empty while it reports, so
// that combination is no reading at all.
export const isInverterGlitch = (load, soc) => load === 0 && soc === 0;

// Live inverter values. charge is positive while the battery charges.
export function inverterNow(entities) {
  const solar = value(entities, ENERGY_ENTITIES.solar);
  const load = value(entities, ENERGY_ENTITIES.load);
  const battery = value(entities, ENERGY_ENTITIES.battery);
  const soc = value(entities, ENERGY_ENTITIES.soc);
  const glitch = isInverterGlitch(load, soc);
  const known = (reading) => (glitch ? null : reading);
  return {
    solar: known(solar),
    load: known(load),
    charge: known(battery == null ? null : -battery),
    soc: known(soc),
    grid: value(entities, ENERGY_ENTITIES.grid),
    capacityKwh: batteryKwh(value(entities, ENERGY_ENTITIES.capacity)),
    solarToday: value(entities, ENERGY_ENTITIES.solarToday),
    usedToday: value(entities, ENERGY_ENTITIES.usedToday),
    chargedToday: value(entities, ENERGY_ENTITIES.chargedToday),
    dischargedToday: value(entities, ENERGY_ENTITIES.dischargedToday),
    updatedAt: inverterTime(entities?.[ENERGY_ENTITIES.updated]?.state),
    glitch,
  };
}

// Below this the battery is treated as idle, since the reading wanders by a
// few tens of watts when the pack is full.
export const IDLE_WATTS = 30;

// Each link carries one measured number: the battery link is the battery
// reading, and solar to site is either the whole site load (battery charging)
// or the whole solar output (battery discharging or idle).
export function flowLinks({ solar, load, charge }) {
  const charging = charge != null && charge > IDLE_WATTS;
  const discharging = charge != null && charge < -IDLE_WATTS;
  return {
    solarToSite:
      solar == null
        ? null
        : charging
          ? load == null
            ? null
            : Math.min(solar, load)
          : solar,
    solarToBattery: charging ? charge : 0,
    batteryToSite: discharging ? -charge : 0,
    batteryState:
      charge == null
        ? null
        : charging
          ? "charging"
          : discharging
            ? "discharging"
            : "idle",
  };
}
