// D50: sealed reserve prices (PRD v2, change 1).
import { describe, expect, it } from "vitest";
import { addDays } from "../src/domain/clock";
import * as comp from "../src/domain/commands/compliance";
import * as listings from "../src/domain/commands/listings";
import * as sale from "../src/domain/commands/sale";
import * as trading from "../src/domain/commands/trading";
import { canSeeReserve, sealListing } from "../src/domain/reserve";
import { fresh, IDS, prepareHero, USERS } from "./helpers";

const sale49 = (f: ReturnType<typeof fresh>) => f.store.list("sessions").find((s) => s.name === "Sale 49")!;
const acct = (f: ReturnType<typeof fresh>, pid: string) => f.store.list("accounts").find((a) => a.participantId === pid)!;
const withWindow = (f: ReturnType<typeof fresh>, mins: number) => {
  const c = f.store.list("contracts").find((c) => c.contractId === "KDCM-COF-ARA-SPOT" && c.status === "approved")!;
  f.store.put("contracts", { ...c, sellerDecisionMins: mins });
};

describe("D50: who sees the reserve", () => {
  it("the seller, its agent and the exchange; never a buyer, the bank or the public", () => {
    const f = fresh();
    const seller = IDS.kiriti;
    const see = (role: string, participantId: string) => canSeeReserve(f.store, { role: role as never, participantId }, seller);
    expect(see("cooperative", seller)).toBe(true);
    expect(see("admin", "org-kdcm")).toBe(true);
    expect(see("compliance", "org-kdcm")).toBe(true);
    expect(see("buyer", IDS.easb)).toBe(false);
    expect(see("bank", "org-hsb")).toBe(false);
    expect(see("public", "x")).toBe(false);
    expect(see("cooperative", IDS.nyeri)).toBe(false);
    const agent = f.store.list("brokerClients").find((b) => b.clientId === seller);
    if (agent) expect(see("broker", agent.brokerId)).toBe(true);
  });
  it("a sealed listing carries no reserve field at all", () => {
    const f = fresh();
    const l = f.listing("KD-0413");
    const sealed = sealListing(f.store, { role: "buyer", participantId: IDS.easb }, l);
    expect("reservePrice" in sealed).toBe(false);
    expect(JSON.stringify(sealed)).not.toContain(String(l.reservePrice));
    expect(sealListing(f.store, { role: "cooperative", participantId: l.sellerId }, l).reservePrice).toBe(l.reservePrice);
  });
});

describe("D50: bids below the reserve", () => {
  it("are accepted without a message, and the lot closes as not sold with the gap for the seller only", () => {
    const f = fresh();
    const l = f.listing("KD-0413"); // reserve 290
    const r = trading.placeOrder(f.as(USERS.daniel), { listingId: l.id, price: 285, bags: 20 });
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/reserve/i);
    const heldBefore = acct(f, IDS.easb).held;
    expect(heldBefore).toBeGreaterThan(0);
    const { trades } = trading.closeSession(f.as(USERS.ops), sale49(f).id);
    expect(trades.filter((t) => t.listingId === l.id)).toEqual([]);
    const res = f.store.list("saleResults").find((x) => x.listingId === l.id)!;
    expect(res).toMatchObject({ outcome: "not_sold", bestBid: 285, reserve: 290, bagsSold: 0, bids: 1 });
    expect(res.clearingPrice).toBeUndefined();
    expect(acct(f, IDS.easb).held).toBe(0);
    expect(f.store.get("listings", l.id)!.status).toBe("published"); // offered again in the next sale
  });
  it("a sold lot records its clearing price", () => {
    const f = fresh();
    const l = f.listing("KD-0413");
    trading.placeOrder(f.as(USERS.daniel), { listingId: l.id, price: 300, bags: 64 });
    trading.closeSession(f.as(USERS.ops), sale49(f).id);
    expect(f.store.list("saleResults").find((x) => x.listingId === l.id)).toMatchObject({ outcome: "sold", clearingPrice: 300, bagsSold: 64 });
  });
  it("continuous trading fills at the bid, so trade prices never reveal the reserve", () => {
    const f = fresh();
    const c = f.store.list("contracts").find((c) => c.contractId === "KDCM-COF-ARA-SPOT" && c.status === "approved")!;
    f.store.put("contracts", { ...c, matchingMode: "continuous" });
    f.store.put("sessions", { ...sale49(f), mode: "continuous" });
    const l = f.listing("KD-0413");
    f.store.put("orders", { id: "ask-1", ref: "OR-ASK", participantId: l.sellerId, placedBy: USERS.peter, listingId: l.id, side: "sell", price: l.reservePrice, bags: l.bags, filledBags: 0, status: "open", placedAt: f.store.getConfig().clock, seq: 1 });
    const r = trading.placeOrder(f.as(USERS.daniel), { listingId: l.id, price: 297, bags: 10 });
    expect(r.ok && r.trades.map((t) => t.price)).toEqual([297]);
  });
});

describe("D50: seller decision window (off by default)", () => {
  it("is off by default: no decision is offered", () => {
    const f = fresh();
    const l = f.listing("KD-0413");
    trading.placeOrder(f.as(USERS.daniel), { listingId: l.id, price: 285, bags: 20 });
    trading.closeSession(f.as(USERS.ops), sale49(f).id);
    expect(f.store.list("saleResults").find((x) => x.listingId === l.id)!.outcome).toBe("not_sold");
  });
  it("keeps the bids held, and the seller can accept the best bid inside the window", () => {
    const f = fresh();
    withWindow(f, 60);
    const l = f.listing("KD-0413");
    trading.placeOrder(f.as(USERS.daniel), { listingId: l.id, price: 285, bags: 40 });
    trading.placeOrder(f.as(USERS.amina), { listingId: l.id, price: 280, bags: 40 });
    trading.closeSession(f.as(USERS.ops), sale49(f).id);
    const res = f.store.list("saleResults").find((x) => x.listingId === l.id)!;
    expect(res.outcome).toBe("awaiting_seller");
    expect(acct(f, IDS.easb).held).toBeGreaterThan(0);
    expect(() => sale.acceptBestBid(f.as(USERS.daniel), res.id)).toThrow(/role cannot do this/);
    expect(() => sale.acceptBestBid(f.as(USERS.david), res.id)).toThrow(/Only the seller/);
    const done = sale.acceptBestBid(f.as(USERS.peter), res.id);
    expect(done).toMatchObject({ outcome: "sold", decision: "accepted", clearingPrice: 285, bagsSold: 40 });
    const t = f.store.list("trades").filter((x) => x.listingId === l.id);
    expect(t.map((x) => [x.buyerId, x.bags, x.price])).toEqual([[IDS.easb, 40, 285]]);
    expect(acct(f, IDS.mombasa).held).toBe(0); // the lower bid is released
  });
  it("the seller can decline, and an undecided result lapses when the clock passes the window", () => {
    const f = fresh();
    withWindow(f, 60);
    const l = f.listing("KD-0413");
    trading.placeOrder(f.as(USERS.daniel), { listingId: l.id, price: 285, bags: 40 });
    trading.closeSession(f.as(USERS.ops), sale49(f).id);
    const res = f.store.list("saleResults").find((x) => x.listingId === l.id)!;
    comp.advanceClock(f.as(USERS.ops));
    expect(f.store.get("saleResults", res.id)).toMatchObject({ outcome: "not_sold", decision: "lapsed" });
    expect(acct(f, IDS.easb).held).toBe(0);
    expect(() => sale.acceptBestBid(f.as(USERS.peter), res.id)).toThrow(/already decided/);
  });
});

describe("D50: changing the reserve", () => {
  it("is allowed before the catalogue closes, refused while the sale runs, and only for the seller", () => {
    const f = fresh();
    const { receipt } = prepareHero(f);
    expect(receipt).toBeTruthy();
    const l = listings.createListing(f.as(USERS.grace), { lotId: "KD-0412", contractId: "KDCM-COF-ARA-SPOT", bags: 40, reservePrice: 320, validUntil: addDays(f.store.getConfig().clock, 14) });
    expect(() => sale.setReserve(f.as(USERS.daniel), l.id, 310)).toThrow(/role cannot do this/);
    expect(() => sale.setReserve(f.as(USERS.peter), l.id, 310)).toThrow(/Only the seller/);
    expect(() => sale.setReserve(f.as(USERS.grace), l.id, 310.5)).toThrow(/multiple of/);
    expect(sale.setReserve(f.as(USERS.grace), l.id, 310).reservePrice).toBe(310);
    listings.publishListing(f.as(USERS.ops), l.id);
    expect(() => sale.setReserve(f.as(USERS.grace), l.id, 305)).toThrow(/catalogue is closed while Sale 49 is running/);
    trading.closeSession(f.as(USERS.ops), sale49(f).id);
    expect(sale.setReserve(f.as(USERS.grace), l.id, 305).reservePrice).toBe(305);
    const ev = f.store.listAudit().filter((e) => e.action === "listing.reserve_changed");
    expect(ev).toHaveLength(2);
  });
});

describe("D50: price band without a prior trade uses the contract's reference price", () => {
  it("never the reserve", () => {
    const f = fresh();
    const c = f.store.list("contracts").find((c) => c.contractId === "KDCM-COF-ARA-SPOT" && c.status === "approved")!;
    const ctx = f.sys();
    expect(trading.priceBand(ctx, c, "TT")).toBeUndefined();
    const band = trading.priceBand(ctx, { ...c, referencePrice: 200 }, "TT")!;
    expect(band).toMatchObject({ reference: 200, lower: 180, upper: 220, tradeRef: "" });
  });
});
