// D49: funding a trading account and withdrawing from it.
import { describe, expect, it } from "vitest";
import * as cash from "../src/domain/commands/cash";
import * as trading from "../src/domain/commands/trading";
import { reconcile } from "../src/domain/queries";
import { fresh, IDS, USERS } from "./helpers";

const easb = (f: ReturnType<typeof fresh>) => f.store.list("accounts").find((a) => a.participantId === IDS.easb)!;

describe("Deposits (D49)", () => {
  it("credits a transfer only when the bank matches the member's reference", () => {
    const f = fresh();
    const before = easb(f).balance;
    const d = cash.notifyDeposit(f.as(USERS.daniel), { amount: 5000 });
    expect(d).toMatchObject({ status: "incoming", reference: cash.depositReference(f.store, IDS.easb), amount: 5000 });
    expect(d.reference).toMatch(/^KDCM-TM-\d{3}$/);
    expect(easb(f).balance).toBe(before); // not yet credited
    expect(() => cash.creditDeposit(f.as(USERS.daniel), d.id)).toThrow(/role cannot do this/);
    cash.creditDeposit(f.as(USERS.esther), d.id);
    expect(easb(f).balance).toBe(before + 5000);
    expect(() => cash.creditDeposit(f.as(USERS.esther), d.id)).toThrow("already credited");
    expect(reconcile(f.store, [], "2026-12-08").accounts.every((a) => a.ok)).toBe(true);
  });

  it("lets a broker notify a transfer for its own client only", () => {
    const f = fresh();
    expect(cash.notifyDeposit(f.as(USERS.brian), { amount: 1000, clientId: IDS.mombasa }).participantId).toBe(IDS.mombasa);
    expect(() => cash.notifyDeposit(f.as(USERS.brian), { amount: 1000, clientId: IDS.easb })).toThrow("not your client");
    expect(() => cash.notifyDeposit(f.as(USERS.daniel), { amount: 0 })).toThrow("above zero");
  });
});

describe("Withdrawals (D49)", () => {
  it("pays out after the one-time code, debiting the amount and the fee", () => {
    const f = fresh();
    const fee = f.store.getConfig().withdrawalFeeUsd!;
    const before = easb(f).balance;
    const w = cash.requestWithdrawal(f.as(USERS.daniel), { amount: 1000, bankAccountId: "ba-easb-usd" });
    expect(w).toMatchObject({ status: "awaiting_code", amount: 1000, fee, total: 1000 + fee });
    expect(easb(f).held).toBe(1000 + fee); // held until confirmed
    const bad = cash.confirmWithdrawal(f.as(USERS.daniel), { id: w.id, code: "000000" });
    expect(bad).toMatchObject({ ok: false, reason: "That code is not correct. 2 attempts left." });
    const ok = cash.confirmWithdrawal(f.as(USERS.daniel), { id: w.id, code: w.code });
    expect(ok.ok && ok.withdrawal.status).toBe("completed");
    expect(easb(f)).toMatchObject({ balance: before - 1000 - fee, held: 0 });
    expect(reconcile(f.store, [], "2026-12-08").accounts.every((a) => a.ok)).toBe(true);
  });

  it("withdraw all pays the available balance less the fee, never held funds", () => {
    const f = fresh();
    const fee = f.store.getConfig().withdrawalFeeUsd!;
    const listing = f.store.list("listings").find((l) => l.status === "published" && l.lotId === "KD-0418")!;
    trading.placeOrder(f.as(USERS.daniel), { listingId: listing.id, price: 305, bags: 10 });
    const acc = easb(f);
    expect(acc.held).toBeGreaterThan(0);
    const w = cash.requestWithdrawal(f.as(USERS.daniel), { all: true, bankAccountId: "ba-easb-kes" });
    expect(w.amount).toBe(acc.balance - acc.held - fee);
    expect(() => cash.requestWithdrawal(f.as(USERS.daniel), { amount: 1, bankAccountId: "ba-easb-usd" })).toThrow(`Confirm or cancel ${w.ref} first.`);
    cash.cancelWithdrawal(f.as(USERS.daniel), w.id);
    expect(easb(f).held).toBe(acc.held);
    expect(() => cash.requestWithdrawal(f.as(USERS.daniel), { amount: acc.balance, bankAccountId: "ba-easb-usd" })).toThrow(/at most .* cannot be withdrawn/);
  });

  it("refuses an unregistered bank account, another member's withdrawal and a suspended member", () => {
    const f = fresh();
    expect(() => cash.requestWithdrawal(f.as(USERS.daniel), { amount: 10, bankAccountId: "ba-tana-usd" })).toThrow("registered bank accounts");
    const w = cash.requestWithdrawal(f.as(USERS.daniel), { amount: 10, bankAccountId: "ba-easb-usd" });
    expect(() => cash.confirmWithdrawal(f.as(USERS.hassan), { id: w.id, code: w.code })).toThrow("another member");
    const tana = f.store.get("participants", IDS.tana)!;
    f.store.put("participants", { ...tana, status: "suspended" });
    expect(() => cash.requestWithdrawal(f.as(USERS.hassan), { amount: 10, bankAccountId: "ba-tana-usd" })).toThrow("can only view");
  });

  it("cancels after three wrong codes and releases the funds", () => {
    const f = fresh();
    const w = cash.requestWithdrawal(f.as(USERS.daniel), { amount: 500, bankAccountId: "ba-easb-usd" });
    cash.confirmWithdrawal(f.as(USERS.daniel), { id: w.id, code: "1" });
    cash.confirmWithdrawal(f.as(USERS.daniel), { id: w.id, code: "2" });
    const r = cash.confirmWithdrawal(f.as(USERS.daniel), { id: w.id, code: "3" });
    expect(r).toMatchObject({ ok: false, withdrawal: { status: "cancelled" } });
    expect(easb(f).held).toBe(0);
  });
});
