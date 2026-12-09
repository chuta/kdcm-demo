// End-to-end: warehouse receipt financing, March phase (D53, PRD v2 change 4).
// A receipt holder offers a receipt to one lender with consent; the lender approves and the lien is recorded;
// the pledged lot cannot be listed; a price fall alerts both; the lender consents to a sale or confirms repayment.
// Usage: node e2e/finance.e2e.mjs [--base http://localhost:3000] [--shots dir]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("--base", "http://localhost:3000");
const SHOTS = arg("--shots", null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("dialog", (d) => d.accept());
page.on("pageerror", (e) => console.error("  page error:", e.message));
const log = (m) => console.log(`  ✓ ${m}`);
const tid = (id) => page.getByTestId(id);
let n = 0;
const shot = async (name, full = true) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: full }); };
async function as(userId, path) {
  await Promise.all([page.waitForResponse((r) => r.url().endsWith("/api/session") && r.ok()), page.selectOption('[data-testid="user-picker"]', userId)]);
  await page.waitForLoadState("networkidle");
  if (path) await page.goto(BASE + path, { waitUntil: "networkidle" });
}
async function toast(kind, text) {
  await page.locator(`[data-testid="toast-${kind}"]`, { hasText: text }).last().waitFor({ timeout: 15000 });
  await page.waitForLoadState("networkidle");
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const cmd = (name, args = {}) => page.evaluate(([n, a]) => fetch("/api/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: n, args: a }) }).then((x) => x.json()), [name, args]);
const validUntil = new Date(Date.parse("2026-12-20T12:00:00Z")).toISOString();

try {
  await page.goto(BASE + "/start", { waitUntil: "networkidle" });
  must((await cmd("demo.reset")).ok, "Reset failed");

  // 1. David offers KD-0432 to Kilele. An expired inspection and a loan above the limit are refused.
  await as("u-david", "/financing");
  await tid("not-eligible-KD-0427").waitFor();
  must((await tid("not-eligible-KD-0427").innerText()).includes("not current"), "KD-0427's expired inspection is not shown as the reason");
  const form = tid("pledge-KD-0432");
  await form.locator('select[name="lenderId"]').selectOption("org-kilele");
  await form.locator('[name="principal"]').fill("7400");
  await form.locator('select[name="consent"]').selectOption("yes");
  await form.locator('[data-testid$="-submit"]').click();
  await toast("error", "At most US$7,300.8");
  await form.locator('[name="principal"]').fill("7000");
  await form.locator('[data-testid$="-submit"]').click();
  await toast("ok", "Request sent");
  await shot("borrower-request");
  log("David offers KD-0432 to Kilele for US$7,000 with consent; US$7,400 (above 60% of US$12,168) and the expired KD-0427 are refused");

  // 2. Another lender sees nothing, but its receipt check shows the status without naming anyone.
  await as("u-otieno", "/lender");
  must(!(await page.content()).includes("KD-0432") && !(await page.content()).includes("KD-0431"), "Ziwa can see another lender's pledges");
  await page.locator("#check-ref").fill("WR-KE-2026-000432");
  await tid("receipt-check-submit").click();
  await tid("check-pledged").filter({ hasText: "offered for pledge" }).waitFor();
  await page.locator("#check-ref").fill("wr-ke-2026-000431");
  await tid("receipt-check-submit").click();
  await tid("check-pledged").filter({ hasText: "Already pledged" }).waitFor();
  must(!(await tid("check-result").innerText()).includes("Ngare"), "The receipt check names the holder");
  await shot("receipt-check");
  log("Ziwa Microfinance sees no pledges of Kilele's; its receipt check confirms 000431 is pledged without naming the holder");

  // 3. Kilele approves: the lien is recorded and the lot cannot be listed.
  await as("u-wanjiru", "/lender");
  const req = tid("approve-PL-2026-000002");
  await req.locator('[name="termsRef"]').fill("KAF/WRF/2026/0201");
  await req.locator('[data-testid$="-submit"]').click();
  await toast("ok", "lien is recorded");
  await tid("lender-pledges").filter({ hasText: "(2)" }).waitFor();
  await as("u-david", "/financing");
  await page.locator("tr", { hasText: "WR-KE-2026-000432" }).getByText("Pledged").first().waitFor();
  const refused = await cmd("listing.create", { lotId: "KD-0432", contractId: "KDCM-COF-ARA-SPOT", bags: 40, reservePrice: 330, validUntil });
  must(!refused.ok && /pledged to Kilele/.test(refused.error), `A pledged lot was listed: ${JSON.stringify(refused)}`);
  log("Kilele approves; KD-0432 is pledged and David cannot list it");

  // 4. The exchange publishes a lower AA price: the pledge goes on value alert, and both are told.
  await as("u-ops", "/admin/financing");
  await tid("price-AA").locator('[name="price"]').fill("220");
  await tid("price-AA-submit").click();
  await toast("ok", "Collateral price for AA saved");
  await tid("revalue").click();
  await toast("ok", "Pledges revalued");
  await page.locator("tr", { hasText: "PL-2026-000002" }).getByText("Alert").first().waitFor();
  await shot("admin-alert");
  await as("u-david", "/inbox");
  await tid("msg-pledge.alert").first().waitFor();
  await as("u-wanjiru", "/lender");
  await page.getByText("top up or repay by").first().waitFor();
  log("at US$220 a bag the AA collateral is worth US$7,920 against US$7,000 due (88%): borrower and lender are alerted");

  // 5. Kilele consents to Ngare selling KD-0431; Faith can now list it.
  await tid("consent-PL-2026-000001").click();
  await toast("ok", "Sale consented");
  await as("u-faith", "/financing");
  await page.getByText("The lender consents to a sale").first().waitFor();
  const listed = await cmd("listing.create", { lotId: "KD-0431", contractId: "KDCM-COF-ARA-SPOT", bags: 60, reservePrice: 300, validUntil });
  must(listed.ok, `Faith could not list KD-0431 after consent: ${listed.error}`);
  log("Kilele consents to a sale of KD-0431; Ngare lists it (the lender is paid first at settlement)");

  // 6. David repays Kilele in cash; Kilele confirms and the lien is released.
  await as("u-wanjiru", "/lender");
  await tid("repaid-PL-2026-000002").click();
  await toast("ok", "lien released");
  await as("u-david", "/financing");
  await page.locator("tr", { hasText: "PL-2026-000002" }).getByText("Repaid").waitFor();
  await page.locator("tr", { hasText: "WR-KE-2026-000432" }).getByText("Issued").waitFor();
  await shot("repaid");
  log("Kilele confirms repayment; KD-0432's receipt is free again");

  console.log("\nPASS: financing");
} catch (e) {
  console.error("FAIL:", e.message);
  await shot("failure");
  process.exitCode = 1;
} finally {
  await browser.close();
}
