// Clearing and settlement: delivery versus payment within T+N working days (M8, rule 9).
import { formatDate } from "../clock";
import { bankLine } from "./recon";
import { cents } from "../money";
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { assertTransition } from "../stateMachines";
import type { Settlement, SettlementStatus, WarehouseReceipt } from "../types";
import { captureHold, credit, refund, releaseHold } from "./funds";
import { refreshReceiptEncumbrance } from "./listings";
import { lienOn, payLenderFirst } from "./financing";
import { setInventoryState, setReceiptStatus } from "./warehouse";

function setStatus(ctx: Ctx, s: Settlement, to: SettlementStatus, note: string, extra: Partial<Settlement> = {}): Settlement {
  assertTransition("settlement", s.status, to, "Settlement");
  return ctx.save("settlements", { ...s, ...extra, status: to, history: [...s.history, ctx.history(to, note)] }, `settlement.${to}`, note);
}

function settlementFor(ctx: Ctx, tradeId: string): Settlement {
  return ctx.find("settlements", (s) => s.tradeId === tradeId) ?? refuse("not_found", "Settlement record not found.");
}

function assertOpen(ctx: Ctx, s: Settlement): void {
  if (!["pending", "processing"].includes(s.status)) refuse("settlement_closed", `This settlement is ${s.status}.`);
  if (ctx.now() > s.deadline) refuse("settlement_deadline", `The settlement deadline (${formatDate(s.deadline)}) has passed.`);
}

/** Settlement bank confirms the buyer's payment (bank reference from the bank adapter). */
export function confirmPayment(ctx: Ctx, tradeId: string, bankRef: string): Settlement {
  ctx.authorize("settlement.confirmPayment");
  let s = settlementFor(ctx, tradeId);
  assertOpen(ctx, s);
  if (s.paymentStatus === "confirmed") refuse("duplicate", "Payment is already confirmed.");
  const trade = ctx.get("trades", tradeId);
  const hold = ctx.find("holds", (h) => h.tradeId === tradeId && h.status === "active") ?? refuse("no_hold", "No funds are held for this trade.");
  captureHold(ctx, hold.id, trade.ref);
  s = ctx.save("settlements", { ...s, paymentStatus: "confirmed", bankRef }, "settlement.payment_confirmed", bankRef);
  return advance(ctx, s, "Payment confirmed");
}

/** Warehouse confirms release of the traded bags to the buyer (DECISIONS D4). */
export function confirmRelease(ctx: Ctx, tradeId: string, releaseRef: string): Settlement {
  ctx.authorize("delivery.confirmRelease");
  let s = settlementFor(ctx, tradeId);
  assertOpen(ctx, s);
  if (s.deliveryStatus === "confirmed") refuse("duplicate", "Release is already confirmed.");
  const trade = ctx.get("trades", tradeId);
  const inv = ctx.get("inventory", trade.inventoryId);
  const w = ctx.get("warehouses", inv.warehouseId);
  if (w.operatorId !== ctx.actor.participantId) refuse("forbidden", `${w.name} is operated by another participant.`);
  s = ctx.save("settlements", { ...s, deliveryStatus: "confirmed", releaseRef }, "settlement.release_confirmed", releaseRef);
  return advance(ctx, s, "Release confirmed");
}

function advance(ctx: Ctx, s: Settlement, note: string): Settlement {
  if (s.paymentStatus === "confirmed" && s.deliveryStatus === "confirmed") {
    if (s.status === "pending") s = setStatus(ctx, s, "processing", note);
    return complete(ctx, s);
  }
  return s.status === "pending" ? setStatus(ctx, s, "processing", note) : s;
}

/** Both legs confirmed: transfer title, pay the cooperative. */
function complete(ctx: Ctx, s: Settlement): Settlement {
  const trade = ctx.get("trades", s.tradeId);
  const listing = ctx.get("listings", trade.listingId);
  const receipt = ctx.get("receipts", listing.receiptId);
  const inv = ctx.get("inventory", trade.inventoryId);

  setInventoryState(ctx, inv, "released", `Released to ${ctx.participant(trade.buyerId).name}`, { ownerId: trade.buyerId });

  const fullLot = !inv.parentId && receipt.bags === trade.bags;
  // D53: pledged coffee pays the lender's recorded claim first, then the balance to the seller.
  const split = payLenderFirst(ctx, receipt.id, trade.sellerNet, trade.ref, fullLot);
  if (fullLot) {
    setReceiptStatus(ctx, ctx.get("receipts", receipt.id), "transferred", `Transferred to ${ctx.participant(trade.buyerId).name} on settlement of ${trade.ref}`, { holderId: trade.buyerId, encumbrance: null });
  } else {
    // DECISIONS D13: split the receipt. The buyer gets a new receipt for the traded bags.
    const child: WarehouseReceipt = {
      id: ctx.id("wr"),
      ref: `${receipt.ref}-${ctx.store.nextSeq("split:" + receipt.id)}`,
      registryRef: `${receipt.registryRef}/S`,
      inventoryId: inv.id,
      lotId: receipt.lotId,
      holderId: trade.buyerId,
      bags: trade.bags,
      status: "transferred",
      encumbrance: null,
      parentReceiptId: receipt.id,
      history: [ctx.history("issued", `Split from ${receipt.ref}`), ctx.history("transferred", `Transferred on settlement of ${trade.ref}`)],
    };
    ctx.save("receipts", child, "receipt.split");
    const cur = ctx.get("receipts", receipt.id);
    ctx.save("receipts", { ...cur, bags: cur.bags - trade.bags }, "receipt.reduced", `${trade.bags} bags split to ${child.ref}`);
    refreshReceiptEncumbrance(ctx, receipt.id);
  }

  if (split.toLender > 0) credit(ctx, split.lenderId!, split.toLender, `${trade.ref} ${split.pledge!.ref}`);
  if (split.toSeller > 0) credit(ctx, trade.sellerId, split.toSeller, trade.ref);
  // D52: fees and levies leave client funds for the house account, on the bank statement.
  const fees = cents(trade.buyerTotal - trade.sellerNet);
  if (fees > 0) bankLine(ctx, { bankRef: `HSB-FEE-${trade.ref.slice(-6)}`, amount: -fees, reference: trade.ref, narrative: "Trade fees and levies to the KDCM house account", source: "fee_sweep" });
  return setStatus(ctx, s, "settled", "Payment and release both confirmed", { settledAt: ctx.now(), ...(split.toLender > 0 ? { lender: { id: split.lenderId!, pledgeRef: split.pledge!.ref, paidUsd: split.toLender } } : {}) });
}

/** Sweep run when the demo clock moves: unsettled trades past T+N fail. */
export function failOverdueSettlements(ctx: Ctx): Settlement[] {
  const now = ctx.now();
  return ctx.filter("settlements", (s) => ["pending", "processing"].includes(s.status) && s.deadline < now).map((s) => failSettlement(ctx, s, `Not completed by ${formatDate(s.deadline)}`));
}

function failSettlement(ctx: Ctx, s: Settlement, reason: string): Settlement {
  const trade = ctx.get("trades", s.tradeId);
  const hold = ctx.find("holds", (h) => h.tradeId === trade.id && h.status === "active");
  if (hold) releaseHold(ctx, hold.id, "Settlement failed");
  else if (s.paymentStatus === "confirmed") refund(ctx, trade.buyerId, trade.buyerTotal, `${trade.ref} refund`);

  const inv = ctx.get("inventory", trade.inventoryId);
  if (inv.state === "traded") {
    const back = setInventoryState(ctx, inv, "available", "Settlement failed; stock returned to seller");
    const lien = lienOn(ctx, ctx.get("receipts", ctx.get("listings", trade.listingId).receiptId));
    if (lien && !inv.parentId) setInventoryState(ctx, back, "pledged", `Still pledged (${lien.ref})`);
    if (inv.parentId) {
      const parent = ctx.get("inventory", inv.parentId);
      ctx.save("inventory", { ...parent, bags: parent.bags + inv.bags, netKg: parent.netKg + inv.netKg }, "inventory.merged", `Merged back from ${inv.id}`);
      ctx.save("inventory", { ...ctx.get("inventory", inv.id), bags: 0, netKg: 0 }, "inventory.merged", `Merged into ${parent.id}`);
    }
  }
  const out = setStatus(ctx, s, "failed", reason);
  const listing = ctx.get("listings", trade.listingId);
  refreshReceiptEncumbrance(ctx, listing.receiptId);
  ctx.save("alerts", { id: ctx.id("al"), rule: "settlement_failed", participantId: trade.buyerId, tradeId: trade.id, severity: "high", status: "open", detail: `${trade.ref}: ${reason}`, raisedAt: ctx.now() }, "alert.settlement_failed");
  if (s.paymentStatus === "pending") declareDefault(ctx, trade.buyerId, trade.ref, s.deadline);
  return out;
}

/**
 * D43: a buyer that has not paid by the prompt date (T+5 working days) is declared in default
 * and suspended from trading, as the coffee regulations allow. Its open bids are cancelled and
 * a public notice is published (the notices page reads the "participant.defaulted" event).
 * Reinstatement is a compliance decision.
 */
function declareDefault(ctx: Ctx, buyerId: string, tradeRef: string, deadline: string): void {
  const buyer = ctx.participant(buyerId);
  if (buyer.status !== "approved") return;
  const reason = `Declared in default: did not pay for ${tradeRef} by the prompt date, ${formatDate(deadline)}`;
  ctx.save("participants", { ...buyer, status: "suspended", statusReason: reason }, "participant.defaulted", reason);
  for (const o of ctx.filter("orders", (o) => o.participantId === buyerId && ["open", "partially_filled"].includes(o.status))) {
    if (o.holdId) releaseHold(ctx, o.holdId, "Buyer in default");
    ctx.save("orders", { ...o, status: "cancelled" }, "order.cancelled", "Buyer declared in default");
  }
}

export function raiseDispute(ctx: Ctx, tradeId: string, note: string): Settlement {
  ctx.authorize("settlement.dispute");
  const trade = ctx.get("trades", tradeId, "Trade");
  const me = ctx.actor.participantId;
  if (![trade.buyerId, trade.sellerId, trade.brokerId].includes(me)) refuse("forbidden", "Only a party to the trade can raise a dispute.");
  if (!note?.trim()) refuse("invalid", "Describe the dispute.");
  return setStatus(ctx, settlementFor(ctx, tradeId), "disputed", note, { disputeNote: note });
}

export function resolveDispute(ctx: Ctx, tradeId: string, outcome: "processing" | "failed", note: string): Settlement {
  ctx.authorize("settlement.resolve");
  if (!note?.trim()) refuse("invalid", "Record the outcome.");
  const s = settlementFor(ctx, tradeId);
  if (s.status !== "disputed") refuse("invalid_transition", "This settlement is not in dispute.");
  if (outcome === "failed") return failSettlement(ctx, s, note);
  const resumed = setStatus(ctx, s, "processing", note);
  return resumed.paymentStatus === "confirmed" && resumed.deliveryStatus === "confirmed" ? complete(ctx, resumed) : resumed;
}
