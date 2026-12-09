import { contractEligibility } from "../certification";
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { isOnStep } from "../matching";
import { usd } from "../money";
import { assertTransition } from "../stateMachines";
import type { Listing, ListingStatus } from "../types";
import { currentContract } from "./contracts";
import { releaseHold } from "./funds";
import { inventoryForLot, setInventoryState, setReceiptStatus } from "./warehouse";
import { lienOn } from "./financing";

const OPEN_LISTING: ListingStatus[] = ["draft", "pending_approval", "published"];

export interface CreateListingInput {
  lotId: string;
  contractId: string;
  bags: number;
  reservePrice: number;
  validUntil: string; // ISO
}

/** Rules 3, 4, 5 and 8 for a listing. Returns plain-language problems. */
export function listingProblems(ctx: Ctx, l: Pick<Listing, "lotId" | "sellerId" | "bags" | "reservePrice" | "validUntil" | "contractSpecId">, ignoreListingId?: string): string[] {
  const problems: string[] = [];
  const lot = ctx.get("lots", l.lotId, "Lot");
  const contract = ctx.get("contracts", l.contractSpecId, "Contract");
  const inv = inventoryForLot(ctx, lot.id);
  const certs = ctx.filter("certifications", (c) => c.lotId === lot.id);
  const elig = contractEligibility(lot, inv, certs, contract, ctx.store.list("schemes"), ctx.now(), { checkInventory: false });
  problems.push(...elig.reasons);
  const receipt = inv && ctx.find("receipts", (r) => r.inventoryId === inv.id && r.status !== "cancelled" && r.status !== "transferred");
  // D53: a pledged lot may be listed only with its lender's consent; the lender is paid first.
  const lien = receipt ? lienOn(ctx, receipt) : undefined;
  if (lien && !lien.saleConsent) problems.push(`Lot ${lot.id} is pledged to ${ctx.participant(lien.lenderId).name} (${lien.ref}). The lender must consent before it can be listed.`);
  const offered = receipt && ctx.find("pledges", (p) => p.receiptId === receipt.id && p.status === "requested");
  if (offered) problems.push(`Lot ${lot.id} is offered for pledge (${offered.ref}). Withdraw the request before listing it.`);
  if (!inv) problems.push(`Lot ${lot.id} has not been received at a warehouse.`);
  else if (inv.state === "pledged" ? !lien : inv.state !== "available" && !(ignoreListingId && inv.state === "reserved")) {
    problems.push(`Lot ${lot.id} is ${inv.state.replace(/_/g, " ")}, not available.`);
  }
  if (!receipt) problems.push(`Lot ${lot.id} has no warehouse receipt.`);
  else {
    if (receipt.holderId !== l.sellerId) problems.push(`The receipt for ${lot.id} is held by another participant.`);
    if (receipt.encumbrance && receipt.encumbrance.id !== ignoreListingId && !(receipt.encumbrance.type === "pledge" && lien)) {
      problems.push(`Receipt ${receipt.ref} already backs an open ${receipt.encumbrance.type}.`);
    }
  }
  const other = ctx.find("listings", (x) => x.lotId === lot.id && x.id !== ignoreListingId && OPEN_LISTING.includes(x.status));
  if (other) problems.push(`Lot ${lot.id} already has an open listing (${other.ref}).`);
  if (inv && l.bags > inv.bags) problems.push(`Only ${inv.bags} bags are available; the listing asks for ${l.bags}.`);
  if (!(l.bags > 0) || !Number.isInteger(l.bags)) problems.push("Quantity must be a whole number of bags.");
  if (l.bags < contract.minBags || l.bags > contract.maxBags) problems.push(`Quantity must be between ${contract.minBags} and ${contract.maxBags} bags.`);
  if (!isOnStep(l.reservePrice, contract.priceStep)) problems.push(`Reserve price must be a multiple of ${usd(contract.priceStep)}.`);
  if (l.validUntil <= ctx.now()) problems.push("The validity date must be in the future.");
  return problems;
}

export function createListing(ctx: Ctx, input: CreateListingInput, submit = true): Listing {
  ctx.authorize("listing.create");
  const contract = currentContract(ctx, input.contractId) ?? refuse("not_eligible", `Contract ${input.contractId} has no approved version.`);
  const sellerId = ctx.actor.participantId;
  const lot = ctx.get("lots", input.lotId, "Lot");
  if (lot.depositorId !== sellerId && !ctx.find("receipts", (r) => r.lotId === lot.id && r.holderId === sellerId)) {
    refuse("forbidden", `Lot ${lot.id} does not belong to you.`);
  }
  const draft = { lotId: lot.id, sellerId, bags: input.bags, reservePrice: input.reservePrice, validUntil: input.validUntil, contractSpecId: contract.id };
  const problems = listingProblems(ctx, draft);
  if (problems.length) refuse("not_eligible", problems[0], { problems });
  const inv = inventoryForLot(ctx, lot.id)!;
  const receipt = ctx.find("receipts", (r) => r.inventoryId === inv.id && (r.status === "issued" || r.status === "pledged"))!;
  const status: ListingStatus = submit ? "pending_approval" : "draft";
  const listing: Listing = {
    id: ctx.id("ls"),
    ref: ctx.ref("LS"),
    ...draft,
    receiptId: receipt.id,
    inventoryId: inv.id,
    contractId: contract.contractId,
    remainingBags: input.bags,
    status,
    history: [ctx.history("draft", "Created"), ...(submit ? [ctx.history("pending_approval" as const, "Submitted for approval")] : [])],
  };
  return ctx.save("listings", listing, "listing.created");
}

function setListingStatus(ctx: Ctx, l: Listing, to: ListingStatus, note?: string, extra: Partial<Listing> = {}): Listing {
  assertTransition("listing", l.status, to, `Listing ${l.ref}`);
  return ctx.save("listings", { ...l, ...extra, status: to, statusReason: note, history: [...l.history, ctx.history(to, note)] }, `listing.${to}`, note);
}

export function submitListing(ctx: Ctx, listingId: string): Listing {
  ctx.authorize("listing.create");
  const l = ctx.get("listings", listingId, "Listing");
  if (l.sellerId !== ctx.actor.participantId) refuse("forbidden", "Only the seller can submit this listing.");
  return setListingStatus(ctx, l, "pending_approval", "Submitted for approval");
}

/** Admin approves and publishes. Reserves the inventory and encumbers the receipt (rule 5). */
export function publishListing(ctx: Ctx, listingId: string): Listing {
  ctx.authorize("listing.publish");
  const l = ctx.get("listings", listingId, "Listing");
  if (l.status !== "pending_approval") refuse("invalid_transition", `Listing ${l.ref} is ${l.status.replace(/_/g, " ")}, not awaiting approval.`);
  const problems = listingProblems(ctx, l, l.id);
  if (problems.length) refuse("not_eligible", problems[0], { problems });
  const cap = ctx.config.sandbox.maxActiveListings;
  if (ctx.filter("listings", (x) => x.status === "published").length >= cap) refuse("sandbox_cap", `The sandbox allows at most ${cap} active listings.`);
  const inv = ctx.get("inventory", l.inventoryId);
  setInventoryState(ctx, inv, "reserved", `Reserved for listing ${l.ref}`);
  const r = ctx.get("receipts", l.receiptId);
  setReceiptStatus(ctx, r, "encumbered", `Backs listing ${l.ref}`, { encumbrance: { type: "listing", id: l.id } });
  const out = setListingStatus(ctx, l, "published", "Published");
  const contract = ctx.get("contracts", l.contractSpecId);
  if (contract.matchingMode === "continuous") {
    ctx.save("orders", {
      id: ctx.id("ord"), ref: ctx.ref("OR"), participantId: l.sellerId, placedBy: ctx.actor.userId, listingId: l.id,
      side: "sell", price: l.reservePrice, bags: l.bags, filledBags: 0, status: "open", placedAt: ctx.now(), seq: ctx.store.nextSeq("orderSeq"),
    }, "order.placed", "Resting offer at the reserve");
  }
  return out;
}

export function declineListing(ctx: Ctx, listingId: string, reason: string): Listing {
  ctx.authorize("listing.decline");
  if (!reason?.trim()) refuse("invalid", "A reason is required to decline a listing.");
  const l = ctx.get("listings", listingId, "Listing");
  if (l.status !== "pending_approval") refuse("invalid_transition", `Listing ${l.ref} is not awaiting approval.`);
  return setListingStatus(ctx, l, "withdrawn", reason);
}

export function withdrawListing(ctx: Ctx, listingId: string, reason = "Withdrawn by seller"): Listing {
  ctx.authorize("listing.withdraw");
  const l = ctx.get("listings", listingId, "Listing");
  if (ctx.actor.role === "cooperative" && l.sellerId !== ctx.actor.participantId) refuse("forbidden", "Only the seller can withdraw this listing.");
  return endListing(ctx, l, "withdrawn", reason);
}

/** Close a listing and release what it held: open bids, holds, reservation, encumbrance. */
export function endListing(ctx: Ctx, l: Listing, to: "withdrawn" | "expired" | "filled", reason: string): Listing {
  const wasPublished = l.status === "published";
  const out = setListingStatus(ctx, l, to, reason);
  if (!wasPublished) return out;
  for (const o of ctx.filter("orders", (o) => o.listingId === l.id && ["open", "partially_filled"].includes(o.status))) {
    if (o.holdId) releaseHold(ctx, o.holdId, `Listing ${l.ref} ${to}`);
    ctx.save("orders", { ...o, status: to === "filled" ? (o.side === "sell" ? "filled" : "expired") : "cancelled" }, "order.closed", `Listing ${l.ref} ${to}`);
  }
  const inv = ctx.get("inventory", l.inventoryId);
  const lien = lienOn(ctx, ctx.get("receipts", l.receiptId));
  if (inv.state === "reserved" && inv.bags > 0) setInventoryState(ctx, inv, lien ? "pledged" : "available", `Listing ${l.ref} ${to}${lien ? `; still pledged (${lien.ref})` : ""}`);
  refreshReceiptEncumbrance(ctx, l.receiptId);
  return out;
}

/** A receipt stays encumbered while an open listing or an unsettled trade depends on it. */
export function refreshReceiptEncumbrance(ctx: Ctx, receiptId: string): void {
  const r = ctx.get("receipts", receiptId);
  if (r.status !== "encumbered") return;
  const listing = ctx.find("listings", (x) => x.receiptId === r.id && x.status === "published");
  const pending = ctx.filter("trades", (t) => t.listingId === r.encumbrance?.id).some((t) => {
    const s = ctx.find("settlements", (x) => x.tradeId === t.id);
    return !!s && !["settled", "failed"].includes(s.status);
  });
  if (listing || pending) return;
  const lien = lienOn(ctx, r);
  if (lien) setReceiptStatus(ctx, r, "pledged", `Listing ended; lien ${lien.ref} remains`, { encumbrance: { type: "pledge", id: lien.id } });
  else setReceiptStatus(ctx, r, "issued", "Encumbrance released", { encumbrance: null });
}

/** Rule 3 enforced continuously (DECISIONS D15). */
export function enforceListingEligibility(ctx: Ctx, lotId: string): void {
  for (const l of ctx.filter("listings", (x) => x.lotId === lotId && ["pending_approval", "published"].includes(x.status))) {
    const lot = ctx.get("lots", lotId);
    const contract = ctx.get("contracts", l.contractSpecId);
    const certs = ctx.filter("certifications", (c) => c.lotId === lotId);
    const e = contractEligibility(lot, undefined, certs, { ...contract, status: "approved" }, ctx.store.list("schemes"), ctx.now(), { checkInventory: false });
    if (!e.eligible) {
      if (l.status === "published") endListing(ctx, l, "withdrawn", e.reasons[0]);
      else setListingStatus(ctx, l, "withdrawn", e.reasons[0]);
    }
  }
}

/** Sweep run when the demo clock moves. */
export function expireListings(ctx: Ctx): Listing[] {
  const now = ctx.now();
  return ctx
    .filter("listings", (l) => ["draft", "pending_approval", "published"].includes(l.status) && l.validUntil <= now)
    .map((l) => (l.status === "published" ? endListing(ctx, l, "expired", "Validity date passed") : setListingStatus(ctx, l, "withdrawn", "Validity date passed")));
}
