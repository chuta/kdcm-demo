// D50: who may see a seller's reserve price. Everyone else gets nothing: no value, no hint.
import type { Store } from "./store";
import type { Role } from "./types";

export interface Viewer {
  role: Role;
  participantId: string;
}

/** The seller, the seller's agent (a broker authorized for it), and the exchange (admin, compliance). */
export function canSeeReserve(store: Store, viewer: Viewer | undefined, sellerId: string): boolean {
  if (!viewer) return false;
  if (viewer.role === "admin" || viewer.role === "compliance") return true;
  if (viewer.participantId === sellerId) return true;
  if (viewer.role === "broker") return store.list("brokerClients").some((b) => b.brokerId === viewer.participantId && b.clientId === sellerId);
  return false;
}

/** A listing with the reserve removed unless the viewer may see it. Use for anything sent to a page or file. */
export function sealListing<T extends { reservePrice: number; sellerId: string }>(store: Store, viewer: Viewer | undefined, l: T): Omit<T, "reservePrice"> & { reservePrice?: number } {
  if (canSeeReserve(store, viewer, l.sellerId)) return l;
  const { reservePrice: _hidden, ...rest } = l;
  return rest;
}

/** What a sale result says to a viewer: buyers and the public see only "Sold at US$X" or "Not sold". */
export function publicOutcome(r: { outcome: string; clearingPrice?: number; bagsSold: number }): { label: string; price?: number; bags?: number } {
  if (r.outcome === "sold") return { label: "Sold", price: r.clearingPrice, bags: r.bagsSold };
  return { label: "Not sold" };
}
