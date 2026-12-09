// D53: warehouse receipt financing, March phase. KDCM does not lend: lenders decide and carry
// the credit risk. KDCM records each pledge (lien), values the collateral from its own prices,
// blocks any listing, transfer or second pledge of a pledged receipt, and pays the lender first
// when pledged coffee is sold.
import { addWorkingDaysDate, eatDate, eatTime, formatDate, workingDaysBetween } from "../clock";
import { isCurrentlyValid, latestBySchemeId } from "../certification";
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { cents, usd } from "../money";
import type { FinancingConfig, Pledge, PledgeStatus, PledgeValuation, WarehouseReceipt } from "../types";
import { inventoryForLot, setInventoryState, setReceiptStatus } from "./warehouse";

export const DEFAULT_FINANCING: FinancingConfig = {
  maxLtvPct: 60,
  haircutPct: { AA: 10, AB: 10, PB: 15, C: 20, "*": 25 },
  alertLtvPct: 75,
  cureDays: 5,
  maturityNoticeDays: 5,
  totalCapUsd: 150000,
  perBorrowerCapUsd: 60000,
};

export function financingConfig(ctx: Ctx): FinancingConfig {
  return { ...DEFAULT_FINANCING, ...ctx.config.financing };
}

const LIVE: PledgeStatus[] = ["active", "alert"];
export const isLive = (p: Pledge | undefined): boolean => !!p && LIVE.includes(p.status);

/** The live pledge (lien) on a receipt, if any. */
export function lienOn(ctx: Ctx, r: Pick<WarehouseReceipt, "pledgeId">): Pledge | undefined {
  const p = r.pledgeId ? ctx.store.get("pledges", r.pledgeId) : undefined;
  return p && isLive(p) ? p : undefined;
}

// ---------- Valuation ----------

/** KDCM's collateral reference price for a grade: a published override, else the last cleared price, else the contract's reference price. */
export function collateralPrice(ctx: Ctx, categoryId: string, grade: string): { price: number; source: string } | undefined {
  const cfg = financingConfig(ctx);
  const o = cfg.priceOverrides?.[grade];
  if (o) return { price: o, source: "Published by the exchange for collateral" };
  const failed = new Set(ctx.filter("settlements", (s) => s.status === "failed").map((s) => s.tradeId));
  const last = ctx
    .filter("trades", (t) => t.grade === grade && !failed.has(t.id) && t.executedAt <= ctx.now() && ctx.store.get("lots", t.lotId)?.categoryId === categoryId)
    .sort((a, b) => b.executedAt.localeCompare(a.executedAt) || b.ref.localeCompare(a.ref))[0];
  if (last) return { price: last.price, source: `Last ${grade} sale price, ${formatDate(last.executedAt)} (${last.ref})` };
  const contract = ctx.filter("contracts", (c) => c.status === "approved" && c.categoryId === categoryId && c.permittedGrades.includes(grade))[0];
  if (contract?.referencePrice) return { price: contract.referencePrice, source: `Contract reference price (${contract.contractId})` };
  return undefined;
}

export function haircutFor(cfg: FinancingConfig, grade: string): number {
  return cfg.haircutPct[grade] ?? cfg.haircutPct["*"] ?? 25;
}

export interface Valuation { price: number; source: string; haircutPct: number; value: number; maxLtvPct: number; maxLoan: number }

/** One plain sentence on how valuation works and why the alert sits above the lending limit. */
export function valuationNote(cfg: FinancingConfig): string {
  const room = Math.round((1 - cfg.maxLtvPct / cfg.alertLtvPct) * 100);
  return `Pledged coffee is revalued every working day at KDCM's reference price for its grade: the grade's last sale price, unless the exchange publishes one. That price changes only when the grade trades, so the value can stay the same for days. Loans stop at ${cfg.maxLtvPct}% of the collateral value and the alert is at ${cfg.alertLtvPct}%: a loan at the maximum can absorb a fall of about ${room}% in the price before an alert. This gap is normal practice in warehouse receipt lending.`;
}

/** Collateral value after the grade's haircut, and the most a lender may advance against it. */
export function valueReceipt(ctx: Ctx, r: WarehouseReceipt, lenderId?: string): Valuation | undefined {
  const cfg = financingConfig(ctx);
  const lot = ctx.get("lots", r.lotId);
  const p = collateralPrice(ctx, lot.categoryId, lot.grade);
  if (!p) return undefined;
  const haircutPct = haircutFor(cfg, lot.grade);
  const value = cents(r.bags * p.price * (1 - haircutPct / 100));
  const lenderMax = lenderId ? ctx.store.get("participants", lenderId)?.lender?.maxLtvPct ?? cfg.maxLtvPct : cfg.maxLtvPct;
  const maxLtvPct = Math.min(lenderMax, cfg.maxLtvPct);
  return { ...p, haircutPct, value, maxLtvPct, maxLoan: Math.floor(value * maxLtvPct) / 100 };
}

// ---------- Eligibility and caps ----------

/** Why a receipt cannot be pledged now, in plain language (empty when it can). */
export function pledgeProblems(ctx: Ctx, r: WarehouseReceipt, borrowerId: string, ignorePledgeId?: string): string[] {
  const out: string[] = [];
  if (r.holderId !== borrowerId) out.push(`Receipt ${r.ref} is held by another participant.`);
  const lien = lienOn(ctx, r);
  if (lien && lien.id !== ignorePledgeId) out.push(`Receipt ${r.ref} is already pledged (${lien.ref}).`);
  else if (r.status !== "issued" || r.encumbrance) out.push(`Receipt ${r.ref} is ${r.status === "encumbered" ? "backing an open listing" : r.status}; only an issued, unencumbered receipt can be pledged.`);
  const offered = ctx.find("pledges", (p) => p.receiptId === r.id && p.status === "requested" && p.id !== ignorePledgeId);
  if (offered) out.push(`Receipt ${r.ref} is already offered for pledge (${offered.ref}).`);
  const inv = ctx.store.get("inventory", r.inventoryId);
  if (!inv || inv.state !== "available") out.push(`Lot ${r.lotId} is ${inv ? inv.state.replace(/_/g, " ") : "not in a warehouse"}, not available.`);
  const listing = ctx.find("listings", (l) => l.lotId === r.lotId && ["draft", "pending_approval", "published"].includes(l.status));
  if (listing) out.push(`Lot ${r.lotId} has an open listing (${listing.ref}).`);
  const latest = [...latestBySchemeId(ctx.filter("certifications", (c) => c.lotId === r.lotId)).values()];
  if (!latest.length) out.push(`Lot ${r.lotId} is not certified.`);
  else if (latest.some((c) => !isCurrentlyValid(c, ctx.now()))) out.push(`Lot ${r.lotId} has a certification that is not current.`);
  return out;
}

/** Sandbox caps: total pledged and per borrower (principal of live pledges). */
function checkCaps(ctx: Ctx, borrowerId: string, principal: number, ignorePledgeId?: string): void {
  const cfg = financingConfig(ctx);
  const live = ctx.filter("pledges", (p) => isLive(p) && p.id !== ignorePledgeId);
  const total = cents(live.reduce((t, p) => t + p.principal, 0));
  if (total + principal > cfg.totalCapUsd) refuse("sandbox_cap", `The sandbox cap on total pledged value is ${usd(cfg.totalCapUsd)}; ${usd(total)} is pledged, so at most ${usd(Math.max(0, cents(cfg.totalCapUsd - total)))} more.`);
  const mine = cents(live.filter((p) => p.borrowerId === borrowerId).reduce((t, p) => t + p.principal, 0));
  if (mine + principal > cfg.perBorrowerCapUsd) refuse("sandbox_cap", `The sandbox cap per borrower is ${usd(cfg.perBorrowerCapUsd)}; ${usd(mine)} is already pledged by this borrower.`);
}

function checkLtv(ctx: Ctx, r: WarehouseReceipt, lenderId: string, principal: number): Valuation {
  const v = valueReceipt(ctx, r, lenderId) ?? refuse("not_eligible", `KDCM has no reference price for this grade yet, so the receipt cannot be valued.`);
  if (principal > v.maxLoan) refuse("ltv", `At most ${usd(v.maxLoan)} can be advanced: ${v.maxLtvPct}% of the collateral value ${usd(v.value)} (${r.bags} bags at ${usd(v.price)} less a ${v.haircutPct}% haircut).`);
  return v;
}

function setPledge(ctx: Ctx, p: Pledge, to: PledgeStatus, action: string, note: string, extra: Partial<Pledge> = {}): Pledge {
  return ctx.save("pledges", { ...p, ...extra, status: to, history: p.status === to ? p.history : [...p.history, ctx.history(to, note)] }, action, note);
}

function mine(ctx: Ctx, id: string, side: "lender" | "borrower"): Pledge {
  const p = ctx.get("pledges", id, "Pledge");
  const who = side === "lender" ? p.lenderId : p.borrowerId;
  // Rule: a lender sees and acts on its own pledges only.
  if (who !== ctx.actor.participantId) refuse("not_found", "Pledge not found.");
  return p;
}

// ---------- Borrower ----------

export interface PledgeRequest { receiptId: string; lenderId: string; principal: number; maturity: string; consent: boolean }

/** The holder offers a receipt to one lender, with recorded consent to show it to that lender. */
export function requestPledge(ctx: Ctx, input: PledgeRequest): Pledge {
  ctx.authorize("pledge.request");
  const me = ctx.actor.participantId;
  const r = ctx.get("receipts", input.receiptId, "Receipt");
  if (!input.consent) refuse("consent", "Record your consent for the lender to see this receipt and its lot.");
  const lender = ctx.store.get("participants", input.lenderId);
  if (!lender || lender.role !== "lender" || lender.status !== "approved") refuse("invalid", "Choose an approved financing member.");
  const problems = pledgeProblems(ctx, r, me);
  if (problems.length) refuse("not_eligible", problems[0], { problems });
  const principal = cents(Number(input.principal));
  if (!(principal > 0)) refuse("invalid", "Enter the amount you want to borrow.");
  const maturity = /^\d{4}-\d{2}-\d{2}$/.test(input.maturity ?? "") ? eatTime(input.maturity, "17:00:00") : input.maturity;
  if (!maturity || !(maturity > ctx.now())) refuse("invalid", "The maturity date must be in the future.");
  checkLtv(ctx, r, lender!.id, principal);
  checkCaps(ctx, me, principal);
  const lot = ctx.get("lots", r.lotId);
  const ref = ctx.ref("PL");
  const p: Pledge = {
    id: ctx.id("pl"), ref, receiptId: r.id, lotId: r.lotId, grade: lot.grade, bags: r.bags, borrowerId: me, lenderId: lender!.id,
    principal, maturity, consentRef: `CN-${ref.slice(3)}`, consentAt: ctx.now(), amountDue: principal, amountDueAt: ctx.now(),
    status: "requested", history: [ctx.history("requested", `Offered to ${lender!.name} for ${usd(principal)}`)],
  };
  return ctx.save("pledges", p, "pledge.requested", `${r.ref} offered to ${lender!.name} for ${usd(principal)}`);
}

export function withdrawPledge(ctx: Ctx, id: string): Pledge {
  ctx.authorize("pledge.withdraw");
  const p = mine(ctx, id, "borrower");
  if (p.status !== "requested") refuse("invalid_transition", `${p.ref} is ${p.status}; only a request can be withdrawn.`);
  return setPledge(ctx, p, "withdrawn", "pledge.withdrawn", "Withdrawn by the borrower; consent ends");
}

// ---------- Lender ----------

/** The lender approves: KDCM records the lien and the receipt becomes pledged. */
export function approvePledge(ctx: Ctx, id: string, input: { termsRef: string; principal?: number }): Pledge {
  ctx.authorize("pledge.approve");
  const p = mine(ctx, id, "lender");
  if (p.status !== "requested") refuse("invalid_transition", `${p.ref} is ${p.status}, not awaiting a decision.`);
  if (!input.termsRef?.trim()) refuse("invalid", "Enter your loan agreement reference.");
  const principal = input.principal !== undefined && String(input.principal) !== "" ? cents(Number(input.principal)) : p.principal;
  if (!(principal > 0)) refuse("invalid", "Enter the amount advanced.");
  const r = ctx.get("receipts", p.receiptId);
  const problems = pledgeProblems(ctx, r, p.borrowerId, p.id);
  if (problems.length) refuse("not_eligible", problems[0], { problems });
  const v = checkLtv(ctx, r, p.lenderId, principal);
  checkCaps(ctx, p.borrowerId, principal, p.id);
  const inv = inventoryForLot(ctx, r.lotId)!;
  setInventoryState(ctx, inv, "pledged", `Pledged to ${ctx.participant(p.lenderId).name} (${p.ref})`);
  setReceiptStatus(ctx, r, "pledged", `Lien recorded for ${ctx.participant(p.lenderId).name} (${p.ref})`, { encumbrance: { type: "pledge", id: p.id }, pledgeId: p.id });
  const ltvPct = Math.round((principal / v.value) * 1000) / 10;
  const out = setPledge(ctx, p, "active", "pledge.approved", `Approved for ${usd(principal)} at ${ltvPct}% loan-to-value; terms ${input.termsRef.trim()}`, {
    principal, amountDue: principal, amountDueAt: ctx.now(), termsRef: input.termsRef.trim(), valueAtApproval: v.value, ltvPct,
  });
  recordValuation(ctx, out, v.price, v.haircutPct, v.value, false);
  return out;
}

export function declinePledge(ctx: Ctx, id: string, reason: string): Pledge {
  ctx.authorize("pledge.decline");
  const p = mine(ctx, id, "lender");
  if (p.status !== "requested") refuse("invalid_transition", `${p.ref} is ${p.status}, not awaiting a decision.`);
  if (!reason?.trim()) refuse("invalid", "Give the borrower a reason.");
  return setPledge(ctx, p, "declined", "pledge.declined", reason.trim());
}

/** The lender reports what it is owed (principal and its own interest). KDCM does not calculate interest. */
export function reportClaim(ctx: Ctx, id: string, amount: number): Pledge {
  ctx.authorize("pledge.reportClaim");
  const p = mine(ctx, id, "lender");
  if (!isLive(p)) refuse("invalid_transition", `${p.ref} is ${p.status}.`);
  const amountDue = cents(Number(amount));
  if (!(amountDue >= 0) || !Number.isFinite(amountDue)) refuse("invalid", "Enter the amount due.");
  const out = setPledge(ctx, p, p.status, "pledge.claim_reported", `Amount due reported: ${usd(amountDue)}`, { amountDue, amountDueAt: ctx.now() });
  return valuePledge(ctx, out);
}

/** The lender consents to a sale before maturity; the borrower may then list the lot. */
export function consentSale(ctx: Ctx, id: string): Pledge {
  ctx.authorize("pledge.consentSale");
  const p = mine(ctx, id, "lender");
  if (!isLive(p)) refuse("invalid_transition", `${p.ref} is ${p.status}.`);
  if (p.saleConsent) refuse("duplicate", "You have already consented to a sale.");
  return setPledge(ctx, p, p.status, "pledge.sale_consented", "The lender consents to a sale; it is paid first from the proceeds", { saleConsent: { by: ctx.actor.userId, at: ctx.now() } });
}

/** Cash repayment: the lender confirms it has been repaid and the lien is released. */
export function confirmRepayment(ctx: Ctx, id: string): Pledge {
  ctx.authorize("pledge.confirmRepayment");
  const p = mine(ctx, id, "lender");
  if (!isLive(p)) refuse("invalid_transition", `${p.ref} is ${p.status}.`);
  const r = ctx.get("receipts", p.receiptId);
  if (r.status === "encumbered") {
    // Listed with consent: the listing goes on, now without the lien.
    ctx.save("receipts", { ...r, pledgeId: undefined }, "receipt.lien_released", `Lien ${p.ref} released on repayment`);
  } else {
    setReceiptStatus(ctx, r, "issued", `Lien ${p.ref} released on repayment`, { encumbrance: null, pledgeId: undefined });
    const inv = ctx.get("inventory", r.inventoryId);
    if (inv.state === "pledged") setInventoryState(ctx, inv, "available", `Lien ${p.ref} released`);
  }
  return setPledge(ctx, p, "released", "pledge.repaid", "Repaid in cash; the lender confirmed and the lien is released", { ending: "repaid", releasedAt: ctx.now(), amountDue: 0, amountDueAt: ctx.now() });
}

// ---------- Sale of pledged coffee (called from settlement) ----------

/**
 * Split the seller's net proceeds: the lender's recorded claim first, the balance to the borrower.
 * Releases the lien when the claim is paid, or when the whole receipt is sold.
 */
export function payLenderFirst(ctx: Ctx, receiptId: string, sellerNet: number, tradeRef: string, wholeReceipt: boolean): { toLender: number; toSeller: number; lenderId?: string; pledge?: Pledge } {
  const r = ctx.get("receipts", receiptId);
  const p = lienOn(ctx, r);
  if (!p) return { toLender: 0, toSeller: sellerNet };
  const toLender = cents(Math.min(p.amountDue, sellerNet));
  const toSeller = cents(sellerNet - toLender);
  const amountDue = cents(p.amountDue - toLender);
  const paidToLender = cents((p.paidToLender ?? 0) + toLender);
  const note = `${usd(toLender)} paid to ${ctx.participant(p.lenderId).name} from ${tradeRef} before the seller${amountDue > 0 ? `; ${usd(amountDue)} still due` : ""}`;
  let out = setPledge(ctx, p, p.status, "pledge.paid_from_sale", note, { amountDue, amountDueAt: ctx.now(), paidToLender });
  if (amountDue === 0 || wholeReceipt) {
    out = setPledge(ctx, out, "released", "pledge.released", amountDue === 0 ? `Claim paid in full from ${tradeRef}; lien released` : `Pledged coffee sold in full (${tradeRef}); ${usd(amountDue)} remains between lender and borrower, unsecured`, { ending: "sale", releasedAt: ctx.now() });
    const cur = ctx.get("receipts", receiptId);
    ctx.save("receipts", { ...cur, pledgeId: undefined }, "receipt.lien_released", `Lien ${p.ref} released after the lender was paid`);
  }
  return { toLender, toSeller, lenderId: p.lenderId, pledge: out };
}

// ---------- Monitoring ----------

function recordValuation(ctx: Ctx, p: Pledge, price: number, haircutPct: number, value: number, alertRaised: boolean): PledgeValuation {
  const ltvNowPct = value > 0 ? Math.round((p.amountDue / value) * 1000) / 10 : 999;
  return ctx.save("pledgeValuations", { id: ctx.id("pv"), pledgeId: p.id, valuedAt: ctx.now(), referencePrice: price, haircutPct, collateralValue: value, amountDue: p.amountDue, ltvNowPct, alertRaised }, "pledge.valued", `${p.ref}: ${usd(value)}, loan-to-value ${ltvNowPct}%`);
}

/** Revalue one pledge; raise or clear the value alert. */
export function valuePledge(ctx: Ctx, p: Pledge): Pledge {
  const cfg = financingConfig(ctx);
  const r = ctx.get("receipts", p.receiptId);
  const v = valueReceipt(ctx, { ...r, bags: p.bags }, p.lenderId);
  if (!v) return p;
  const ltv = v.value > 0 ? (p.amountDue / v.value) * 100 : 999;
  if (ltv > cfg.alertLtvPct && p.status === "active") {
    const cureBy = eatTime(addWorkingDaysDate(ctx.now(), cfg.cureDays, ctx.config.holidays), "17:00:00");
    recordValuation(ctx, p, v.price, v.haircutPct, v.value, true);
    const out = setPledge(ctx, p, "alert", "pledge.value_alert", `Loan-to-value ${Math.round(ltv * 10) / 10}% is above ${cfg.alertLtvPct}%: top up or repay by ${eatDate(cureBy)}`, { cureBy });
    ctx.save("alerts", { id: ctx.id("al"), rule: "pledge_value", participantId: p.borrowerId, severity: "medium", status: "open", detail: `${p.ref} (${p.lotId}): collateral ${usd(v.value)} against ${usd(p.amountDue)} due, loan-to-value ${Math.round(ltv * 10) / 10}%`, raisedAt: ctx.now() }, "alert.pledge_value");
    return out;
  }
  recordValuation(ctx, p, v.price, v.haircutPct, v.value, false);
  if (ltv <= cfg.alertLtvPct && p.status === "alert") return setPledge(ctx, p, "active", "pledge.value_restored", `Loan-to-value back to ${Math.round(ltv * 10) / 10}%`, { cureBy: undefined });
  return p;
}

/** Daily sweep (and on demand): revalue live pledges once a day; remind before maturity. */
export function revaluePledges(ctx: Ctx, force = false): number {
  const cfg = financingConfig(ctx);
  const today = eatDate(ctx.now());
  let n = 0;
  for (const p of ctx.filter("pledges", (x) => isLive(x))) {
    const last = ctx.filter("pledgeValuations", (v) => v.pledgeId === p.id).sort((a, b) => b.valuedAt.localeCompare(a.valuedAt))[0];
    let cur = p;
    if (force || !last || eatDate(last.valuedAt) < today) { cur = valuePledge(ctx, p); n++; }
    if (!cur.maturityNoticeSent && workingDaysBetween(ctx.now(), cur.maturity, ctx.config.holidays) <= cfg.maturityNoticeDays) {
      setPledge(ctx, cur, cur.status, "pledge.maturity_near", `Matures on ${eatDate(cur.maturity)}`, { maturityNoticeSent: true });
    }
  }
  return n;
}

export function revalueNow(ctx: Ctx): number {
  ctx.authorize("financing.revalue");
  return revaluePledges(ctx, true);
}

// ---------- Exchange configuration ----------

export function configureFinancing(ctx: Ctx, changes: Partial<Omit<FinancingConfig, "haircutPct" | "priceOverrides">> & { haircutPct?: Record<string, number> }): FinancingConfig {
  ctx.authorize("financing.configure");
  const cur = financingConfig(ctx);
  const next: FinancingConfig = { ...cur };
  const num = (k: keyof FinancingConfig, lo: number, hi: number, label: string) => {
    const v = (changes as Record<string, unknown>)[k];
    if (v === undefined || v === "") return;
    const n = Number(v);
    if (!Number.isFinite(n) || n < lo || n > hi) refuse("invalid", `${label} must be between ${lo} and ${hi}.`);
    (next as unknown as Record<string, number>)[k] = n;
  };
  num("maxLtvPct", 1, 90, "The maximum loan-to-value");
  num("alertLtvPct", 1, 100, "The alert trigger");
  num("cureDays", 1, 30, "The days to top up or repay");
  num("maturityNoticeDays", 0, 30, "The maturity reminder");
  num("totalCapUsd", 0, 10_000_000, "The total cap");
  num("perBorrowerCapUsd", 0, 10_000_000, "The cap per borrower");
  if (changes.haircutPct) {
    for (const [g, v] of Object.entries(changes.haircutPct)) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 90) refuse("invalid", `The haircut for ${g} must be between 0 and 90%.`);
      next.haircutPct = { ...next.haircutPct, [g]: n };
    }
  }
  if (next.alertLtvPct <= next.maxLtvPct) refuse("invalid", "The alert trigger must be above the maximum loan-to-value.");
  if (next.perBorrowerCapUsd > next.totalCapUsd) refuse("invalid", "The cap per borrower cannot exceed the total cap.");
  ctx.store.putConfig({ ...ctx.config, financing: next });
  ctx.audit("financing.configured", "config", "financing", undefined, next);
  return next;
}

/** The exchange publishes a collateral reference price for a grade (empty to use the last cleared price). */
export function setCollateralPrice(ctx: Ctx, grade: string, price: number | "" | undefined): FinancingConfig {
  ctx.authorize("financing.configure");
  const cfg = financingConfig(ctx);
  const overrides = { ...cfg.priceOverrides };
  if (price === "" || price === undefined || price === null) delete overrides[grade];
  else {
    const n = Number(price);
    if (!(n > 0)) refuse("invalid", "Enter a price above zero, or leave it empty to use the last cleared price.");
    overrides[grade] = n;
  }
  const next = { ...cfg, priceOverrides: overrides };
  ctx.store.putConfig({ ...ctx.config, financing: next });
  ctx.audit("financing.price_published", "config", "financing", price ? `Collateral price for ${grade}: ${usd(Number(price))}` : `Collateral price for ${grade}: last cleared price`, { grade, price: price || null });
  return next;
}

// ---------- Receipt check ----------

export interface ReceiptCheck { ref: string; exists: boolean; lotId?: string; grade?: string; bags?: number; warehouse?: string; status?: string; pledged?: boolean; offered?: boolean }

/** Any approved lender may confirm a receipt by number. It learns nothing about the holder or other lenders. */
export function checkReceipt(ctx: Ctx, ref: string): ReceiptCheck {
  ctx.authorize("receipt.check");
  const q = (ref ?? "").trim().toUpperCase();
  if (!q) refuse("invalid", "Enter a receipt number.");
  const r = ctx.find("receipts", (x) => x.ref === q);
  ctx.audit("receipt.checked", "receipts", r?.id ?? q, `Receipt check for ${q} by ${ctx.participant().name}`);
  if (!r) return { ref: q, exists: false };
  const lot = ctx.get("lots", r.lotId);
  const inv = ctx.store.get("inventory", r.inventoryId);
  const wh = inv ? ctx.store.get("warehouses", inv.warehouseId) : undefined;
  return {
    ref: r.ref, exists: true, lotId: r.lotId, grade: lot.grade, bags: r.bags, warehouse: wh?.name,
    status: r.status === "transferred" || r.status === "cancelled" ? r.status : "valid",
    pledged: !!lienOn(ctx, r),
    offered: !!ctx.find("pledges", (p) => p.receiptId === r.id && p.status === "requested"),
  };
}
