// Deposits and withdrawals (D49). A member funds its segregated client account by bank transfer,
// quoting its member ID; the settlement bank matches the reference and credits it. Withdrawals pay
// available funds (never held funds) to a registered bank account after a one-time code.
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { cents } from "../money";
import { memberRegister } from "../register";
import type { Store } from "../store";
import type { Account, Deposit, Withdrawal } from "../types";
import { accountOf, availableFunds, entry, placeHold, releaseHold } from "./funds";
import { bankLine } from "./recon";

/** The payment reference a member quotes on a transfer: its ID in the members register. */
export function depositReference(store: Store, participantId: string): string {
  return memberRegister(store).find((m) => m.participantId === participantId)?.memberId ?? participantId;
}

/** The segregated client-funds account members pay into. Illustrative details, not a real account. */
export const CLIENT_FUNDS_ACCOUNT = {
  bank: "Highlands Settlement Bank (simulated)",
  accountName: "KDCM Clearing: Client Funds (segregated)",
  number: "0100 2026 0001 (illustrative)",
  currency: "USD",
};

export const MAX_DEPOSIT_USD = 1_000_000;

function clientOf(ctx: Ctx, clientId?: string): string {
  if (ctx.actor.role !== "broker") return ctx.actor.participantId;
  if (!clientId) refuse("invalid", "Choose the client this transfer is for.");
  if (!ctx.find("brokerClients", (b) => b.brokerId === ctx.actor.participantId && b.clientId === clientId)) refuse("forbidden", "That participant is not your client.");
  return clientId!;
}

/** Demo stand-in for a member's bank transfer arriving at the client-funds account. */
export function notifyDeposit(ctx: Ctx, input: { amount: number; clientId?: string; reference?: string }): Deposit {
  ctx.authorize("funds.notifyDeposit");
  const pid = clientOf(ctx, input.clientId);
  const amount = cents(Number(input.amount));
  if (!(amount > 0)) refuse("invalid", "Enter an amount above zero.");
  if (amount > MAX_DEPOSIT_USD) refuse("invalid", `A single transfer in the demo is limited to US$${MAX_DEPOSIT_USD.toLocaleString("en-US")}.`);
  const acc = accountOf(ctx, pid);
  const d: Deposit = {
    id: ctx.id("dep"),
    ref: ctx.ref("DP"),
    accountId: acc.id,
    participantId: pid,
    amount,
    reference: (input.reference ?? "").trim() || depositReference(ctx.store, pid),
    payer: ctx.participant(pid).name,
    status: "incoming",
    receivedAt: ctx.now(),
  };
  const saved = ctx.save("deposits", d, "deposit.incoming", `${d.reference} US$${amount}`);
  // D52: the transfer reaches the bank statement at once; the reconciliation matches it.
  bankLine(ctx, { bankRef: `HSB-IN-${d.ref.slice(-6)}`, amount, reference: d.reference, narrative: `Transfer from ${d.payer}`, source: "deposit", depositId: d.id });
  return saved;
}

/** The settlement bank matches an incoming transfer by its reference and credits the member. */
export function creditDeposit(ctx: Ctx, id: string): Deposit {
  ctx.authorize("funds.creditDeposit");
  const d = ctx.get("deposits", id, "Deposit");
  if (d.status !== "incoming") refuse("duplicate", `${d.ref} is already credited.`);
  if (d.reference !== depositReference(ctx.store, d.participantId)) refuse("unmatched", `Reference ${d.reference} does not match the payer's member ID. It goes to the reconciliation exceptions queue, where two people must agree how to resolve it.`);
  const acc = ctx.get("accounts", d.accountId);
  const next = { ...acc, balance: cents(acc.balance + d.amount) };
  ctx.save("accounts", next, "account.credited", d.ref);
  entry(ctx, next, d.amount, "deposit", d.ref);
  return ctx.save("deposits", { ...d, status: "credited", creditedAt: ctx.now() }, "deposit.credited", `${d.reference} US$${d.amount}`);
}

export function withdrawalFee(ctx: Ctx): number {
  return cents(ctx.config.withdrawalFeeUsd ?? 0);
}

/** The most a member can have paid out: available funds less the fee. Held funds never leave. */
export function maxWithdrawal(a: Account, fee: number): number {
  return Math.max(0, cents(availableFunds(a) - fee));
}

/** Code shown by the simulated authenticator. Deterministic, so tests and the demo can read it. */
function oneTimeCode(seq: number): string {
  return String(100000 + ((seq * 7919 + 4513) % 900000));
}

const usd = (n: number) => `US$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface WithdrawalInput { amount?: number; all?: boolean; bankAccountId: string }

/** Step 1: request a withdrawal. The funds are held at once; nothing is paid until the code is confirmed. */
export function requestWithdrawal(ctx: Ctx, input: WithdrawalInput): Withdrawal {
  ctx.authorize("funds.withdraw");
  const pid = ctx.actor.participantId;

  const acc = accountOf(ctx, pid);
  const open = ctx.find("withdrawals", (w) => w.participantId === pid && w.status === "awaiting_code");
  if (open) refuse("pending", `Confirm or cancel ${open.ref} first.`);
  const dest = acc.bankAccounts?.find((b) => b.id === input.bankAccountId) ?? refuse("invalid", "Choose one of your registered bank accounts.");
  const fee = withdrawalFee(ctx);
  const max = maxWithdrawal(acc, fee);
  const amount = input.all ? max : cents(Number(input.amount));
  if (!(amount > 0)) refuse("funds", input.all ? "There is nothing available to withdraw." : "Enter an amount above zero.");
  if (amount > max) refuse("funds", `You can withdraw at most ${usd(max)}: your available balance less the ${usd(fee)} fee. Funds held for bids and trades cannot be withdrawn.`);
  const id = ctx.id("wd");
  const hold = placeHold(ctx, pid, amount + fee, { withdrawalId: id });
  const w: Withdrawal = {
    id,
    ref: ctx.ref("WD"),
    accountId: acc.id,
    participantId: pid,
    amount,
    fee,
    total: cents(amount + fee),
    bankAccountId: dest.id,
    status: "awaiting_code",
    code: oneTimeCode(ctx.store.nextSeq("otp")),
    attempts: 0,
    holdId: hold.id,
    requestedBy: ctx.actor.userId,
    requestedAt: ctx.now(),
  };
  return ctx.save("withdrawals", w, "withdrawal.requested", `${usd(amount)} to ${dest.bank} ${dest.number}`);
}

export const MAX_CODE_ATTEMPTS = 3;
export type ConfirmWithdrawalResult = { ok: true; withdrawal: Withdrawal } | { ok: false; reason: string; withdrawal: Withdrawal };

function ownOpen(ctx: Ctx, id: string): Withdrawal {
  ctx.authorize("funds.withdraw");
  const w = ctx.get("withdrawals", id, "Withdrawal");
  if (w.participantId !== ctx.actor.participantId) refuse("forbidden", "This withdrawal belongs to another member.");
  if (w.status !== "awaiting_code") refuse("invalid_transition", `${w.ref} is ${w.status === "completed" ? "already completed" : "cancelled"}.`);
  return w;
}

/**
 * Step 2: confirm with the one-time code. A wrong code is kept as an attempt (returned, not thrown,
 * so it is saved); the third wrong code cancels the withdrawal and releases the funds.
 */
export function confirmWithdrawal(ctx: Ctx, input: { id: string; code: string }): ConfirmWithdrawalResult {
  const w = ownOpen(ctx, input.id);
  if (String(input.code ?? "").trim() !== w.code) {
    const attempts = w.attempts + 1;
    if (attempts >= MAX_CODE_ATTEMPTS) {
      releaseHold(ctx, w.holdId, "Withdrawal cancelled: too many wrong codes");
      const cancelled = ctx.save("withdrawals", { ...w, attempts, status: "cancelled", cancelReason: "Too many wrong codes" }, "withdrawal.cancelled", "Too many wrong codes");
      return { ok: false, reason: `Too many wrong codes. ${w.ref} is cancelled and the funds are available again.`, withdrawal: cancelled };
    }
    const saved = ctx.save("withdrawals", { ...w, attempts }, "withdrawal.code_rejected", `Attempt ${attempts}`);
    const left = MAX_CODE_ATTEMPTS - attempts;
    return { ok: false, reason: `That code is not correct. ${left} attempt${left === 1 ? "" : "s"} left.`, withdrawal: saved };
  }
  const h = ctx.get("holds", w.holdId, "Hold");
  const acc = ctx.get("accounts", w.accountId);
  const next = { ...acc, balance: cents(acc.balance - w.total), held: cents(acc.held - h.amount) };
  ctx.save("accounts", next, "account.debited", w.ref);
  ctx.save("holds", { ...h, status: "captured" }, "hold.captured", w.ref);
  entry(ctx, next, -w.amount, "withdrawal", w.ref);
  if (w.fee > 0) entry(ctx, next, -w.fee, "fee", `${w.ref} fee`);
  const done = ctx.save("withdrawals", { ...w, status: "completed", completedAt: ctx.now(), bankRef: `HSB-OUT-${w.ref.slice(-6)}` }, "withdrawal.completed", `${usd(w.amount)} paid out`);
  // D52: the payout and the fee leave the client-funds account on the bank statement.
  bankLine(ctx, { bankRef: done.bankRef!, amount: -w.amount, reference: w.ref, narrative: "Withdrawal to the member's registered account", source: "withdrawal" });
  if (w.fee > 0) bankLine(ctx, { bankRef: `HSB-FEE-${w.ref.slice(-6)}`, amount: -w.fee, reference: `${w.ref} fee`, narrative: "Withdrawal fee to the KDCM house account", source: "fee_sweep" });
  return { ok: true, withdrawal: done };
}

export function cancelWithdrawal(ctx: Ctx, id: string): Withdrawal {
  const w = ownOpen(ctx, id);
  releaseHold(ctx, w.holdId, "Withdrawal cancelled");
  return ctx.save("withdrawals", { ...w, status: "cancelled", cancelReason: "Cancelled by the member" }, "withdrawal.cancelled", "Cancelled by the member");
}
