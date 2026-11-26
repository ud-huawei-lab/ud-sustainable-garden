import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

test("multi-day chart ticks fall on Dubai midnight, one per day when they fit", async (t) => {
  const vite = await createServer({
    configFile: false,
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
  t.after(() => vite.close());
  const { dayTicks } = await vite.ssrLoadModule("/src/History.jsx");
  const DAY = 86400000;
  const start = Date.UTC(2026, 10, 13, 0, 0); // 04:00 Dubai
  const week = dayTicks(start, start + 7 * DAY, 8);
  assert.equal(week.length, 7);
  for (const tick of week) assert.equal((tick + 4 * 3600000) % DAY, 0);
  const month = dayTicks(start, start + 30 * DAY, 8);
  assert.ok(month.length <= 8 && month.length >= 4);
});
