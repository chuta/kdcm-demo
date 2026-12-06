// End-to-end: the run of show through the real screens, from reset to settled.
// Usage: node e2e/hero.e2e.mjs [--base http://localhost:3000] [--record] [--shots dir]
//   --record  slows down and saves a video (the backup recording) to e2e/recordings/
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // works with a global or local install
import { mkdirSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("--base", "http://localhost:3000");
const RECORD = process.argv.includes("--record");
const SHOTS = arg("--shots", null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ slowMo: RECORD ? 350 : 0 });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  ...(RECORD ? { recordVideo: { dir: "e2e/recordings", size: { width: 1280, height: 720 } } } : {}),
});
const page = await context.newPage();
page.on("dialog", (d) => d.accept());
page.on("pageerror", (e) => console.error("  page error:", e.message));
let step = 0;
const log = (m) => console.log(`  ✓ ${m}`);
const shot = async (name) => { await pause(2500); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++step).padStart(2, "0")}-${name}.png`, fullPage: false }); };
const pause = (ms) => (RECORD ? page.waitForTimeout(ms) : Promise.resolve());

async function as(userId, path) {
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/session") && r.ok()),
    page.selectOption('[data-testid="user-picker"]', userId),
  ]);
  await page.waitForLoadState("networkidle");
  await pause(900);
  if (path) await page.goto(BASE + path, { waitUntil: "networkidle" });
}
async function toast(kind, text) {
  const t = page.locator(`[data-testid="toast-${kind}"]`, { hasText: text }).last();
  await t.waitFor({ timeout: 15000 });
  await page.waitForLoadState("networkidle");
  await pause(1600); // in --record mode, hold so the result can be read
}
const click = (id) => page.getByTestId(id).click();
const expectText = async (text) => page.getByText(text, { exact: false }).first().waitFor({ timeout: 10000 });

try {
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.getByTestId("demo-banner").waitFor();
  await page.getByTestId("market-status").first().waitFor();
  await page.getByTestId("ticker").first().waitFor();
  await shot("landing");
  await click("access-kdcm");
  await page.getByTestId("preloader").waitFor();
  if (!RECORD) await page.keyboard.press("Escape"); // any key skips the intro; the recording plays it in full
  await page.getByTestId("preloader").waitFor({ state: "detached", timeout: 8000 });
  await page.waitForURL("**/start");
  log("Access KDCM plays the intro, then opens the demo");
  const r = await page.evaluate(() => fetch("/api/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "demo.reset" }) }).then((x) => x.json()));
  if (!r.ok || r.result.ms > 5000) throw new Error("Reset failed or slower than 5 s");
  log(`reset in ${r.result.ms} ms`);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByTestId("demo-banner").waitFor();
  await shot("home");

  // 2. Admin approves Nyeri, rejects Sunrise.
  await as("u-ops", "/admin");
  await click("approve-org-nyeri"); await toast("ok", "approved");
  await click("reject-org-sunrise"); await page.getByTestId("reject-org-sunrise-input").fill("Identity check referred: directors not verified");
  await click("reject-org-sunrise-submit"); await toast("ok", "rejected");
  await shot("admin-participants");
  log("admin approved Nyeri and rejected Sunrise");

  // 3. Warehouse receives KD-0412.
  await as("u-samuel", "/warehouse");
  const intake = page.getByTestId("intake-KD-0412");
  await intake.locator('[name="netKg"]').fill("2004");
  await intake.locator('[name="moisturePct"]').fill("10.8");
  await intake.locator('[name="location"]').fill("Bay B-07");
  await click("intake-KD-0412-submit"); await toast("ok", "received");
  await click("sendcert-KD-0412"); await toast("ok", "sent for certification");
  await shot("warehouse");
  log("warehouse received KD-0412 and sent it for certification");

  // 4. Certification officer: two schemes with different fields; approve; add a scheme.
  await as("u-joyce", "/certification");
  const cf = page.getByTestId("certform-KD-0412");
  await page.getByTestId("certform-KD-0412-scheme").selectOption("sch-kdcm-quality");
  for (const [k, v] of Object.entries({ moisture_pct: "10.8", screen_size: "18", defect_count: "4", cup_score: "87", liquorer: "J. Mwangi", tasting_notes: "Blackcurrant, grapefruit, winey" })) {
    await cf.locator(`[name="${k}"]`).fill(v);
  }
  await cf.locator('[name="__evidence"]').fill("Cupping sheet");
  await click("certform-KD-0412-submit"); await toast("ok", "KDCM quality inspection results recorded");
  await page.getByTestId("certform-KD-0412-scheme").selectOption("sch-rainforest-alliance");
  await cf.locator('[name="certificate_number"]').fill("RA-KE-0457-26");
  await cf.locator('[name="certificate_holder"]').fill("Nyeri Highlands Coffee Cooperative");
  await cf.locator('[name="expiry_date"]').fill("2027-06-30");
  await click("certform-KD-0412-submit"); await toast("ok", "Rainforest Alliance results recorded");
  await click("certapprove-KD-0412-sch-kdcm-quality"); await toast("ok", "KDCM quality inspection approved");
  await click("certapprove-KD-0412-sch-rainforest-alliance"); await toast("ok", "Rainforest Alliance approved");
  await shot("certification");
  await page.getByTestId("scheme-name").fill("4C Coffee");
  await page.getByPlaceholder("e.g. 4C Services (simulated)").fill("4C Services (simulated)");
  await page.getByTestId("scheme-field-0").fill("4C member ID");
  await click("scheme-builder-submit"); await toast("ok", "No code change was needed");
  log("certified KD-0412 and added the 4C scheme live");

  // 5. Warehouse issues the receipt.
  await as("u-samuel", "/warehouse");
  await click("receipt-KD-0412"); await toast("ok", "Receipt issued");
  log("receipt issued (simulated registry)");

  // 6. Admin versions the Arabica contract.
  await as("u-ops", "/admin/contracts");
  const ed = page.getByTestId("contract-editor-KDCM-COF-ARA-SPOT");
  await ed.getByTestId("contract-centers").fill("Karibu Warehousing and Dry Mill, Nairobi\nMombasa");
  await ed.getByTestId("contract-save").click(); await toast("ok", "draft version");
  await click("submit-KDCM-COF-ARA-SPOT"); await toast("ok", "submitted to the CMA");
  await click("approve-KDCM-COF-ARA-SPOT"); await toast("ok", "v2 approved");
  await shot("contracts");
  log("contract v2 approved; v1 superseded");

  // 7. Cooperative lists; admin publishes.
  await as("u-grace", "/cooperative");
  await page.getByTestId("list-KD-0412").locator('[name="reservePrice"]').fill("320");
  await click("list-KD-0412-submit"); await toast("ok", "submitted for listing approval");
  await as("u-ops", "/admin");
  await click("publish-KD-0412"); await toast("ok", "published");
  log("KD-0412 listed at US$320 and published");

  // 8. Broker and buyers bid; one refusal; admin closes Sale 49.
  await as("u-brian", "/lots/KD-0412");
  await click("ack-org-mombasa"); await toast("ok", "Risk disclosure acknowledged");
  const bid = page.getByTestId("bid");
  await bid.locator('[name="clientId"]').selectOption("org-mombasa");
  await bid.locator('[name="price"]').fill("330.5");
  await click("bid-submit"); await toast("error", "Price must be a multiple of US$1.");
  await shot("refused-bid");
  await bid.locator('[name="price"]').fill("400");
  await click("bid-submit"); await toast("error", "outside today's price limits of US$305 to US$371");
  await shot("refused-price-limit");
  await bid.locator('[name="price"]').fill("330");
  await click("bid-submit"); await toast("ok", "Bid accepted");
  await as("u-daniel", "/lots/KD-0412");
  await page.getByTestId("bid").locator('[name="price"]').fill("335");
  await click("bid-submit"); await toast("ok", "Bid accepted");
  await shot("order-book");
  await as("u-ops", "/admin");
  await click("close-KDCM-COF-ARA-SPOT"); await toast("ok", "Sale 49 closed");
  log("Sale 49 cleared");

  // 9. Settlement.
  await as("u-esther", "/bank");
  await click("pay-KD-0412"); await toast("ok", "Payment confirmed");
  await as("u-samuel", "/warehouse");
  await click("release-KD-0412"); await toast("ok", "Release confirmed");
  await as("u-grace", "/cooperative");
  await expectText("KES 1,723,241.34");
  await shot("payout");
  log("settled; cooperative paid KES 1,723,241.34");

  // 10. Compliance.
  await as("u-comp", "/compliance");
  await page.locator('[data-testid^="review-"]').first().click();
  await page.locator('[data-testid^="review-"][data-testid$="-input"]').fill("Broker error; no intent. Broker reminded of self-trade rules.");
  await page.locator('[data-testid^="review-"][data-testid$="-submit"]').click(); await toast("ok", "Outcome recorded");
  const lim = page.getByTestId("set-limit");
  await lim.locator('[name="participantId"]').selectOption("org-easb");
  await lim.locator('[name="value"]').fill("10000");
  await click("set-limit-submit"); await toast("ok", "Limit set");
  await as("u-ops", "/admin");
  await click("open-KDCM-COF-ARA-SPOT"); await toast("ok", "Session opened");
  await as("u-daniel", "/lots/KD-0413");
  await page.getByTestId("bid").locator('[name="price"]').fill("295");
  await click("bid-submit"); await toast("error", "exceeds your limit of US$10,000");
  await shot("limit-refused");
  await as("u-comp", "/compliance");
  await click("halt-KDCM-COF-ARA-SPOT"); await toast("ok", "halted");
  await as("u-ops", "/admin");
  await click("resume-KDCM-COF-ARA-SPOT"); await toast("ok", "resumed");
  log("alert reviewed, limit enforced, halt and resume");

  // 11. Market data and traceability.
  await page.goto(BASE + "/market", { waitUntil: "networkidle" });
  await page.getByTestId("symbol-ARA-AA-NBO").waitFor();
  await expectText("US$335");
  await shot("market");
  await page.goto(BASE + "/lots/KD-0412/trace", { waitUntil: "networkidle" });
  await expectText("Settled: delivery versus payment complete");
  await shot("trace");
  await pause(1500);
  log("market data and traceability show the trade");

  // 12. Kill switch.
  await page.goto(BASE + "/admin/sandbox", { waitUntil: "networkidle" });
  await click("kill-on"); await toast("ok", "Kill switch on");
  await shot("kill-switch");
  await click("kill-off"); await toast("ok", "Kill switch off");
  log("kill switch on and off");

  // 13. A buyer defaults: Sale 48's prompt date passes unpaid.
  await click("advance-clock"); await toast("ok", "Clock advanced");
  await page.goto(BASE + "/notices", { waitUntil: "networkidle" });
  await page.getByTestId("notice-default").first().waitFor();
  await expectText("Tana Coffee Exporters Ltd declared in default");
  await shot("default-notice");
  await page.goto(BASE + "/members?q=Tana", { waitUntil: "networkidle" });
  await expectText("Declared in default");
  log("Tana Coffee Exporters declared in default; notice published; register updated");

  // 14. Regulations in practice: the evidence reflects what just happened.
  await page.goto(BASE + "/regulations", { waitUntil: "networkidle" });
  const ev = async (id) => (await page.getByTestId(`reg-${id}-evidence`).innerText()).trim();
  if (!(await ev("default")).startsWith("1")) throw new Error(`default evidence: ${await ev("default")}`);
  if (!/^[1-9]/.test(await ev("orderly"))) throw new Error(`orderly evidence: ${await ev("orderly")}`);
  await shot("regulations");
  log("regulations map shows the default and the refused bids as evidence");
  console.log("PASS: hero-lot run of show");
} catch (e) {
  await page.screenshot({ path: "e2e-failure.png", fullPage: true }).catch(() => {});
  console.error("FAIL:", e.message);
  process.exitCode = 1;
} finally {
  await context.close();
  await browser.close();
}
