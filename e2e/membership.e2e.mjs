// End-to-end: membership onboarding for every member type (demo only, nothing is stored).
// Usage: node e2e/membership.e2e.mjs [--base http://localhost:3000] [--shots dir]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("--base", "http://localhost:3000");
const SHOTS = arg("--shots", null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = ["producer", "trading", "broker", "warehouse", "certifier", "bank", "lender"];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
page.on("pageerror", (e) => console.error("  page error:", e.message));
const log = (m) => console.log(`  ✓ ${m}`);
const tid = (id) => page.getByTestId(id);
let n = 0;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, "0")}-${name}.png`, fullPage: true }); };
const field = (key) => tid(`field-${key}`).locator("input, select, textarea").first();
const stepTitle = () => page.locator("main h1").first().innerText();
const expectError = async (text) => page.getByText(text, { exact: false }).first().waitFor({ timeout: 5000 });

try {
  // Landing → membership overview.
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await tid("landing-membership").click();
  await page.waitForURL("**/membership");
  for (const t of TYPES) await tid(`type-${t}`).waitFor();
  await shot("overview");
  log("landing page leads to the membership overview with seven types");

  // Choosing a type in the wizard.
  await tid("membership-apply").click();
  await page.waitForURL("**/membership/apply");
  await tid("wizard-continue").click();
  await expectError("Choose a membership type.");
  await tid("type-option-trading").click();
  await tid("wizard-continue").click();
  if ((await stepTitle()) !== "Organization") throw new Error("Did not move to the organization step");
  log("a type must be chosen before continuing");

  // Rules: empty step, minimum net worth, ownership, account name.
  await tid("wizard-continue").click();
  await tid("wizard-errors").waitFor();
  await shot("errors");
  await tid("wizard-prefill").click();
  await tid("prefill-banner").waitFor();
  await field("netWorth").fill("1000000");
  await tid("wizard-continue").click();
  await expectError("Below the minimum net worth of KES 5,000,000");
  await field("netWorth").fill("48000000");
  await field("kraPin").fill("12345");
  await tid("wizard-continue").click();
  await expectError("Enter a KRA PIN");
  await field("kraPin").fill("P052118430M");
  await tid("wizard-continue").click();
  if ((await stepTitle()) !== "People") throw new Error("Did not move to the people step");
  const share = page.getByRole("spinbutton", { name: "Share %" }).first();
  await share.fill("50");
  await tid("wizard-continue").click();
  await expectError("Ownership must add up to 100%");
  await share.fill("60");
  await tid("wizard-continue").click();
  await page.getByRole("textbox", { name: "Account name" }).fill("Someone Else Ltd");
  await tid("wizard-continue").click();
  await expectError("registered name");
  log("refused: empty fields, net worth below minimum, bad KRA PIN, ownership ≠ 100%, account not in the registered name");

  // Clear empties the form again.
  await tid("prefill-clear").click();
  if ((await stepTitle()) !== "Organization") throw new Error("Clear did not return to the organization step");
  if ((await field("legalName").inputValue()) !== "") throw new Error("Clear did not empty the form");
  await tid("wizard-continue").click();
  await tid("wizard-errors").waitFor();
  log("prefill can be cleared, and an empty form is refused again");

  // One complete application per member type, prefilled three ways, then only Continue.
  const open = async (t, how) => {
    if (how === "overview") {
      await page.goto(`${BASE}/membership`, { waitUntil: "networkidle" });
      await tid(`prefill-${t}`).click();
      await page.waitForURL(`**/membership/apply?type=${t}&prefill=1`);
    } else if (how === "type card") {
      await page.goto(`${BASE}/membership/apply`, { waitUntil: "networkidle" });
      await tid(`type-prefill-${t}`).click();
    } else {
      await page.goto(`${BASE}/membership/apply?type=${t}`, { waitUntil: "networkidle" });
      await tid("wizard-prefill").click();
    }
    await tid("prefill-banner").waitFor();
  };
  const HOW = ["overview", "type card", "button"];
  for (const [i, t] of TYPES.entries()) {
    const how = HOW[i % HOW.length];
    await open(t, how);
    if (t === "producer") await shot("prefilled");
    let sawDeclarations = false;
    for (let guard = 0; guard < 8 && (await stepTitle()) !== "Review and submit"; guard++) {
      if ((await stepTitle()) === "Declarations") { await tid("decl-prefilled-note").waitFor(); sawDeclarations = true; }
      await tid("wizard-continue").click();
      if (await tid("wizard-errors").count()) throw new Error(`${t}: prefilled data was refused on ${await stepTitle()}`);
    }
    if (!sawDeclarations || (await stepTitle()) !== "Review and submit") throw new Error(`${t}: did not reach the review with Continue alone`);
    if (t === "producer") await shot("review");
    await tid("wizard-submit").click();
    await tid("application-done").waitFor({ timeout: 15000 });
    const ref = await tid("application-reference").innerText();
    if (!/^KDCM-APP-2026-\d{6}$/.test(ref)) throw new Error(`${t}: bad reference ${ref}`);
    if (t === "producer") await shot("done");
    log(`${t}: prefilled (${how}), Continue only, submitted ${ref}`);
  }
  console.log("PASS: membership onboarding");
} catch (e) {
  await page.screenshot({ path: "e2e-failure.png", fullPage: true }).catch(() => {});
  console.error("FAIL:", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
