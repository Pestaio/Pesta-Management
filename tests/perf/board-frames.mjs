// Frame budget check for Board Town. Run against a production build:
//   WORLD_DEV_PAGES=1 npm run build && WORLD_DEV_PAGES=1 npx next start -p 3200
//   node tests/perf/board-frames.mjs http://localhost:3200
// Uses the 760 building test town until the 25K demo data is in; then point it at a real town.
// CPU is slowed 4x to stand in for a mid-range phone.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const base = process.argv[2] ?? "http://localhost:3200";
const path = process.argv[3] ?? "/world/dev/layout-test?n=760";
const BUDGET_P95_MS = 1000 / 60 + 4; // allow a little jitter over 16.7 ms
const RUNS = [
  { name: "mid zoom", presses: 3 },
  { name: "near zoom", presses: 6 },
  // No dragging: the cars drive and the lights change, nothing else moves.
  { name: "near zoom, cars driving", presses: 6, still: true },
];

const browser = await chromium.launch();
let failed = false;
for (const run of RUNS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const cdp = await page.context().newCDPSession(page);
  const failedScripts = [];
  page.on("response", (r) => r.url().endsWith(".js") && r.status() >= 400 && failedScripts.push(r.url()));
  await page.goto(base + path, { waitUntil: "networkidle" });
  if (failedScripts.length) throw new Error(`Scripts failed to load, the board is not running: ${failedScripts.join(", ")}`);
  const stage = page.locator(".wb-stage");
  const camera = () => page.evaluate(() => document.querySelector(".wb-svg > g")?.getAttribute("transform") ?? "");
  const before = await camera();
  await stage.focus();
  for (let i = 0; i < run.presses; i++) await page.keyboard.press("+");
  await page.waitForTimeout(500);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.evaluate(() => {
    window.__frames = [];
    const tick = (t) => {
      window.__frames.push(t);
      if (window.__frames.length < 100000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  if (run.still) {
    const moved = () => page.evaluate(() => [...document.querySelectorAll(".wc-layer > use")].filter((g) => g.getAttribute("visibility") !== "hidden").map((g) => g.getAttribute("transform")).join());
    const a = await moved();
    await page.waitForTimeout(2000);
    if (a === (await moved())) throw new Error("No car moved: the street life is not running, so frame times mean nothing.");
  } else {
  // Drag around for about two seconds.
  await page.mouse.move(200, 500);
  await page.mouse.down();
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 4;
    await page.mouse.move(200 + Math.cos(a) * 120, 500 + Math.sin(a) * 160);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  // A pass only counts if the board really moved.
  if ((await camera()) === before) throw new Error("The camera did not move: the board is not interactive, so frame times mean nothing.");
  }
  const frames = await page.evaluate(() => window.__frames);
  const gaps = frames.slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b);
  const p = (q) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))];
  const p95 = p(0.95);
  const slow = gaps.filter((g) => g > 1000 / 30).length;
  const ok = p95 <= BUDGET_P95_MS;
  failed ||= !ok;
  console.log(`${run.name}: ${gaps.length} frames, median ${p(0.5).toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, frames over 33 ms: ${slow}  ${ok ? "PASS" : "FAIL"}`);
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
