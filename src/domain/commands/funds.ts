// Simulated segregated client accounts at the settlement bank.
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { cents } from "../money";
import type { Account, AccountEntry, FundsHold } from "../types";

export function accountOf(ctx: Ctx, participantId: string): Account {
  return ctx.find("accounts", (a) => a.participantId === participantId) ?? refuse("no_account", `${ctx.participant(participantId).name} has no settlement account.`);
}

export function availableFunds(a: Account): number {
  return cents(a.balance - a.held);
}

export function placeHold(ctx: Ctx, participantId: string, amount: number, ref: { orderId?: string; tradeId?: string; withdrawalId?: string }): FundsHold {
  const acc = accountOf(ctx, participantId);
  const hold: FundsHold = { id: ctx.id("hold"), accountId: acc.id, ...ref, amount: cents(amount), status: "active" };
  ctx.save("accounts", { ...acc, held: cents(acc.held + hold.amount) }, "account.hold_placed", `${hold.amount}`);
  return ctx.save("holds", hold, "hold.placed");
}

export function releaseHold(ctx: Ctx, holdId: string, note = "Released"): void {
  const h = ctx.get("holds", holdId, "Hold");
  if (h.status !== "active") return;
  const acc = ctx.get("accounts", h.accountId);
  ctx.save("accounts", { ...acc, held: cents(acc.held - h.amount) }, "account.hold_released", note);
  ctx.save("holds", { ...h, status: "released" }, "hold.released", note);
}

/** Resize an active hold (after a partial fill). */
export function resizeHold(ctx: Ctx, holdId: string, amount: number): void {
  const h = ctx.get("holds", holdId, "Hold");
  if (h.status !== "active") return;
  const acc = ctx.get("accounts", h.accountId);
  const next = cents(amount);
  ctx.save("accounts", { ...acc, held: cents(acc.held - h.amount + next) }, "account.hold_resized");
  ctx.save("holds", { ...h, amount: next }, "hold.resized");
}

export function entry(ctx: Ctx, acc: Account, amount: number, type: AccountEntry["type"], ref: string): void {
  ctx.save("accountEntries", { id: ctx.id("ae"), accountId: acc.id, at: ctx.now(), amount: cents(amount), type, ref }, "account.entry");
}

/** Turn a hold into a debit. */
export function captureHold(ctx: Ctx, holdId: string, ref: string): void {
  const h = ctx.get("holds", holdId, "Hold");
  if (h.status !== "active") refuse("invalid", "The funds hold is no longer active.");
  const acc = ctx.get("accounts", h.accountId);
  const next = { ...acc, balance: cents(acc.balance - h.amount), held: cents(acc.held - h.amount) };
  ctx.save("accounts", next, "account.debited", ref);
  ctx.save("holds", { ...h, status: "captured" }, "hold.captured", ref);
  entry(ctx, next, -h.amount, "trade_debit", ref);
}

export function credit(ctx: Ctx, participantId: string, amount: number, ref: string): void {
  const acc = accountOf(ctx, participantId);
  const next = { ...acc, balance: cents(acc.balance + amount) };
  ctx.save("accounts", next, "account.credited", ref);
  entry(ctx, next, amount, "trade_credit", ref);
}

/** Refund a captured payment when a settlement fails after payment. */
export function refund(ctx: Ctx, participantId: string, amount: number, ref: string): void {
  credit(ctx, participantId, amount, ref);
}
