// End-to-end: sealed reserve prices (D50, PRD v2 change 1).
// A buyer never sees a reserve; a bid below it is accepted silently; the lot closes as "Not sold";
// the seller sees the gap and can change the reserve once the sale is over.
// Usage: node e2e/reserve.e2e.mjs [--base http://localhost:3000] [--shots dir]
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
const RESERVE = "US$290"; // KD-0413's sealed reserve in the seed

try {
  await page.goto(BASE + "/start", { waitUntil: "networkidle" });
  const r = await page.evaluate(() => fetch("/api/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "demo.reset" }) }).then((x) => x.json()));
  if (!r.ok) throw new Error("Reset failed");

  // 0. No user chosen (a link opened cold): a public visitor, never the administrator.
  await page.goto(BASE + "/lots/KD-0413", { waitUntil: "networkidle" });
  await tid("reserve-sealed").waitFor();
  must((await tid("reserve-visible").count()) === 0 && !(await page.content()).includes(RESERVE), "A visitor with no user chosen can see the reserve");
  must((await page.locator('[data-testid="user-picker"]').first().inputValue()) === "", "The picker shows a user although none was chosen");
  await page.goto(BASE + "/reconciliation", { waitUntil: "networkidle" });
  await page.getByText("Reconciliation is restricted").waitFor();
  await page.goto(BASE + "/admin", { waitUntil: "networkidle" });
  must(!(await page.content()).includes(RESERVE), "A visitor sees reserves on the admin workspace");
  await page.getByText("read-only").first().waitFor();
  const refusedCmd = await page.evaluate(() => fetch("/api/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "listing.setReserve", args: {} }) }).then((x) => x.json()));
  must(!refusedCmd.ok && /Choose a demo user/.test(refusedCmd.error), "A visitor's command was not refused");
  log("with no user chosen, the lot page keeps the reserve sealed, restricted screens stay closed, and commands are refused");

  // 1. The buyer's catalogue has no reserve column or filter.
  await as("u-daniel", "/buyer");
  const html = await page.content();
  must(!/Reserve \(US\$/.test(html) && !/Max reserve/.test(html), "The buyer's catalogue still shows reserves");
  await page.getByText("Today's limits (US$/bag)").first().waitFor();
  log("the buyer's catalogue shows today's price limits, with no reserve column or filter");

  // 2. The lot page says the reserve is sealed, and a bid below it is accepted without a message.
  await page.goto(BASE + "/lots/KD-0413", { waitUntil: "networkidle" });
  await tid("reserve-sealed").waitFor();
  must((await tid("reserve-visible").count()) === 0, "The buyer can see the reserve");
  must(!(await page.content()).includes(RESERVE), "The reserve value is in the buyer's page");
  await tid("bid").locator('[name="price"]').fill("285");
  await tid("bid").locator('[name="bags"]').fill("20");
  await tid("bid-submit").click();
  await toast("ok", "Bid accepted");
  await shot("buyer-lot");
  log("a bid of US$285, below the sealed reserve, is accepted like any other bid");

  // 3. Exports are for the exchange only.
  const status = await page.evaluate(() => fetch("/api/export/audit").then((x) => x.status));
  must(status === 403, `A buyer downloaded the audit export (status ${status})`);
  log("a buyer cannot download exports, which carry reserves");

  // 4. The seller sees its own reserve.
  await as("u-peter", "/lots/KD-0413");
  await tid("reserve-visible").getByText("US$290 per bag").waitFor();
  log("the seller sees its reserve of US$290");

  // 5. The exchange closes Sale 49.
  await as("u-ops", "/admin");
  await tid("close-KDCM-COF-ARA-SPOT").click();
  await toast("ok", "Sale 49 closed");
  log("the exchange closes Sale 49 and runs the auction");

  // 6. The buyer sees "Not sold" and nothing else.
  await as("u-daniel", "/lots/KD-0413");
  const res = await tid("sale-results").innerText();
  must(/Not sold/.test(res), "The buyer does not see Not sold");
  must(!/Best bid|Reserve|below/i.test(res) && !res.includes("290"), `The buyer's result reveals the reserve: ${res}`);
  must(!(await page.content()).includes(RESERVE), "The reserve value is in the buyer's page after the sale");
  await shot("buyer-not-sold");
  log("the buyer sees only \"Not sold\"");

  // 7. Public market data: no price for an unsold lot.
  await page.goto(BASE + "/market", { waitUntil: "networkidle" });
  const pub = await tid("public-sale-results").innerText();
  must(/KD-0413\s+AB\s+Not sold/.test(pub), `Market data does not list KD-0413 as not sold: ${pub.slice(0, 200)}`);
  must(!(await page.content()).includes(RESERVE), "Market data shows the reserve");
  log("public market data lists KD-0413 as \"Not sold\" with no price");

  // 8. The seller sees the gap, then changes the reserve now the sale is over.
  await as("u-peter", "/cooperative");
  await tid("coop-sale-results").getByText("US$5 below").waitFor();
  await shot("seller-results");
  log("the seller sees the best bid was US$5 below its reserve");
  await page.goto(BASE + "/lots/KD-0413", { waitUntil: "networkidle" });
  await tid("reserve").locator('[name="reservePrice"]').fill("285");
  await tid("reserve-submit").click();
  await toast("ok", "Reserve changed");
  await tid("reserve-visible").getByText("US$285 per bag").waitFor();
  log("the seller lowers the reserve to US$285 for the next sale");

  await as("u-daniel", "/lots/KD-0413");
  must(!(await page.content()).includes("US$285 per bag"), "The buyer sees the new reserve");
  log("the buyer still sees no reserve");

  console.log("\nPASS: sealed reserves");
} catch (e) {
  console.error("\nFAIL:", e.message);
  await page.screenshot({ path: "e2e-reserve-failure.png", fullPage: true });
  process.exitCode = 1;
} finally {
  await browser.close();
}
