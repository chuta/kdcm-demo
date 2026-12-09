// End-to-end: participant notifications (D51, PRD v2 change 3). The bell and inbox, a deposit
// and payout messages with their email and SMS deliveries, preferences (mandatory events locked),
// Swahili, and the exchange editing the event catalogue.
// Usage: node e2e/notify.e2e.mjs [--base http://localhost:3000] [--shots dir]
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

try {
  await page.goto(BASE + "/start", { waitUntil: "networkidle" });
  const r = await page.evaluate(() => fetch("/api/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "demo.reset" }) }).then((x) => x.json()));
  if (!r.ok) throw new Error("Reset failed");

  // 1. The bell shows unread messages; the inbox lists them.
  await as("u-daniel", "/buyer");
  const unread = Number(await tid("inbox-unread").first().innerText());
  must(unread > 0, "No unread messages for Daniel");
  await tid("inbox-bell").first().click();
  await page.waitForURL("**/inbox");
  await tid("inbox").waitFor();
  log(`Daniel has ${unread} unread messages from the seeded history`);
  await tid("mark-all-read").click();
  await toast("ok", "marked read");
  await tid("inbox-unread").first().waitFor({ state: "detached", timeout: 10000 });
  log("mark all read clears the bell");

  // 2. Preferences: mandatory events are locked; an optional one can be switched off.
  must(await tid("pref-funds.movement-email").isDisabled(), "A mandatory event can be switched off");
  await tid("pref-bid.result-in_app").uncheck();
  await toast("ok", "Switched off");
  must(!(await tid("pref-bid.result-in_app").isChecked()), "Preference did not save");
  await tid("pref-bid.result-in_app").check();
  await toast("ok", "Switched on");
  log("money messages are locked on; bid messages can be switched off and on");

  // 3. A deposit: the bank credits it and Daniel gets an in-app, email and SMS message, in Swahili.
  await tid("pref-lang").selectOption("sw");
  await toast("ok", "Swahili");
  await page.goto(BASE + "/buyer", { waitUntil: "networkidle" });
  await tid("deposit").locator('[name="amount"]').fill("2500");
  await tid("deposit-submit").click();
  await toast("ok", "reference");
  await as("u-esther", "/bank");
  await page.locator('[data-testid^="credit-DP-"]').first().click();
  await toast("ok", "credited");
  await as("u-daniel", "/inbox");
  const first = page.locator('[data-testid="msg-funds.movement"]').first();
  await first.getByText("Amana imewekwa: US$2,500").waitFor();
  await first.getByText(/Email (sent|failed)/).waitFor();
  await first.getByText(/SMS (sent|failed)/).waitFor();
  await shot("inbox");
  log("the credited deposit arrives in Swahili, by in-app, email and SMS");

  // 4. A one-time code goes by SMS only and never appears in the inbox.
  await page.goto(BASE + "/buyer", { waitUntil: "networkidle" });
  await tid("wd-partial").click();
  await tid("wd-amount").fill("100");
  await tid("wd-account").selectOption("ba-easb-usd");
  await tid("wd-continue").click();
  await tid("wd-2fa").waitFor();
  const code = (await tid("wd-otp").innerText()).trim();
  await page.goto(BASE + "/inbox", { waitUntil: "networkidle" });
  must(!(await tid("inbox").innerText()).includes(code), "The one-time code is in the inbox");
  await page.locator('[data-testid="msg-funds.movement"]').first().getByText("Withdrawal requested: US$100").waitFor();
  log("a withdrawal request is in the inbox; its one-time code is not");

  // 5. The exchange edits the catalogue and sees the delivery log.
  await as("u-ops", "/admin/notifications");
  await tid("event-catalogue").waitFor();
  await tid("event-sale.result-sms").uncheck();
  await tid("event-sale.result-save").click();
  await toast("ok", "Event catalogue updated");
  must(!(await tid("event-sale.result-sms").isChecked()), "Catalogue change did not save");
  await tid("delivery-log").getByText("Amana imewekwa: US$2,500").first().waitFor();
  await shot("admin-notifications");
  log("the exchange switches SMS off for sale results without code, and sees every delivery in the log");
  await tid("retry-deliveries").click();
  await toast("ok", "Retry run finished");
  log("failed deliveries can be retried on demand");

  console.log("\nPASS: notifications");
} catch (e) {
  console.error("\nFAIL:", e.message);
  await page.screenshot({ path: "e2e-notify-failure.png", fullPage: true });
  process.exitCode = 1;
} finally {
  await browser.close();
}
