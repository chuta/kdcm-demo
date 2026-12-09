// End-to-end: automatic daily reconciliation (D52, PRD v2 change 2).
// A transfer quoting the member ID is credited by the scheduled run with no one logged in; one with a
// wrong reference waits in the exceptions queue, needs two people to fix, and blocks sign-off until resolved.
// Usage: node e2e/reconcile.e2e.mjs [--base http://localhost:3000] [--shots dir]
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
const cmd = (name, args = {}) => page.evaluate(([n, a]) => fetch("/api/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: n, args: a }) }).then((x) => x.json()), [name, args]);
const DANIEL = "East Africa Specialty Buyers Ltd";

try {
  await page.goto(BASE + "/start", { waitUntil: "networkidle" });
  must((await cmd("demo.reset")).ok, "Reset failed");

  // 1. Daniel sends two transfers: one quoting his member ID, one with a typo in the reference.
  await as("u-daniel", "/buyer");
  const ref = (await tid("deposit-reference").innerText()).trim();
  await tid("deposit").locator('[name="amount"]').fill("3000");
  await tid("deposit-submit").click();
  await toast("ok", "Transfer received");
  await tid("deposit").locator('[name="amount"]').fill("700");
  await tid("deposit").locator('[name="reference"]').fill(ref.slice(0, -1));
  await tid("deposit-submit").click();
  await toast("ok", "Transfer received");
  log(`Daniel sends US$3,000 quoting ${ref} and US$700 quoting ${ref.slice(0, -1)}`);

  // 2. The bank sees the wrong-reference transfer as unmatched, with no button to credit it.
  await as("u-esther", "/bank");
  const unmatched = page.locator('[data-testid^="unmatched-DP-"]');
  must((await unmatched.count()) >= 1, "The wrong-reference transfer is not flagged on the bank page");
  const typoRef = (await unmatched.first().getAttribute("data-testid")).replace("unmatched-", "");
  must((await tid(`credit-${typoRef}`).count()) === 0, "The bank can credit a wrong-reference transfer with one click");
  const goodRef = (await page.locator('[data-testid^="credit-DP-"]').first().getAttribute("data-testid")).replace("credit-", "");
  await shot("bank");
  log(`the bank page shows ${typoRef} as an unmatched reference, with no credit button`);

  // 3. The demo clock passes 17:00: the reconciliation runs with no one logged in.
  await as("u-ops", "/admin/sandbox");
  await tid("advance-clock").click(); await toast("ok", "Clock advanced");
  await as("u-fin", "/reconciliation");
  await tid("recon-report").waitFor();
  await page.getByText("scheduled, no one logged in").first().waitFor();
  for (const t of ["unmatched_credit", "duplicate_line", "receipt_no_stock"]) await tid(`break-${t}`).first().waitFor();
  must((await page.locator("tr", { hasText: typoRef }).count()) === 1, "The wrong-reference transfer is not in the queue");
  await page.getByText("Alerted finance and compliance").first().waitFor();
  await shot("report");
  log("the scheduled run raised the breaks: wrong reference, duplicate bank line, receipt without stock");

  // The correct-reference transfer was credited automatically.
  await as("u-esther", "/bank");
  must((await tid(`credit-${goodRef}`).count()) === 0, `${goodRef} still waits for the bank`);
  must((await page.locator("tr", { hasText: goodRef }).innerText()).toLowerCase().includes("credited"), `${goodRef} is not credited`);
  log(`the US$3,000 quoting the member ID (${goodRef}) was credited automatically`);

  // 4. Finance is alerted and cannot sign off while breaks are open.
  await as("u-fin", "/inbox");
  await tid("msg-reconciliation.break").first().waitFor();
  await page.goto(BASE + "/reconciliation", { waitUntil: "networkidle" });
  await tid("recon-signoff").click();
  await toast("error", "still open");
  log("finance has an alert in the inbox; sign-off is refused while breaks are open");

  // 5. The bank proposes crediting Daniel; it cannot approve its own proposal.
  await as("u-esther", "/reconciliation");
  const row = page.locator("tr", { hasText: typoRef });
  await row.locator('select[name="action"]').selectOption("credit_member");
  await row.locator('select[name="accountId"]').selectOption({ label: DANIEL });
  await row.locator('[name="reason"]').fill("Payer called: typo in the member ID");
  await row.locator('[data-testid$="-submit"]').click();
  await toast("ok", "Fix proposed");
  must((await row.locator('[data-testid^="approve-"]').count()) === 0, "The bank sees an approve button");
  await shot("proposed");
  log("the bank proposes crediting Daniel, with the reason; it has no approve button");

  // 6. Exchange finance approves; the money moves only now.
  await as("u-fin", "/reconciliation");
  await page.locator("tr", { hasText: typoRef }).locator('[data-testid^="approve-"]').click();
  await toast("ok", "Fix approved");
  await page.getByText("Credited US$700 to East Africa Specialty Buyers Ltd").first().waitFor();
  log("exchange finance approves and US$700 is credited to Daniel");

  // 7. Four eyes: finance proposes an explanation and cannot approve it itself.
  const receiptRow = page.locator("tr", { has: tid("break-receipt_no_stock") });
  await receiptRow.locator('[name="reason"]').fill("Duplicate registry entry; registry asked to cancel");
  await receiptRow.locator('[data-testid$="-submit"]').click();
  await toast("ok", "Fix proposed");
  await page.locator("tr", { has: tid("break-receipt_no_stock") }).getByText("you proposed this fix").waitFor();
  const id = (await page.locator('[data-testid^="proposal-"]').first().getAttribute("data-testid")).replace("proposal-", "");
  const self = await cmd("recon.approve", { id });
  must(!self.ok && /second person/.test(JSON.stringify(self)), "Finance approved its own fix");
  await as("u-comp", "/reconciliation");
  await tid(`approve-${id}`).click();
  await toast("ok", "Fix approved");
  log("finance cannot approve its own proposal; compliance approves it");

  // 8. Clear the rest (bank proposes, finance approves), then sign off.
  for (let guard = 0; guard < 10; guard++) {
    await as("u-esther", "/reconciliation");
    const forms = page.locator('[data-testid^="fix-"]:not([data-testid$="-submit"])');
    if ((await forms.count()) === 0) break;
    const f = forms.first();
    const opts = await f.locator('select[name="action"] option').evaluateAll((os) => os.map((o) => o.value));
    await f.locator('select[name="action"]').selectOption(opts.includes("explain") ? "explain" : "return");
    await f.locator('[name="reason"]').fill("Checked with the bank");
    await f.locator('[data-testid$="-submit"]').click();
    await toast("ok", "Fix proposed");
    await as("u-fin", "/reconciliation");
    await page.locator('[data-testid^="approve-"]').first().click();
    await toast("ok", "Fix approved");
  }
  await as("u-fin", "/reconciliation");
  await tid("recon-signoff").click();
  await toast("ok", "signed off");
  await page.getByText("signed off by Mercy A. (exchange finance)").first().waitFor();
  await shot("signed-off");
  log("every break is resolved with two names on it, and finance signs the day off");

  // 9. Exports: the exchange can download breaks and statement lines; a buyer cannot.
  const csv = await page.evaluate(() => fetch("/api/export/reconciliation").then((x) => x.text()));
  must(csv.includes("credit_member") && csv.includes("approvedBy"), "The breaks export is missing the fixes");
  await as("u-daniel", "/buyer");
  must((await page.evaluate(() => fetch("/api/export/statement").then((x) => x.status))) === 403, "A buyer downloaded the bank statement");
  log("finance exports the breaks with both names; a buyer cannot export");

  console.log("\nPASS: reconciliation");
} catch (e) {
  console.error("FAIL:", e.message);
  await shot("failure");
  process.exitCode = 1;
} finally {
  await browser.close();
}
