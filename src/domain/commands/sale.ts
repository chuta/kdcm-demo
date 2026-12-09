// D50: sealed reserve prices. Sale results, the seller decision window and reserve changes.
// The reserve is known only to the seller, the seller's agent and the exchange; nothing here
// tells a buyer why a lot did not sell.
import { addMinutes } from "../clock";
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { clearCallAuction, isOnStep } from "../matching";
import { usd } from "../money";
import type { Listing, Order, SaleResult, TradingSession } from "../types";
import { releaseHold } from "./funds";
import { activeSession, executeFill } from "./trading";

const LIVE: Order["status"][] = ["open", "partially_filled"];

function liveBids(ctx: Ctx, listingId: string, sessionId: string): Order[] {
  return ctx.filter("orders", (o) => o.listingId === listingId && o.side === "buy" && o.sessionId === sessionId && LIVE.includes(o.status));
}

function expireBids(ctx: Ctx, bids: Order[], why: string): void {
  for (const o of bids) {
    const cur = ctx.get("orders", o.id);
    if (!LIVE.includes(cur.status)) continue;
    if (cur.holdId) releaseHold(ctx, cur.holdId, why);
    ctx.save("orders", { ...cur, status: "expired" }, "order.expired", why);
  }
}

/**
 * Record each listing's outcome when a session closes. Called by closeSession after the auction
 * has run (call mode) or at the end of continuous trading. `soldBags` and `price` are what traded
 * in this session; `bestBid` is the highest bid the listing received.
 * Returns true when the listing awaits the seller's decision (its bids must stay open).
 */
export function recordSaleResult(ctx: Ctx, s: TradingSession, l: Listing, offered: number, soldBags: number, price: number | undefined, bestBid: number | undefined, bids: number): boolean {
  const contract = ctx.get("contracts", l.contractSpecId);
  const window = contract.matchingMode === "call" ? contract.sellerDecisionMins ?? 0 : 0;
  const awaiting = soldBags === 0 && bestBid !== undefined && bestBid < l.reservePrice && window > 0 && ctx.get("listings", l.id).status === "published";
  const r: SaleResult = {
    id: ctx.id("sr"),
    sessionId: s.id,
    sessionName: s.name,
    listingId: l.id,
    lotId: l.lotId,
    sellerId: l.sellerId,
    contractId: l.contractId,
    outcome: soldBags > 0 ? "sold" : awaiting ? "awaiting_seller" : "not_sold",
    bagsOffered: offered,
    bagsSold: soldBags,
    clearingPrice: soldBags > 0 ? price : undefined,
    bestBid,
    reserve: l.reservePrice,
    bids,
    decisionUntil: awaiting ? addMinutes(ctx.now(), window) : undefined,
    at: ctx.now(),
  };
  ctx.save("saleResults", r, `sale.${r.outcome}`, `${l.lotId} in ${s.name}`);
  return awaiting;
}

function pendingResult(ctx: Ctx, resultId: string): SaleResult {
  const r = ctx.get("saleResults", resultId, "Sale result");
  if (r.outcome !== "awaiting_seller") refuse("invalid_transition", `The ${r.sessionName} result for ${r.lotId} is already decided.`);
  return r;
}

function assertSeller(ctx: Ctx, sellerId: string, what: string): void {
  if (ctx.actor.role === "admin") return;
  if (ctx.actor.participantId === sellerId) return;
  if (ctx.actor.role === "broker" && ctx.find("brokerClients", (b) => b.brokerId === ctx.actor.participantId && b.clientId === sellerId)) return;
  refuse("forbidden", `Only the seller or its agent can ${what}.`);
}

/** The seller accepts the best bid below its reserve, inside the decision window. */
export function acceptBestBid(ctx: Ctx, resultId: string): SaleResult {
  ctx.authorize("sale.decide");
  const r = pendingResult(ctx, resultId);
  assertSeller(ctx, r.sellerId, "accept a bid");
  if (r.decisionUntil! < ctx.now()) refuse("expired", `The decision window for ${r.lotId} closed at ${r.decisionUntil}.`);
  const l = ctx.get("listings", r.listingId);
  if (l.status !== "published") refuse("listing_closed", `Listing ${l.ref} is ${l.status}; it can no longer be sold.`);
  const bids = liveBids(ctx, l.id, r.sessionId);
  const best = Math.max(...bids.map((b) => b.price));
  if (!bids.length || best !== r.bestBid) refuse("invalid", "The best bid is no longer available.");
  // Only bids at the best price fill, at that price, in time priority.
  const top = bids.filter((b) => b.price === best);
  const result = clearCallAuction(l.remainingBags, best, top.map((o) => ({ id: o.id, price: o.price, bags: o.bags - o.filledBags, seq: o.seq })));
  let sold = 0;
  for (const f of result.fills) {
    executeFill(ctx, ctx.get("listings", l.id), ctx.get("orders", f.orderId), f.bags, f.price);
    sold += f.bags;
  }
  expireBids(ctx, liveBids(ctx, l.id, r.sessionId), `${r.sessionName}: seller accepted the best bid`);
  return ctx.save("saleResults", { ...r, outcome: "sold", bagsSold: sold, clearingPrice: best, decision: "accepted", decidedAt: ctx.now() }, "sale.accepted_below_reserve", `${r.lotId}: ${sold} bags at ${usd(best)}`);
}

/** The seller declines: the lot is not sold and the bids' funds are released. */
export function declineBestBid(ctx: Ctx, resultId: string): SaleResult {
  ctx.authorize("sale.decide");
  const r = pendingResult(ctx, resultId);
  assertSeller(ctx, r.sellerId, "decline a bid");
  return closeUndecided(ctx, r, "declined");
}

function closeUndecided(ctx: Ctx, r: SaleResult, decision: "declined" | "lapsed"): SaleResult {
  expireBids(ctx, liveBids(ctx, r.listingId, r.sessionId), `${r.sessionName}: lot not sold`);
  return ctx.save("saleResults", { ...r, outcome: "not_sold", decision, decidedAt: ctx.now() }, `sale.${decision}`, r.lotId);
}

/** Sweep run when the demo clock moves: undecided results past their window become "not sold". */
export function lapseSellerDecisions(ctx: Ctx): SaleResult[] {
  const now = ctx.now();
  return ctx
    .filter("saleResults", (r) => r.outcome === "awaiting_seller" && (r.decisionUntil! < now || ctx.get("listings", r.listingId).status !== "published"))
    .map((r) => closeUndecided(ctx, r, "lapsed"));
}

/** The seller (or its agent) changes the reserve until the catalogue closes, i.e. while no sale is running. */
export function setReserve(ctx: Ctx, listingId: string, price: number): Listing {
  ctx.authorize("listing.setReserve");
  const l = ctx.get("listings", listingId, "Listing");
  assertSeller(ctx, l.sellerId, "change the reserve");
  if (!["draft", "pending_approval", "published"].includes(l.status)) refuse("listing_closed", `Listing ${l.ref} is ${l.status.replace(/_/g, " ")}.`);
  const s = activeSession(ctx, l.contractId);
  if (s && l.status === "published") refuse("catalogue_closed", `The catalogue is closed while ${s.name} is running. Change the reserve after the sale.`);
  if (ctx.find("saleResults", (r) => r.listingId === l.id && r.outcome === "awaiting_seller")) refuse("invalid", "Decide on the pending bid first.");
  const contract = ctx.get("contracts", l.contractSpecId);
  if (!isOnStep(price, contract.priceStep)) refuse("price_step", `The reserve must be a multiple of ${usd(contract.priceStep)}.`);
  if (price === l.reservePrice) refuse("invalid", "That is already the reserve.");
  const ask = ctx.find("orders", (o) => o.listingId === l.id && o.side === "sell" && LIVE.includes(o.status));
  if (ask) ctx.save("orders", { ...ask, price }, "order.repriced", "Seller changed the reserve");
  return ctx.save("listings", { ...l, reservePrice: price }, "listing.reserve_changed", "Reserve changed (value restricted)");
}
