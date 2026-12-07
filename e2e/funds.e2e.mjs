// End-to-end: funding a trading account, the bank crediting it, funds on the bid form, and
// withdrawals with a one-time code (D49).
// Usage: node e2e/funds.e2e.mjs [--base http://localhost:3000] [--shots dir]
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
const otp = async () => (await tid("wd-otp").innerText()).trim();

try {
  await page.goto(BASE + "/start", { waitUntil: "networkidle" });
  const r = await page.evaluate(() => fetch("/api/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "demo.reset" }) }).then((x) => x.json()));
  if (!r.ok) throw new Error("Reset failed");

  // Deposit instructions and a simulated transfer.
  await as("u-daniel", "/buyer");
  await tid("fund-card").waitFor();
  const ref = (await tid("deposit-reference").innerText()).trim();
  if (!/^KDCM-TM-\d{3}$/.test(ref)) throw new Error(`Unexpected deposit reference ${ref}`);
  await tid("deposit").locator('[name="amount"]').fill("5000");
  await tid("deposit-submit").click();
  await toast("ok", `reference ${ref}`);
  await tid("fund-card").getByText("Awaiting bank").first().waitFor();
  await shot("fund-card");
  log(`the buyer sees deposit instructions with reference ${ref} and sends a transfer`);

  // The bank matches and credits it.
  await as("u-esther", "/bank");
  await page.locator('[data-testid^="credit-DP-"]').first().click();
  await toast("ok", "credited to East Africa Specialty Buyers");
  await shot("bank");
  log("the settlement bank matched the reference and credited the transfer");

  await as("u-daniel", "/buyer");
  await page.getByRole("cell", { name: "+US$5,000" }).first().waitFor();
  log("the deposit is on the buyer's statement");

  // Funds on the bid form.
  await page.goto(BASE + "/lots/KD-0418", { waitUntil: "networkidle" });
  await tid("bid-funds").getByText("Available to bid").waitFor();
  await tid("bid-funds").getByText(/covers up to \d+ bags/).waitFor();
  log("the bid form shows available funds and how many bags they cover");

  // Partial withdrawal: a wrong code is refused, the right one pays out.
  await page.goto(BASE + "/buyer", { waitUntil: "networkidle" });
  await tid("wd-partial").click();
  await tid("wd-amount").fill("1000");
  await tid("wd-account").selectOption("ba-easb-kes");
  await tid("wd-continue").click();
  await toast("ok", "Enter the code");
  await tid("wd-2fa").waitFor();
  await tid("wd-code").fill("000000");
  await tid("wd-confirm").click();
  await toast("error", "not correct. 2 attempts left");
  await tid("wd-code").fill(await otp());
  await shot("two-factor", false);
  await tid("wd-confirm").click();
  await tid("wd-success").waitFor();
  if ((await tid("wd-success-amount").innerText()) !== "US$1,000.00") throw new Error("Wrong amount on the receipt");
  await shot("success", false);
  await tid("wd-done").click();
  log("partial withdrawal: wrong code refused, right code paid US$1,000 to the KES account");

  // Withdraw all: the available balance less the fee; then a bid is refused for funds.
  await tid("wd-all").click();
  const all = await tid("wd-amount").inputValue();
  await tid("wd-continue").click();
  await tid("wd-2fa").waitFor();
  await tid("wd-code").fill(await otp());
  await tid("wd-confirm").click();
  await tid("wd-success").waitFor();
  const paid = (await tid("wd-success-amount").innerText()).replace(/[US$,]/g, "");
  if (Number(paid) !== Number(all)) throw new Error(`Withdraw all paid ${paid}, expected ${all}`);
  await page.reload({ waitUntil: "networkidle" });
  await tid("unfunded-banner").waitFor();
  log(`withdraw all paid US$${all}; the buyer now sees "Fund your account to start bidding"`);

  await page.goto(BASE + "/lots/KD-0418", { waitUntil: "networkidle" });
  await tid("bid-funds").getByText("Not enough for one bag").waitFor();
  await tid("bid").locator('[name="price"]').fill("305");
  await tid("bid").locator('[name="bags"]').fill("10");
  await tid("bid-submit").click();
  await toast("error", "Insufficient funds");
  log("a bid above the available balance is refused");

  await as("u-esther", "/bank");
  await page.getByRole("cell", { name: "HSB-OUT-", exact: false }).nth(1).waitFor();
  log("the bank lists both withdrawals paid");

  console.log("PASS: funding and withdrawals");
} catch (e) {
  console.error("FAIL:", e.message);
  await page.screenshot({ path: "e2e-funds-failure.png", fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
