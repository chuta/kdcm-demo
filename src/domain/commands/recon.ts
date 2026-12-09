// D52: automatic daily reconciliation (PRD v2, change 2; Commodity Markets Regulations 2020, reg. 45).
// Every working day closes with a run at the cut-off. Matched items close on their own; every break
// goes to a queue, is fixed by one person and approved by a second, and the day is signed off only
// when no break is open. Ledgers change only through approved adjusting entries.
import { addDays, eatDate, eatTime, isWorkingDay, workingDaysBetween } from "../clock";
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { cents, usd } from "../money";
import type { BankStatementLine, Deposit, ReconAction, ReconCheck, ReconciliationException, ReconciliationRun, ReconConfig, ReconExceptionType } from "../types";
import { depositReference } from "./cash";
import { entry } from "./funds";

export const DEFAULT_RECON: ReconConfig = {
  cutOff: "17:00", toleranceUsd: 1, toleranceDays: 1, alertUsd: 1000, alertAgeDays: 2,
  bankOpening: 0, bankOpeningAt: "1970-01-01T00:00:00.000Z", levyRemittedThrough: "1970-01-01",
};

export function reconConfig(ctx: Ctx): ReconConfig {
  return { ...DEFAULT_RECON, ...(ctx.config.recon ?? {}) };
}

const CHECK_LABEL: Record<ReconCheck, string> = {
  client_funds: "Client funds: members' balances against the segregated account",
  cash: "Cash movements: bank statement lines against the ledger",
  settlement: "Settlement: payment and delivery obligations",
  receipts: "Receipts and stock: registry against warehouse inventory",
  fees: "Fees and levies: calculated against collected and remitted",
};

const CHECK_OF: Record<ReconExceptionType, ReconCheck> = {
  unmatched_credit: "cash", duplicate_line: "cash", amount_mismatch: "cash", missing_on_statement: "cash",
  fee_mismatch: "fees", levy_unremitted: "fees",
  balance_mismatch: "client_funds", hold_mismatch: "client_funds",
  release_missing: "settlement", deadline_near: "settlement",
  receipt_no_stock: "receipts", stock_no_receipt: "receipts",
};

/** Which fixes each kind of break allows. */
export const ACTIONS_FOR: Record<ReconExceptionType, ReconAction[]> = {
  unmatched_credit: ["credit_member", "return"],
  duplicate_line: ["void_line", "explain"],
  amount_mismatch: ["adjust", "explain"],
  missing_on_statement: ["explain"],
  fee_mismatch: ["adjust", "explain"],
  balance_mismatch: ["adjust", "explain"],
  hold_mismatch: ["explain"],
  release_missing: ["explain"],
  deadline_near: ["explain"],
  receipt_no_stock: ["explain"],
  stock_no_receipt: ["explain"],
  levy_unremitted: ["explain"],
};

/** Breaks that clear themselves when the condition goes away (the trade settles, the receipt is issued). */
const SELF_CLEARING: ReconExceptionType[] = ["release_missing", "deadline_near", "receipt_no_stock", "stock_no_receipt", "levy_unremitted", "balance_mismatch", "hold_mismatch"];

// ---------- The simulated bank's statement feed ----------

/** A line on the bank statement. Called when cash really moves through the segregated account. */
export function bankLine(ctx: Ctx, l: Omit<BankStatementLine, "id" | "valueDate" | "at" | "currency" | "raw" | "status">): BankStatementLine {
  const at = ctx.now();
  const valueDate = eatDate(at);
  const raw = `:61:${valueDate.replace(/-/g, "").slice(2)}${l.amount >= 0 ? "C" : "D"}${Math.abs(l.amount).toFixed(2).replace(".", ",")}NTRF${l.reference}//${l.bankRef} :86:${l.narrative}`;
  return ctx.save("statementLines", { id: ctx.id("bsl"), valueDate, at, currency: "USD", raw, status: "unmatched", ...l }, "bank.statement_line", `${l.bankRef} ${usd(l.amount)}`);
}

// ---------- The run ----------

function cutOffAt(cfg: ReconConfig, date: string) {
  return eatTime(date, `${cfg.cutOff}:00`);
}

interface Found { type: ReconExceptionType; ref: string; amount: number; detail: string; accountId?: string; lineId?: string }

/**
 * Run the reconciliation for the business day of `ctx.now()`. Scheduled runs are started by the
 * demo clock as the system; the exchange or the bank can also run it on demand.
 */
export function runReconciliation(ctx: Ctx, trigger: "scheduled" | "on_demand"): ReconciliationRun {
  if (trigger === "on_demand") ctx.authorize("recon.run");
  const cfg = reconConfig(ctx);
  const now = ctx.now();
  const runDate = eatDate(now);
  const runId = ctx.id("rr");
  const found: Found[] = [];
  let matched = 0, tolerance = 0, autoCredited = 0;

  // 1. Cash movements: statement lines against the ledger. Exact reference and amount first, then tolerances.
  const lines = ctx.filter("statementLines", (l) => l.status === "unmatched" && l.at > cfg.bankOpeningAt && l.at <= now);
  const claimed = new Set(ctx.filter("statementLines", (l) => l.status === "matched" && !!l.matchedTo).map((l) => l.matchedTo!));
  const seenBankRefs = new Map<string, number>();
  for (const l of ctx.filter("statementLines", (l) => l.status !== "void")) seenBankRefs.set(l.bankRef, (seenBankRefs.get(l.bankRef) ?? 0) + 1);
  const dupDone = new Set<string>();
  for (const l of lines) {
    if ((seenBankRefs.get(l.bankRef) ?? 0) > 1 && ctx.find("statementLines", (x) => x.bankRef === l.bankRef && x.id !== l.id && (x.status === "matched" || dupDone.has(x.bankRef)))) {
      found.push({ type: "duplicate_line", ref: `${l.bankRef} (repeat)`, amount: l.amount, lineId: l.id, detail: `${l.bankRef} appears twice on the statement (${usd(l.amount)}). The second line has no ledger entry.` });
      ctx.save("statementLines", { ...l, status: "exception", runId }, "bank.line_exception", "duplicate");
      continue;
    }
    dupDone.add(l.bankRef);
    // Deposits arrive as bank lines: credit the member if the reference is its member ID.
    let ledgerRef = l.reference;
    if (l.source === "deposit" && l.depositId) {
      const d = ctx.get("deposits", l.depositId);
      ledgerRef = d.ref;
      if (d.status === "incoming") {
        if (d.reference !== depositReference(ctx.store, d.participantId)) {
          found.push({ type: "unmatched_credit", ref: d.ref, amount: l.amount, lineId: l.id, detail: `${usd(l.amount)} from ${d.payer} quotes "${d.reference}", which is not a member ID. It cannot be credited by one person.` });
          ctx.save("statementLines", { ...l, status: "exception", runId }, "bank.line_exception", "unmatched credit");
          continue;
        }
        creditMatched(ctx, d);
        autoCredited++;
      }
    }
    const ledger = ctx.store.list("accountEntries"); // fresh: an automatic credit just added an entry
    const exact = ledger.find((e) => e.ref === ledgerRef && cents(e.amount) === cents(l.amount) && !claimed.has(e.ref + e.id));
    const daysApart = (a: string, b: string) => Math.max(workingDaysBetween(a, b, ctx.config.holidays), workingDaysBetween(b, a, ctx.config.holidays));
    const near = !exact && ledger.find((e) => e.ref === ledgerRef && Math.abs(e.amount - l.amount) <= cfg.toleranceUsd && daysApart(e.at, l.at) <= cfg.toleranceDays && !claimed.has(e.ref + e.id));
    const hit = exact || near;
    if (l.source === "fee_sweep") {
      // Fees swept to the house account: compare with the fees calculated on the trade or withdrawal.
      const expected = expectedFees(ctx, l.reference);
      if (expected !== undefined && Math.abs(expected + l.amount) <= (exact ? 0 : cfg.toleranceUsd)) {
        ctx.save("statementLines", { ...l, status: "matched", matchedTo: `fees:${l.reference}`, matchNote: "Fees calculated = fees swept", runId }, "bank.line_matched");
        matched++;
      } else {
        found.push({ type: "fee_mismatch", ref: l.reference, amount: cents(-l.amount - (expected ?? 0)), lineId: l.id, detail: `Swept ${usd(-l.amount)} for ${l.reference}; fees calculated ${expected === undefined ? "none" : usd(expected)}.` });
        ctx.save("statementLines", { ...l, status: "exception", runId }, "bank.line_exception", "fee mismatch");
      }
      continue;
    }
    if (hit) {
      claimed.add(hit.ref + hit.id);
      ctx.save("statementLines", { ...l, status: "matched", matchedTo: hit.ref + hit.id, matchNote: exact ? "Exact reference and amount" : `Within tolerance (${usd(Math.abs(hit.amount - l.amount))})`, runId }, "bank.line_matched");
      if (exact) matched++; else { tolerance++; matched++; }
    } else {
      const byRef = ledger.find((e) => e.ref === ledgerRef);
      found.push(byRef
        ? { type: "amount_mismatch", ref: ledgerRef, amount: cents(l.amount - byRef.amount), lineId: l.id, accountId: byRef.accountId, detail: `Bank ${usd(l.amount)}, ledger ${usd(byRef.amount)} for ${ledgerRef}.` }
        : { type: "missing_on_statement", ref: l.bankRef, amount: l.amount, lineId: l.id, detail: `Bank line ${l.bankRef} (${usd(l.amount)}) has no ledger entry.` });
      ctx.save("statementLines", { ...l, status: "exception", runId }, "bank.line_exception");
    }
  }
  // Ledger cash movements since the feed started that never reached the statement.
  const onStatement = new Set(ctx.filter("statementLines", (l) => l.status === "matched").map((l) => l.matchedTo));
  for (const e of ctx.store.list("accountEntries").filter((e) => ["deposit", "withdrawal"].includes(e.type) && e.at > cfg.bankOpeningAt && e.at <= now)) {
    if (onStatement.has(e.ref + e.id)) continue;
    if (ctx.find("statementLines", (l) => l.status !== "matched" && l.status !== "void" && (l.reference === e.ref || ctx.store.get("deposits", l.depositId ?? "")?.ref === e.ref))) continue;
    found.push({ type: "missing_on_statement", ref: e.ref, amount: e.amount, accountId: e.accountId, detail: `Ledger ${e.type} ${e.ref} (${usd(e.amount)}) is not on the bank statement.` });
  }

  // 2. Client funds: each member's balance against its entries and holds; the total against the bank.
  let ledgerTotal = 0;
  for (const a of ctx.store.list("accounts")) {
    const mine = ctx.store.list("accountEntries").filter((e) => e.accountId === a.id);
    const fromEntries = cents(mine.reduce((s, e) => s + e.amount, 0));
    const holds = cents(ctx.filter("holds", (h) => h.accountId === a.id && h.status === "active").reduce((s, h) => s + h.amount, 0));
    ledgerTotal += a.balance;
    if (fromEntries !== cents(a.balance)) found.push({ type: "balance_mismatch", ref: a.id, accountId: a.id, amount: cents(a.balance - fromEntries), detail: `${ctx.participant(a.participantId).name}: balance ${usd(a.balance)}, entries total ${usd(fromEntries)}.` });
    if (holds !== cents(a.held)) found.push({ type: "hold_mismatch", ref: a.id, accountId: a.id, amount: cents(a.held - holds), detail: `${ctx.participant(a.participantId).name}: held ${usd(a.held)}, active holds ${usd(holds)}.` });
  }
  ledgerTotal = cents(ledgerTotal);
  const bankTotal = cents(cfg.bankOpening + ctx.filter("statementLines", (l) => l.status !== "void" && l.at > cfg.bankOpeningAt && l.at <= now).reduce((s, l) => s + l.amount, 0));

  // 3. Settlement: payment confirmed but no release; trades close to their T+N deadline.
  for (const st of ctx.filter("settlements", (x) => ["pending", "processing"].includes(x.status))) {
    const t = ctx.get("trades", st.tradeId);
    if (st.paymentStatus === "confirmed" && st.deliveryStatus === "pending") {
      found.push({ type: "release_missing", ref: t.ref, amount: t.buyerTotal, detail: `${t.ref}: payment confirmed, warehouse release not confirmed. Deadline ${st.deadline.slice(0, 10)}.` });
    }
    const left = workingDaysBetween(now, st.deadline, ctx.config.holidays);
    if (left <= 1) found.push({ type: "deadline_near", ref: t.ref, amount: t.buyerTotal, detail: `${t.ref} must settle by ${eatDate(st.deadline)} (${left <= 0 ? "today" : "next working day"}); payment ${st.paymentStatus}, release ${st.deliveryStatus}.` });
  }

  // 4. Receipts and stock.
  for (const r of ctx.filter("receipts", (r) => r.status === "issued" || r.status === "encumbered" || r.status === "pledged")) {
    const inv = ctx.store.get("inventory", r.inventoryId);
    if (!inv || ["released", "rejected"].includes(inv.state) || inv.bags < r.bags) {
      found.push({ type: "receipt_no_stock", ref: r.ref, amount: 0, detail: `Receipt ${r.ref} (${r.bags} bags, lot ${r.lotId}) has no matching stock${inv ? `: inventory is ${inv.state.replace(/_/g, " ")} with ${inv.bags} bags` : ""}.` });
    }
  }
  for (const inv of ctx.filter("inventory", (i) => ["available", "reserved", "pledged"].includes(i.state) && i.bags > 0)) {
    if (!ctx.find("receipts", (r) => r.inventoryId === inv.id && ["issued", "encumbered", "pledged"].includes(r.status))) {
      found.push({ type: "stock_no_receipt", ref: inv.id, amount: 0, detail: `${inv.bags} bags of lot ${inv.lotId} (${inv.state}) have no electronic warehouse receipt.` });
    }
  }

  // 5. Fees and levies: settled trades' fees must be swept; the levy remitted within 15 days.
  let levyDue = 0, unswept = 0;
  for (const st of ctx.filter("settlements", (x) => x.status === "settled" && !!x.settledAt)) {
    const t = ctx.get("trades", st.tradeId);
    if (st.settledAt! >= cfg.bankOpeningAt && st.settledAt! <= now && !ctx.find("statementLines", (l) => l.source === "fee_sweep" && l.reference === t.ref)) {
      unswept++;
      found.push({ type: "fee_mismatch", ref: t.ref, amount: cents(t.buyerTotal - t.sellerNet), detail: `${t.ref} settled but its fees of ${usd(cents(t.buyerTotal - t.sellerNet))} were not swept to the house account.` });
    }
    const icl = t.fees.filter((f) => f.code === "icl").reduce((s, f) => s + f.amount, 0);
    if (icl > 0 && eatDate(st.settledAt!) > cfg.levyRemittedThrough) {
      levyDue += icl;
      if (eatDate(addDays(st.settledAt!, 15)) < runDate) found.push({ type: "levy_unremitted", ref: t.ref, amount: cents(icl), detail: `Investor compensation levy of ${usd(icl)} on ${t.ref} is more than 15 days unremitted.` });
    }
  }

  // Record breaks: a break already open is not raised again; self-clearing breaks that are gone are cleared.
  const keys = new Set<string>();
  let fresh = 0;
  for (const f of found) {
    const key = `${f.type}:${f.ref}:${f.lineId ?? ""}`;
    if (keys.has(key)) continue;
    keys.add(key);
    const prev = ctx.find("reconExceptions", (x) => x.key === key && (x.status === "open" || x.status === "proposed"));
    if (prev) { ctx.save("reconExceptions", { ...prev, lastRunId: runId, detail: f.detail, amount: f.amount }, "recon.exception_seen"); continue; }
    fresh++;
    ctx.save("reconExceptions", {
      id: ctx.id("rx"), key, runId, lastRunId: runId, check: CHECK_OF[f.type], type: f.type, ref: f.ref, accountId: f.accountId, lineId: f.lineId,
      amount: f.amount, detail: f.detail, raisedAt: now, status: "open",
    }, "recon.exception_raised", f.detail);
  }
  for (const x of ctx.filter("reconExceptions", (x) => x.status === "open" && SELF_CLEARING.includes(x.type) && !keys.has(x.key))) {
    ctx.save("reconExceptions", { ...x, status: "cleared", resolution: "Cleared: no longer present at this run", lastRunId: runId }, "recon.exception_cleared");
  }
  // Alerts (via notifications): large breaks, and breaks open longer than the set age.
  for (const x of ctx.filter("reconExceptions", (x) => (x.status === "open" || x.status === "proposed") && !x.alerted)) {
    const age = workingDaysBetween(x.raisedAt, now, ctx.config.holidays);
    if (Math.abs(x.amount) >= cfg.alertUsd || age >= cfg.alertAgeDays) {
      ctx.save("reconExceptions", { ...x, alerted: true }, "recon.alert", Math.abs(x.amount) >= cfg.alertUsd ? `Break of ${usd(Math.abs(x.amount))}` : `Open ${age} working days`);
    }
  }

  const open = ctx.filter("reconExceptions", (x) => x.status === "open" || x.status === "proposed");
  const openIn = (c: ReconCheck) => open.filter((x) => x.check === c);
  const checks: ReconciliationRun["checks"] = (Object.keys(CHECK_LABEL) as ReconCheck[]).map((code) => {
    const o = openIn(code);
    const detail = {
      client_funds: `Ledger ${usd(ledgerTotal)}; bank ${usd(bankTotal)}; difference ${usd(cents(bankTotal - ledgerTotal))}${cents(bankTotal - ledgerTotal) !== 0 ? `, explained by ${openIn("cash").length} open cash break(s)` : ""}`,
      cash: `${matched} line(s) matched this run${tolerance ? `, ${tolerance} within tolerance` : ""}; ${autoCredited} deposit(s) credited automatically`,
      settlement: `${ctx.filter("settlements", (x) => ["pending", "processing"].includes(x.status)).length} trade(s) settling`,
      receipts: `${ctx.filter("receipts", (r) => r.status === "issued" || r.status === "encumbered").length} active receipt(s) checked against inventory`,
      fees: `${unswept ? `${unswept} unswept; ` : ""}levy collected since ${cfg.levyRemittedThrough}: ${usd(cents(levyDue))}, due within 15 days of settlement`,
    }[code];
    return { code, label: CHECK_LABEL[code], ok: o.length === 0, items: o.length, detail };
  });
  const run: ReconciliationRun = {
    id: runId, ref: ctx.ref("RC"), runDate, at: now, trigger, startedBy: trigger === "scheduled" ? "system" : ctx.actor.userId,
    linesConsidered: lines.length, matched, matchedWithinTolerance: tolerance, autoCredited, newExceptions: fresh, openExceptions: open.length,
    ledgerTotal, bankTotal, checks, status: "open",
  };
  return ctx.save("reconRuns", run, "recon.run", `${trigger === "scheduled" ? "Scheduled" : "On-demand"} run for ${runDate}: ${matched} matched, ${open.length} open break(s)`);
}

function expectedFees(ctx: Ctx, reference: string): number | undefined {
  const t = ctx.find("trades", (x) => x.ref === reference);
  if (t) return cents(t.buyerTotal - t.sellerNet);
  const w = ctx.find("withdrawals", (x) => `${x.ref} fee` === reference);
  if (w) return w.fee;
  return undefined;
}

/** Credit a deposit that matched (used by the run, and by an approved fix). */
function creditMatched(ctx: Ctx, d: Deposit, toParticipantId = d.participantId): Deposit {
  const acc = ctx.find("accounts", (a) => a.participantId === toParticipantId) ?? refuse("not_found", "That member has no trading account.");
  const next = { ...acc, balance: cents(acc.balance + d.amount) };
  ctx.save("accounts", next, "account.credited", d.ref);
  entry(ctx, next, d.amount, "deposit", d.ref);
  return ctx.save("deposits", { ...d, participantId: toParticipantId, accountId: acc.id, status: "credited", creditedAt: ctx.now() }, "deposit.credited", `${d.reference} US$${d.amount}`);
}

// ---------- Two-person resolution ----------

function openException(ctx: Ctx, id: string): ReconciliationException {
  const x = ctx.get("reconExceptions", id, "Break");
  if (x.status === "resolved" || x.status === "cleared") refuse("invalid_transition", `This break is already ${x.status}.`);
  return x;
}

/** Person one proposes a fix and the reason. */
export function proposeFix(ctx: Ctx, id: string, input: { action: ReconAction; accountId?: string; amount?: number; reason: string }): ReconciliationException {
  ctx.authorize("recon.propose");
  const x = openException(ctx, id);
  if (x.status === "proposed") refuse("pending", "A fix is already proposed. A second person must approve or reject it first.");
  if (!ACTIONS_FOR[x.type].includes(input.action)) refuse("invalid", `For this break, choose one of: ${ACTIONS_FOR[x.type].join(", ").replace(/_/g, " ")}.`);
  if (!input.reason?.trim()) refuse("invalid", "Give the reason for the fix.");
  if (input.action === "credit_member" && !input.accountId) refuse("invalid", "Choose the member to credit.");
  if (input.action === "adjust" && !(Number(input.amount) !== 0 && Number.isFinite(Number(input.amount)))) refuse("invalid", "Enter the adjustment amount (negative to debit).");
  if (input.action === "adjust" && !(input.accountId || x.accountId)) refuse("invalid", "Choose the account to adjust.");
  const proposal = { action: input.action, accountId: input.accountId || x.accountId, amount: input.action === "adjust" ? cents(Number(input.amount)) : undefined, reason: input.reason.trim(), by: ctx.actor.userId, at: ctx.now() };
  return ctx.save("reconExceptions", { ...x, status: "proposed", proposal }, "recon.fix_proposed", `${input.action.replace(/_/g, " ")}: ${proposal.reason}`);
}

/** Person two approves. Only now does anything change, and only through entries. */
export function approveFix(ctx: Ctx, id: string): ReconciliationException {
  ctx.authorize("recon.approve");
  const x = openException(ctx, id);
  if (x.status !== "proposed" || !x.proposal) refuse("invalid", "Nothing is proposed for this break yet.");
  const p = x.proposal!;
  if (p.by === ctx.actor.userId) refuse("four_eyes", "A second person must approve: you proposed this fix.");
  let resolution = p.reason;
  let adjustingEntryId: string | undefined;
  const line = x.lineId ? ctx.get("statementLines", x.lineId) : undefined;
  switch (p.action) {
    case "credit_member": {
      const acc = ctx.get("accounts", p.accountId!, "Account");
      const d = ctx.get("deposits", line!.depositId!, "Deposit");
      creditMatched(ctx, d, acc.participantId);
      const e = ctx.store.list("accountEntries").filter((e) => e.ref === d.ref).at(-1)!;
      ctx.save("statementLines", { ...line!, status: "matched", matchedTo: e.ref + e.id, matchNote: "Credited after two-person approval" }, "bank.line_matched");
      resolution = `Credited ${usd(d.amount)} to ${ctx.participant(acc.participantId).name}. ${p.reason}`;
      break;
    }
    case "return": {
      const d = ctx.get("deposits", line!.depositId!, "Deposit");
      const back = bankLine(ctx, { bankRef: `HSB-RTN-${d.ref.slice(-6)}`, amount: -d.amount, reference: `${d.ref} returned`, narrative: `Returned to ${d.payer}: unmatched reference`, source: "return" });
      ctx.save("statementLines", { ...back, status: "matched", matchedTo: `return:${d.ref}`, matchNote: "Return of an unmatched credit" }, "bank.line_matched");
      ctx.save("statementLines", { ...line!, status: "matched", matchedTo: `return:${d.ref}`, matchNote: "Returned to the sender" }, "bank.line_matched");
      ctx.save("deposits", { ...d, status: "returned" }, "deposit.returned", p.reason);
      resolution = `Returned ${usd(d.amount)} to ${d.payer}. ${p.reason}`;
      break;
    }
    case "void_line":
      ctx.save("statementLines", { ...line!, status: "void", matchNote: `Voided: ${p.reason}` }, "bank.line_voided", p.reason);
      resolution = `Duplicate line voided by the bank. ${p.reason}`;
      break;
    case "adjust": {
      const acc = ctx.get("accounts", p.accountId!, "Account");
      const next = { ...acc, balance: cents(acc.balance + p.amount!) };
      ctx.save("accounts", next, p.amount! >= 0 ? "account.credited" : "account.debited", `Adjustment for ${x.ref}`);
      entry(ctx, next, p.amount!, "adjustment", `ADJ ${x.ref}`);
      adjustingEntryId = ctx.store.list("accountEntries").at(-1)!.id;
      if (line) ctx.save("statementLines", { ...line, status: "matched", matchedTo: `ADJ ${x.ref}`, matchNote: "Matched after an approved adjusting entry" }, "bank.line_matched");
      resolution = `Adjusting entry of ${usd(p.amount!)} on ${acc.id}. ${p.reason}`;
      break;
    }
    case "explain":
      if (line) ctx.save("statementLines", { ...line, status: "matched", matchedTo: `explained:${x.ref}`, matchNote: `Explained: ${p.reason}` }, "bank.line_matched");
      resolution = `Explained: ${p.reason}`;
      break;
  }
  return ctx.save("reconExceptions", { ...x, status: "resolved", approvedBy: ctx.actor.userId, approvedAt: ctx.now(), resolution, adjustingEntryId }, "recon.fix_approved", resolution);
}

export function rejectFix(ctx: Ctx, id: string, reason: string): ReconciliationException {
  ctx.authorize("recon.approve");
  const x = openException(ctx, id);
  if (x.status !== "proposed") refuse("invalid", "Nothing is proposed for this break.");
  if (!reason?.trim()) refuse("invalid", "Give a reason for rejecting the fix.");
  return ctx.save("reconExceptions", { ...x, status: "open", proposal: undefined }, "recon.fix_rejected", reason);
}

/** Sign off a day. Refused while any break raised up to that run is open or awaiting approval. */
export function signOff(ctx: Ctx, runId: string): ReconciliationRun {
  ctx.authorize("recon.signOff");
  const r = ctx.get("reconRuns", runId, "Run");
  if (r.status === "signed_off") refuse("duplicate", `${r.ref} is already signed off.`);
  const open = ctx.filter("reconExceptions", (x) => (x.status === "open" || x.status === "proposed") && x.raisedAt <= r.at);
  if (open.length) refuse("open_breaks", `${open.length} break${open.length === 1 ? " is" : "s are"} still open or awaiting approval. Resolve or explain ${open.length === 1 ? "it" : "them"} first.`);
  return ctx.save("reconRuns", { ...r, status: "signed_off", signedOffBy: ctx.actor.userId, signedOffAt: ctx.now() }, "recon.signed_off", `${r.ref} for ${r.runDate}`);
}

/** The cut-offs (EAT) of working days between two clock times, for the scheduler. */
export function cutOffsBetween(ctx: Ctx, from: string, to: string): string[] {
  const cfg = reconConfig(ctx);
  const out: string[] = [];
  for (let d = eatDate(from); d <= eatDate(to); d = eatDate(addDays(eatTime(d, "12:00:00"), 1))) {
    const at = cutOffAt(cfg, d);
    if (at > from && at <= to && isWorkingDay(d, ctx.config.holidays)) out.push(at);
  }
  return out;
}
