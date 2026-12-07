// End-to-end: a new commodity (maize) added through configuration only, then live on the board (D48).
// Usage: node e2e/commodity.e2e.mjs [--base http://localhost:3000] [--shots dir]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("--base", "http://localhost:3000");
const SHOTS = arg("--shots", null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
page.on("dialog", (d) => d.accept());
page.on("pageerror", (e) => console.error("  page error:", e.message));
const log = (m) => console.log(`  ✓ ${m}`);
const tid = (id) => page.getByTestId(id);
let n = 0;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: true }); };
async function as(userId, path) {
  await Promise.all([page.waitForResponse((r) => r.url().endsWith("/api/session") && r.ok()), page.selectOption('[data-testid="user-picker"]', userId)]);
  await page.waitForLoadState("networkidle");
  if (path) await page.goto(BASE + path, { waitUntil: "networkidle" });
}
async function toast(kind, text) {
  await page.locator(`[data-testid="toast-${kind}"]`, { hasText: text }).last().waitFor({ timeout: 15000 });
  await page.waitForLoadState("networkidle");
}

try {
  await page.goto(BASE + "/start", { waitUntil: "networkidle" });
  const r = await page.evaluate(() => fetch("/api/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "demo.reset" }) }).then((x) => x.json()));
  if (!r.ok) throw new Error("Reset failed");
  await page.reload({ waitUntil: "networkidle" });

  // Before: no maize on the board.
  await page.goto(BASE + "/market", { waitUntil: "networkidle" });
  if (await tid("symbol-MZW-G1-NBO").count()) throw new Error("Maize on the board before it was added");

  // Admin: prefill maize, walk the steps, create.
  await as("u-ops", "/admin/config");
  await tid("commodity-wizard").waitFor();
  await tid("commodity-prefill").click();
  await tid("commodity-prefilled").waitFor();
  if ((await tid("cm-name").inputValue()) !== "Maize") throw new Error("Prefill did not fill the commodity name");
  for (let i = 0; i < 5; i++) await tid("commodity-continue").click();
  await tid("commodity-review").getByText("MZW-G1-NBO").waitFor();
  await shot("review");
  await tid("commodity-create").click();
  await toast("ok", "Maize configured");
  await tid("commodity-created").waitFor();
  await page.getByText("Maize", { exact: false }).first().waitFor();
  log("admin prefilled maize and created it: commodity, grades, ranges, scheme and draft contract");

  // Creating it twice is refused.
  await page.reload({ waitUntil: "networkidle" });
  await tid("commodity-prefill").click();
  for (let i = 0; i < 5; i++) await tid("commodity-continue").click();
  await tid("commodity-create").click();
  await toast("error", "already configured");
  log("a second maize is refused");

  // Contract: submit and approve (simulated CMA).
  await page.goto(BASE + "/admin/contracts", { waitUntil: "networkidle" });
  await page.getByText("not yet approved, not open for trading").waitFor();
  await tid("submit-KDCM-MAI-MZW-SPOT").click(); await toast("ok", "submitted");
  await tid("approve-KDCM-MAI-MZW-SPOT").click(); await toast("ok", "open for trading");
  await shot("contract");
  log("the maize contract was submitted to and approved by the CMA (simulated)");

  // Board: maize symbols, no trades yet.
  await page.goto(BASE + "/market", { waitUntil: "networkidle" });
  for (const g of ["G1", "G2", "G3"]) await tid(`symbol-MZW-${g}-NBO`).waitFor();
  await tid("market-board").getByText("Maize · White maize").first().waitFor();
  await shot("board");
  log("MZW-G1/G2/G3-NBO are on the market board");

  // A cooperative delivers maize; the warehouse applies maize's 13.5% moisture limit.
  await as("u-achieng", "/cooperative");
  await tid("delivery-form").waitFor();
  const lotId = await tid("delivery-lot").inputValue();
  await tid("delivery-product").selectOption({ label: "Maize · White maize" });
  await tid("delivery-grade").selectOption("Grade 1");
  await tid("delivery-bags").fill("200");
  await tid("delivery-factory").fill("Kitale collection centre");
  await tid("delivery-submit").click(); await toast("ok", "delivered");
  log(`the cooperative delivered maize lot ${lotId}`);

  await as("u-samuel", "/warehouse");
  const intake = tid(`intake-${lotId}`);
  await intake.waitFor();
  if ((await intake.locator('[name="netKg"]').inputValue()) !== "18000") throw new Error("Net weight default should use 90 kg per bag");
  await intake.locator('[name="moisturePct"]').fill("14.5");
  await intake.locator('[name="location"]').fill("Bay M-01");
  await tid(`intake-${lotId}-submit`).click(); await toast("error", "outside the allowed range 0–13.5%");
  await intake.locator('[name="moisturePct"]').fill("13");
  await tid(`intake-${lotId}-submit`).click(); await toast("ok", "received");
  await shot("intake");
  log("intake at 14.5% moisture was refused against maize's range; 13% was accepted");

  // Lot page reads as maize, with no coffee-only fields.
  await page.goto(BASE + `/lots/${lotId}`, { waitUntil: "networkidle" });
  await page.getByText("Maize · White maize").first().waitFor();
  if (await page.getByText("Cup score").count()) throw new Error("Maize lot shows a cup score");
  log("the maize lot page shows maize, its unit, and no cup score");

  console.log("PASS: commodity onboarding");
} catch (e) {
  console.error("FAIL:", e.message);
  await page.screenshot({ path: "e2e-commodity-failure.png", fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
