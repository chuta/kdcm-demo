import { formatDate } from "../clock";
import type { Ctx } from "../context";
import { assertParticipantActive } from "../context";
import { refuse } from "../errors";
import { assertTransition } from "../stateMachines";
import type { CommodityLot, InventoryRecord, InventoryState, ReceiptStatus, Warehouse, WarehouseReceipt } from "../types";

/** Rule 2: only licensed warehouses take intake or issue receipts. */
export function assertLicensed(ctx: Ctx, w: Warehouse): void {
  if (w.licenseStatus !== "licensed") refuse("warehouse_unlicensed", `${w.name} is not licensed (${w.licenseStatus}).`);
  if (w.licenseExpiry <= ctx.now()) refuse("warehouse_unlicensed", `${w.name}'s licence expired on ${formatDate(w.licenseExpiry)}.`);
}

function ownWarehouse(ctx: Ctx, warehouseId: string): Warehouse {
  const w = ctx.get("warehouses", warehouseId, "Warehouse");
  if (ctx.actor.role === "warehouse" && w.operatorId !== ctx.actor.participantId) {
    refuse("forbidden", `${w.name} is operated by another participant.`);
  }
  return w;
}

export function setInventoryState(ctx: Ctx, inv: InventoryRecord, to: InventoryState, note: string, extra: Partial<InventoryRecord> = {}): InventoryRecord {
  assertTransition("inventory", inv.state, to, `Lot ${inv.lotId}`);
  const next: InventoryRecord = {
    ...inv,
    ...extra,
    state: to,
    movements: [...inv.movements, { at: ctx.now(), type: to, note, by: ctx.actor.userId }],
  };
  return ctx.save("inventory", next, `inventory.${to}`, note);
}

export function setReceiptStatus(ctx: Ctx, r: WarehouseReceipt, to: ReceiptStatus, note: string, extra: Partial<WarehouseReceipt> = {}): WarehouseReceipt {
  assertTransition("receipt", r.status, to, `Receipt ${r.ref}`);
  return ctx.save("receipts", { ...r, ...extra, status: to, history: [...r.history, ctx.history(to, note)] }, `receipt.${to}`, note);
}

export function inventoryForLot(ctx: Ctx, lotId: string): InventoryRecord | undefined {
  // The seller-side record (not a split-off traded portion).
  return ctx.find("inventory", (i) => i.lotId === lotId && !i.parentId);
}

export interface DeliverInput {
  lotId: string;
  categoryId: string;
  grade: string;
  bags: number;
  region: string;
  factory: string;
  warehouseId: string;
  cupScore?: number;
  tastingNotes?: string;
}

/** Cooperative records a delivery note: the lot is on its way to the warehouse. */
export function deliverLot(ctx: Ctx, input: DeliverInput): CommodityLot {
  ctx.authorize("lot.deliver");
  if (ctx.store.get("lots", input.lotId)) refuse("duplicate", `Lot ${input.lotId} already exists.`);
  const cat = ctx.get("categories", input.categoryId, "Category");
  if (!cat.grades.some((g) => g.code === input.grade)) refuse("invalid", `Grade ${input.grade} is not configured for ${cat.name}.`);
  if (!(input.bags > 0)) refuse("invalid", "Bags must be more than zero.");
  ctx.get("warehouses", input.warehouseId, "Warehouse");
  const lot: CommodityLot = { id: input.lotId, depositorId: ctx.actor.participantId, ...input, deliveredAt: ctx.now() };
  return ctx.save("lots", lot, "lot.delivered");
}

export interface IntakeInput {
  lotId: string;
  bags: number;
  netKg: number;
  grade: string;
  moisturePct: number;
  location: string;
}

export function recordIntake(ctx: Ctx, input: IntakeInput): InventoryRecord {
  ctx.authorize("inventory.intake");
  const lot = ctx.get("lots", input.lotId, "Lot");
  const w = ownWarehouse(ctx, lot.warehouseId);
  assertLicensed(ctx, w);
  assertParticipantActive(ctx.participant(lot.depositorId));
  if (inventoryForLot(ctx, lot.id)) refuse("duplicate", `Lot ${lot.id} has already been received.`);
  if (!(input.bags > 0) || !(input.netKg > 0)) refuse("invalid", "Bags and net weight must be more than zero.");
  const cat = ctx.get("categories", lot.categoryId, "Category");
  if (!cat.grades.some((g) => g.code === input.grade)) refuse("invalid", `Grade ${input.grade} is not configured for ${cat.name}.`);
  const moisture = ctx.find("qualityParameters", (q) => q.key === "moisture_pct" && q.categoryIds.includes(lot.categoryId));
  if (moisture && ((moisture.min !== undefined && input.moisturePct < moisture.min) || (moisture.max !== undefined && input.moisturePct > moisture.max))) {
    refuse("invalid", `Moisture ${input.moisturePct}% is outside the allowed range ${moisture.min}–${moisture.max}%.`);
  }
  const stored = ctx
    .filter("inventory", (i) => i.warehouseId === w.id && ["received", "in_certification", "available", "reserved", "pledged", "traded", "released"].includes(i.state))
    .reduce((s, i) => s + i.bags, 0);
  if (stored + input.bags > w.capacityBags) refuse("capacity", `${w.name} has room for ${w.capacityBags - stored} more bags.`);

  const inv: InventoryRecord = {
    id: ctx.id("inv"),
    lotId: lot.id,
    warehouseId: w.id,
    ownerId: lot.depositorId,
    location: input.location,
    bags: input.bags,
    netKg: input.netKg,
    moisturePct: input.moisturePct,
    grade: input.grade,
    state: "received",
    movements: [{ at: ctx.now(), type: "received", note: `Received ${input.bags} bags, ${input.netKg} kg net, moisture ${input.moisturePct}%, ${input.location}`, by: ctx.actor.userId }],
  };
  ctx.save("inventory", inv, "inventory.received");
  if (input.bags !== lot.bags || input.grade !== lot.grade) {
    ctx.save("lots", { ...lot, bags: input.bags, grade: input.grade }, "lot.corrected_at_intake", "Warehouse count and grade replace the delivery note");
  }
  return inv;
}

export function sendForCertification(ctx: Ctx, lotId: string): InventoryRecord {
  ctx.authorize("inventory.sendForCertification");
  const inv = inventoryForLot(ctx, lotId) ?? refuse("not_found", `Lot ${lotId} has not been received.`);
  ownWarehouse(ctx, inv.warehouseId);
  return setInventoryState(ctx, inv, "in_certification", "Sent for certification");
}

/** Issue a receipt. The reference comes from the (simulated) central registry adapter. */
export function issueReceipt(ctx: Ctx, lotId: string, refs: { ref: string; registryRef: string }): WarehouseReceipt {
  ctx.authorize("receipt.issue");
  const inv = inventoryForLot(ctx, lotId) ?? refuse("not_found", `Lot ${lotId} has not been received.`);
  const w = ownWarehouse(ctx, inv.warehouseId);
  assertLicensed(ctx, w);
  if (inv.state !== "available") refuse("not_eligible", `Lot ${lotId} must be certified and available before a receipt is issued (now ${inv.state.replace(/_/g, " ")}).`);
  if (ctx.find("receipts", (r) => r.inventoryId === inv.id && r.status !== "cancelled")) {
    refuse("duplicate", `Lot ${lotId} already has a warehouse receipt.`);
  }
  if (ctx.find("receipts", (r) => r.ref === refs.ref)) refuse("duplicate", `Receipt reference ${refs.ref} is already in use.`);
  const r: WarehouseReceipt = {
    id: ctx.id("wr"),
    ref: refs.ref,
    registryRef: refs.registryRef,
    inventoryId: inv.id,
    lotId,
    holderId: inv.ownerId,
    bags: inv.bags,
    status: "issued",
    encumbrance: null,
    history: [ctx.history("issued", `Issued to ${ctx.participant(inv.ownerId).name}`)],
  };
  return ctx.save("receipts", r, "receipt.issued");
}

export function cancelReceipt(ctx: Ctx, receiptId: string, reason: string): WarehouseReceipt {
  ctx.authorize("receipt.cancel");
  if (!reason?.trim()) refuse("invalid", "A reason is required to cancel a receipt.");
  const r = ctx.get("receipts", receiptId, "Receipt");
  if (r.encumbrance) refuse("encumbered", `Receipt ${r.ref} backs an open listing or pledge; release it first.`);
  return setReceiptStatus(ctx, r, "cancelled", reason);
}

/** Receipt verification (M4 Should): look up a reference. */
export function lookupReceipt(ctx: Ctx, ref: string): WarehouseReceipt | undefined {
  return ctx.find("receipts", (r) => r.ref === ref.trim().toUpperCase());
}
