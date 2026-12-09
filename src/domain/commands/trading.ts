// Sessions, orders, pre-trade checks and trade execution (M7, rules 6, 7, 8, 13).
import { eatDate, settlementDeadline } from "../clock";
import { assertParticipantActive, type Ctx } from "../context";
import { DomainError, refuse } from "../errors";
import { computeFees, toKes } from "../fees";
import { clearCallAuction, isOnStep, matchContinuous } from "../matching";
import { cents, usd } from "../money";
import { assertTransition } from "../stateMachines";
import type { ContractSpec, Listing, Order, SurveillanceAlert, Trade, TradingSession } from "../types";
import { accountOf, availableFunds, placeHold, releaseHold, resizeHold } from "./funds";
import { endListing } from "./listings";
import { recordSaleResult } from "./sale";
import { setInventoryState } from "./warehouse";

// ---------- Sessions ----------

export function activeSession(ctx: Ctx, contractId: string): TradingSession | undefined {
  return ctx.find("sessions", (s) => s.contractId === contractId && s.status !== "closed");
}

export function openSession(ctx: Ctx, contractId: string): TradingSession {
  ctx.authorize("session.open");
  if (ctx.config.sandbox.killSwitch) refuse("kill_switch", "The kill switch is on. Turn it off before opening a session.");
  if (activeSession(ctx, contractId)) refuse("duplicate", `A session for ${contractId} is already open.`);
  const contract = ctx.find("contracts", (c) => c.contractId === contractId && c.status === "approved") ?? refuse("not_found", `Contract ${contractId} has no approved version.`);
  const n = ctx.store.nextSeq("sale:" + contractId);
  const s: TradingSession = { id: ctx.id("ses"), name: `Sale ${n}`, contractId, mode: contract.matchingMode, status: "closed" };
  assertTransition("session", "closed", "open");
  return ctx.save("sessions", { ...s, status: "open", openedAt: ctx.now() }, "session.opened");
}

function setSession(ctx: Ctx, s: TradingSession, to: TradingSession["status"], action: string, extra: Partial<TradingSession> = {}) {
  assertTransition("session", s.status, to, s.name);
  return ctx.save("sessions", { ...s, ...extra, status: to }, action);
}

export function haltSession(ctx: Ctx, sessionId: string, reason = "Halted"): TradingSession {
  ctx.authorize("session.halt");
  return setSession(ctx, ctx.get("sessions", sessionId, "Session"), "halted", "session.halted");
}

export function resumeSession(ctx: Ctx, sessionId: string): TradingSession {
  ctx.authorize("session.resume");
  if (ctx.config.sandbox.killSwitch) refuse("kill_switch", "The kill switch is on. Turn it off before resuming.");
  return setSession(ctx, ctx.get("sessions", sessionId, "Session"), "open", "session.resumed");
}

/** Rule 13: the kill switch halts every session and refuses all new orders at once. */
export function setKillSwitch(ctx: Ctx, on: boolean): void {
  ctx.authorize("market.killSwitch");
  const cfg = ctx.config;
  ctx.store.putConfig({ ...cfg, sandbox: { ...cfg.sandbox, killSwitch: on } });
  ctx.audit(on ? "market.kill_switch_on" : "market.kill_switch_off", "config", "sandbox", undefined, { killSwitch: on });
  if (on) for (const s of ctx.filter("sessions", (s) => s.status === "open")) setSession(ctx, s, "halted", "session.halted", {});
}

/**
 * Close a session. In call mode this runs the auction for every listing in the sale.
 * D50: every listing in the sale gets a result: sold, not sold, or awaiting the seller's decision.
 */
export function closeSession(ctx: Ctx, sessionId: string): { session: TradingSession; trades: Trade[] } {
  ctx.authorize("session.close");
  const s = ctx.get("sessions", sessionId, "Session");
  if (s.status === "closed") refuse("invalid_transition", `${s.name} is already closed.`);
  const trades: Trade[] = [];
  const bidsIn = (l: Listing) => ctx.filter("orders", (o) => o.listingId === l.id && o.side === "buy" && o.sessionId === s.id && ["open", "partially_filled"].includes(o.status));
  const inSale = (l: Listing) => l.status === "published" || (s.mode === "continuous" && !!ctx.find("orders", (o) => o.listingId === l.id && o.side === "buy" && o.sessionId === s.id));
  for (const l of ctx.filter("listings", (l) => l.contractId === s.contractId && inSale(l))) {
    const bids = bidsIn(l);
    const placed = ctx.filter("orders", (o) => o.listingId === l.id && o.side === "buy" && o.sessionId === s.id && o.status !== "rejected");
    const bestBid = placed.length ? Math.max(...placed.map((o) => o.price)) : undefined;
    let sold: Trade[];
    let offered = l.remainingBags;
    if (s.mode === "call") {
      sold = [];
      if (bids.length) {
        const result = clearCallAuction(l.remainingBags, l.reservePrice, bids.map((o) => ({ id: o.id, price: o.price, bags: o.bags - o.filledBags, seq: o.seq })));
        for (const f of result.fills) sold.push(executeFill(ctx, ctx.get("listings", l.id), ctx.get("orders", f.orderId), f.bags, f.price));
      }
    } else {
      const ids = new Set(placed.map((o) => o.id));
      sold = ctx.filter("trades", (t) => ids.has(t.buyOrderId));
      offered += sold.reduce((n, t) => n + t.bags, 0);
    }
    trades.push(...(s.mode === "call" ? sold : []));
    const soldBags = sold.reduce((n, t) => n + t.bags, 0);
    const price = soldBags ? cents(sold.reduce((v, t) => v + t.price * t.bags, 0) / soldBags) : undefined;
    const awaiting = recordSaleResult(ctx, s, l, offered, soldBags, price, bestBid, placed.length);
    if (awaiting) continue; // bids and their funds stay held until the seller decides
    for (const o of bidsIn(ctx.get("listings", l.id))) {
      if (o.holdId) releaseHold(ctx, o.holdId, `${s.name} closed`);
      ctx.save("orders", { ...o, status: "expired" }, "order.expired", `${s.name} closed`);
    }
  }
  const session = setSession(ctx, ctx.get("sessions", s.id), "closed", "session.closed", { closedAt: ctx.now() });
  return { session, trades };
}

// ---------- Orders ----------

export interface PlaceOrderInput {
  listingId: string;
  price: number;
  bags: number;
  clientId?: string; // required when a broker places the order
}

export type OrderResult = { ok: true; order: Order; trades: Trade[]; alerts: SurveillanceAlert[] } | { ok: false; order: Order; reason: string; alerts: SurveillanceAlert[] };

function raiseAlert(ctx: Ctx, a: Omit<SurveillanceAlert, "id" | "status" | "raisedAt">): SurveillanceAlert {
  return ctx.save("alerts", { id: ctx.id("al"), status: "open", raisedAt: ctx.now(), ...a }, `alert.${a.rule}`, a.detail);
}

/** Bags a participant holds or is bidding for, per commodity (for position limits). */
function positionBags(ctx: Ctx, participantId: string, commodityId: string): number {
  const inCommodity = (lotId: string) => ctx.get("categories", ctx.get("lots", lotId).categoryId).commodityId === commodityId;
  const held = ctx.filter("receipts", (r) => r.holderId === participantId && r.status !== "cancelled" && inCommodity(r.lotId)).reduce((s, r) => s + r.bags, 0);
  const bidding = ctx
    .filter("orders", (o) => o.participantId === participantId && o.side === "buy" && ["open", "partially_filled"].includes(o.status))
    .filter((o) => inCommodity(ctx.get("listings", o.listingId).lotId))
    .reduce((s, o) => s + o.bags - o.filledBags, 0);
  return held + bidding;
}

export interface PriceBand { grade: string; reference: number; lower: number; upper: number; tradeRef: string }

/**
 * Today's price limits for a grade (D41). The reference is the last trade of the grade before
 * today (EAT); the band is ±priceLimitPct of it, rounded inward to the price step.
 * No reference trade or a zero limit: no band.
 */
export function priceBand(ctx: Ctx, contract: ContractSpec, grade: string): PriceBand | undefined {
  if (!contract.priceLimitPct) return undefined;
  const today = eatDate(ctx.now());
  const failed = new Set(ctx.filter("settlements", (s) => s.status === "failed").map((s) => s.tradeId));
  const ref = ctx
    .filter("trades", (t) => t.grade === grade && eatDate(t.executedAt) < today && !failed.has(t.id))
    .sort((a, b) => b.executedAt.localeCompare(a.executedAt) || b.ref.localeCompare(a.ref))[0];
  // D50: with no trade of the grade yet, the contract's reference price, never the reserve.
  const reference = ref?.price ?? contract.referencePrice;
  if (!reference) return undefined;
  const step = contract.priceStep;
  const lower = Math.round(Math.ceil((reference * (1 - contract.priceLimitPct)) / step - 1e-9) * step * 100) / 100;
  const upper = Math.round(Math.floor((reference * (1 + contract.priceLimitPct)) / step + 1e-9) * step * 100) / 100;
  return { grade, reference, lower, upper, tradeRef: ref?.ref ?? "" };
}

/**
 * Pre-trade checks, in the order of DECISIONS D18. Throws the first failure as a DomainError.
 * Returns the buyer total to hold.
 */
export function preTradeCheck(ctx: Ctx, clientId: string, brokerId: string | undefined, l: Listing, price: number, bags: number, alerts: SurveillanceAlert[]): number {
  const client = ctx.participant(clientId);
  // 1. Participants approved; broker authorized for this client, disclosure acknowledged.
  assertParticipantActive(client);
  if (brokerId) {
    assertParticipantActive(ctx.participant(brokerId));
    const link = ctx.find("brokerClients", (b) => b.brokerId === brokerId && b.clientId === clientId);
    if (!link) refuse("broker_not_authorized", `${ctx.participant(brokerId).name} is not authorized to trade for ${client.name}.`);
    if (!link.riskDisclosureAckAt) refuse("risk_disclosure", `${client.name} must acknowledge the risk disclosure before a first order.`);
  }
  // 2. Market and session open.
  const cfg = ctx.config;
  if (cfg.sandbox.killSwitch) refuse("kill_switch", "Trading is stopped: the kill switch is on.");
  if (l.status !== "published") refuse("listing_closed", `Listing ${l.ref} is not open for bids (${l.status.replace(/_/g, " ")}).`);
  if (!cfg.sandbox.openContractIds.includes(l.contractId)) refuse("sandbox_closed", `${l.contractId} is not open for trading in this sandbox test.`);
  const s = activeSession(ctx, l.contractId);
  if (!s) refuse("session_closed", `No trading session is open for ${l.contractId}.`);
  if (s.status === "halted") refuse("session_halted", `Trading in ${s.name} is halted.`);
  // 3. Price step (rule 8).
  const contract = ctx.get("contracts", l.contractSpecId);
  if (!isOnStep(price, contract.priceStep)) refuse("price_step", `Price must be a multiple of ${usd(contract.priceStep)}.`);
  // 3a. Daily price limits (D41): a band around the last price of the grade before today.
  const band = priceBand(ctx, contract, ctx.get("lots", l.lotId).grade);
  if (band && (price < band.lower || price > band.upper)) {
    const basis = band.tradeRef ? `the last ${band.grade} price before today` : `the contract's reference price`;
    refuse("price_limit", `${usd(price)} is outside today's price limits of ${usd(band.lower)} to ${usd(band.upper)} (±${Math.round(contract.priceLimitPct * 100)}% of ${usd(band.reference)}, ${basis}).`);
  }
  // 4. Quantity.
  if (!Number.isInteger(bags) || bags < 1) refuse("quantity", "Quantity must be a whole number of bags.");
  if (bags > l.remainingBags) refuse("quantity", `Only ${l.remainingBags} bags remain on listing ${l.ref}.`);
  // 5. Participant limits.
  const value = cents(price * bags);
  const maxValue = ctx.find("limits", (x) => x.participantId === clientId && x.type === "max_order_value");
  if (maxValue && value > maxValue.value) {
    alerts.push(raiseAlert(ctx, { rule: "limit_breach", participantId: clientId, severity: "medium", detail: `Order value ${usd(value)} exceeds limit ${usd(maxValue.value)}` }));
    refuse("limit", `Order value ${usd(value)} exceeds your limit of ${usd(maxValue.value)}.`);
  }
  const commodityId = contract.commodityId;
  const posLimit = ctx.find("limits", (x) => x.participantId === clientId && x.type === "position_bags" && (!x.commodityId || x.commodityId === commodityId));
  if (posLimit) {
    const pos = positionBags(ctx, clientId, commodityId);
    if (pos + bags > posLimit.value) {
      alerts.push(raiseAlert(ctx, { rule: "limit_breach", participantId: clientId, severity: "medium", detail: `Position ${pos + bags} bags exceeds limit ${posLimit.value}` }));
      refuse("limit", `This order would take your position to ${pos + bags} bags, over your limit of ${posLimit.value}.`);
    }
  }
  // 6. Sandbox caps.
  if (value > cfg.sandbox.maxTransactionUsd) refuse("sandbox_cap", `Order value ${usd(value)} exceeds the sandbox cap of ${usd(cfg.sandbox.maxTransactionUsd)} per transaction.`);
  const traded = ctx.filter("trades", (t) => t.executedAt >= cfg.sandbox.testStart).reduce((sum, t) => sum + t.value, 0);
  if (traded + value > cfg.sandbox.aggregateCapUsd) refuse("sandbox_cap", `The sandbox test's volume cap of ${usd(cfg.sandbox.aggregateCapUsd)} would be exceeded.`);
  // 7. Funds (rule 6).
  const fees = computeFees(price, bags, cfg.fees, !!brokerId);
  const avail = availableFunds(accountOf(ctx, clientId));
  if (fees.buyerTotal > avail) refuse("funds", `Insufficient funds: this order needs ${usd(fees.buyerTotal)} including fees; ${usd(avail)} is available.`);
  // 8. Self-trade (rule 7).
  if (l.sellerId === clientId) {
    alerts.push(raiseAlert(ctx, { rule: "self_trade", participantId: clientId, severity: "high", detail: `${client.name} bid on its own listing ${l.ref}${brokerId ? ` through ${ctx.participant(brokerId).name}` : ""}` }));
    refuse("self_trade", `${client.name} cannot buy its own lot (self-trade). A surveillance alert has been raised.`);
  }
  return fees.buyerTotal;
}

export function placeOrder(ctx: Ctx, input: PlaceOrderInput): OrderResult {
  ctx.authorize("order.place");
  const isBroker = ctx.actor.role === "broker";
  if (isBroker && !input.clientId) refuse("invalid", "Choose the client this order is for.");
  const clientId = isBroker ? input.clientId! : ctx.actor.participantId;
  const brokerId = isBroker ? ctx.actor.participantId : undefined;
  const l = ctx.get("listings", input.listingId, "Listing");
  const order: Order = {
    id: ctx.id("ord"),
    ref: ctx.ref("OR"),
    participantId: clientId,
    brokerId,
    placedBy: ctx.actor.userId,
    listingId: l.id,
    sessionId: activeSession(ctx, l.contractId)?.id,
    side: "buy",
    price: Number(input.price),
    bags: Number(input.bags),
    filledBags: 0,
    status: "open",
    placedAt: ctx.now(),
    seq: ctx.store.nextSeq("orderSeq"),
  };
  const alerts: SurveillanceAlert[] = [];
  let hold: number;
  try {
    hold = preTradeCheck(ctx, clientId, brokerId, l, order.price, order.bags, alerts);
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    // Refused orders are kept, with the reason, in the order history and audit trail.
    const rejected = ctx.save("orders", { ...order, status: "rejected", rejectReason: e.message, rejectCode: e.code }, "order.rejected", e.message);
    return { ok: false, order: rejected, reason: e.message, alerts };
  }
  // Price-deviation alert: accepted, but flagged for compliance.
  const lastTrade = ctx.filter("trades", (t) => t.grade === ctx.get("lots", l.lotId).grade).sort((a, b) => b.executedAt.localeCompare(a.executedAt))[0];
  if (lastTrade && Math.abs(order.price - lastTrade.price) / lastTrade.price > ctx.config.priceDeviationPct) {
    alerts.push(raiseAlert(ctx, { rule: "price_deviation", participantId: clientId, orderId: order.id, severity: "low", detail: `Bid ${usd(order.price)} is more than ${Math.round(ctx.config.priceDeviationPct * 100)}% from the last ${lastTrade.grade} price ${usd(lastTrade.price)}` }));
  }
  const h = placeHold(ctx, clientId, hold, { orderId: order.id });
  let saved = ctx.save("orders", { ...order, holdId: h.id }, "order.placed");
  const trades: Trade[] = [];
  const contract = ctx.get("contracts", l.contractSpecId);
  if (contract.matchingMode === "continuous") {
    const ask = ctx.find("orders", (o) => o.listingId === l.id && o.side === "sell" && ["open", "partially_filled"].includes(o.status));
    const m = ask && matchContinuous({ price: ask.price, bags: ask.bags - ask.filledBags }, { price: saved.price, bags: saved.bags });
    if (m) {
      trades.push(executeFill(ctx, l, saved, m.bags, m.price));
      saved = ctx.get("orders", saved.id);
    }
  }
  return { ok: true, order: saved, trades, alerts };
}

export function cancelOrder(ctx: Ctx, orderId: string): Order {
  ctx.authorize("order.cancel");
  const o = ctx.get("orders", orderId, "Order");
  const mine = o.participantId === ctx.actor.participantId || o.brokerId === ctx.actor.participantId;
  if (!mine) refuse("forbidden", "You can only cancel your own orders.");
  assertTransition("order", o.status, "cancelled", `Order ${o.ref}`);
  if (o.holdId) releaseHold(ctx, o.holdId, "Order cancelled");
  return ctx.save("orders", { ...o, status: "cancelled" }, "order.cancelled");
}

export function acknowledgeRiskDisclosure(ctx: Ctx, brokerId: string, clientId: string): void {
  ctx.authorize("broker.acknowledgeDisclosure");
  const link = ctx.find("brokerClients", (b) => b.brokerId === brokerId && b.clientId === clientId) ?? refuse("broker_not_authorized", "This broker is not authorized for this client.");
  if (ctx.actor.participantId !== brokerId && ctx.actor.participantId !== clientId) refuse("forbidden", "Only the broker or the client can record this.");
  ctx.save("brokerClients", { ...link, riskDisclosureAckAt: ctx.now() }, "broker.risk_disclosure_acknowledged");
}

// ---------- Execution ----------

/** Execute one fill: trade, fees, inventory, holds, and the settlement record (M8). */
export function executeFill(ctx: Ctx, l: Listing, buy: Order, bags: number, price: number): Trade {
  const cfg = ctx.config;
  const contract = ctx.get("contracts", l.contractSpecId);
  const lot = ctx.get("lots", l.lotId);
  const fees = computeFees(price, bags, cfg.fees, !!buy.brokerId);

  // Inventory: the whole record trades, or a traded portion is split off.
  const inv = ctx.get("inventory", l.inventoryId);
  let tradedInvId = inv.id;
  const tradeId = ctx.id("tr");
  if (bags >= inv.bags) {
    setInventoryState(ctx, inv, "traded", `Traded ${bags} bags`, { tradeId });
  } else {
    const kg = Math.round((inv.netKg * bags) / inv.bags);
    const child = {
      ...inv, id: ctx.id("inv"), parentId: inv.id, bags, netKg: kg, state: "traded" as const, tradeId,
      movements: [{ at: ctx.now(), type: "traded", note: `Split from ${inv.id}: ${bags} bags traded`, by: ctx.actor.userId }],
    };
    ctx.save("inventory", child, "inventory.split");
    ctx.save("inventory", { ...inv, bags: inv.bags - bags, netKg: inv.netKg - kg, movements: [...inv.movements, { at: ctx.now(), type: "split", note: `${bags} bags split off for trade`, by: ctx.actor.userId }] }, "inventory.split");
    tradedInvId = child.id;
  }

  const trade: Trade = {
    id: tradeId,
    ref: ctx.ref("TR"),
    listingId: l.id,
    lotId: l.lotId,
    contractSpecId: contract.id,
    buyOrderId: buy.id,
    sellOrderId: ctx.find("orders", (o) => o.listingId === l.id && o.side === "sell" && ["open", "partially_filled"].includes(o.status))?.id,
    buyerId: buy.participantId,
    sellerId: l.sellerId,
    brokerId: buy.brokerId,
    grade: lot.grade,
    price,
    bags,
    value: fees.value,
    fees: fees.lines,
    buyerTotal: fees.buyerTotal,
    sellerNet: fees.sellerNet,
    executedAt: ctx.now(),
    inventoryId: tradedInvId,
    sandbox: ctx.now() >= cfg.sandbox.testStart,
  };
  ctx.save("trades", trade, "trade.executed");

  // Buyer funds: move the trade amount from the order hold to a trade hold.
  const filled = buy.filledBags + bags;
  const remaining = buy.bags - filled;
  if (buy.holdId) {
    if (remaining > 0) resizeHold(ctx, buy.holdId, computeFees(buy.price, remaining, cfg.fees, !!buy.brokerId).buyerTotal);
    else releaseHold(ctx, buy.holdId, `Filled by ${trade.ref}`);
  }
  placeHold(ctx, buy.participantId, fees.buyerTotal, { tradeId: trade.id });
  ctx.save("orders", { ...buy, filledBags: filled, status: remaining > 0 ? "partially_filled" : "filled" }, "order.filled", trade.ref);
  if (trade.sellOrderId) {
    const so = ctx.get("orders", trade.sellOrderId);
    const sf = so.filledBags + bags;
    ctx.save("orders", { ...so, filledBags: sf, status: sf >= so.bags ? "filled" : "partially_filled" }, "order.filled", trade.ref);
  }

  // Clearing record: buyer payment and seller delivery obligations, T+N working days.
  ctx.save("settlements", {
    id: ctx.id("st"),
    tradeId: trade.id,
    status: "pending",
    paymentStatus: "pending",
    deliveryStatus: "pending",
    deadline: settlementDeadline(trade.executedAt, contract.settlementDays, cfg.holidays),
    payoutUsd: fees.sellerNet,
    payoutKes: toKes(fees.sellerNet, cfg.fxUsdKes),
    fxRate: cfg.fxUsdKes,
    history: [ctx.history("pending", `Created by ${trade.ref}`)],
  }, "settlement.created");

  // Listing quantity (after the settlement exists, so the receipt stays encumbered until it settles).
  const left = l.remainingBags - bags;
  const updated = ctx.save("listings", { ...ctx.get("listings", l.id), remainingBags: left }, "listing.quantity_reduced", trade.ref);
  if (left <= 0) endListing(ctx, updated, "filled", `Filled by ${trade.ref}`);
  return trade;
}
