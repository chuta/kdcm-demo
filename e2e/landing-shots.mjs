// Captures the product images used on the landing page (public/landing/*.png).
// Run against a server *after* `npm run e2e`, so KD-0412 is traded and settled:
//   node e2e/landing-shots.mjs [--base http://localhost:3000]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("--base", "http://localhost:3000");
const OUT = "public/landing";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
const as = (userId) => page.evaluate((u) => fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: u }) }), userId);

await page.goto(BASE + "/start", { waitUntil: "networkidle" });
// Hide the demo chrome so each image shows only the product screen.
const hideChrome = () => page.addStyleTag({ content: "body > [data-testid=demo-banner], body > header, body > footer { display: none !important; }" });
// The browser test ends with the kill switch, which halts every session: resume them first.
await as("u-ops");
await page.goto(BASE + "/admin", { waitUntil: "networkidle" });
for (const b of await page.locator('[data-testid^="resume-"]').all()) { await b.click(); await page.waitForLoadState("networkidle"); }
const shots = [
  ["u-grace", "/cooperative", "cooperative"],
  ["u-ops", "/market", "market"],
  ["u-ops", "/lots/KD-0412", "lot"],
  ["u-ops", "/lots/KD-0412/trace", "trace"],
];
for (const [user, path, name] of shots) {
  await as(user);
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  await hideChrome();
  await page.screenshot({ path: `${OUT}/${name}.png`, clip: { x: 0, y: 0, width: 1280, height: 760 } });
  console.log(`  ✓ ${OUT}/${name}.png`);
}
await browser.close();
