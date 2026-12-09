// Matching engines. Pure functions: they decide fills; services apply them.
// Orders are per listing (DECISIONS D3); the listing is the seller's offer.

export interface Bid {
  id: string;
  price: number;
  bags: number; // remaining bags wanted
  seq: number; // time priority
}

export interface Fill {
  orderId: string;
  bags: number;
  price: number;
}

/** Price-time priority: higher price first, then earlier. */
export function rankBids<B extends Bid>(bids: B[]): B[] {
  return [...bids].sort((a, b) => b.price - a.price || a.seq - b.seq);
}

/**
 * Call auction for one listing (DECISIONS D10).
 * Bids at or above the reserve fill from the top until the quantity runs out.
 * Every fill trades at one uniform price: the lowest accepted bid's price.
 */
export function clearCallAuction(available: number, reserve: number, bids: Bid[]): { price: number | null; fills: Fill[] } {
  const accepted: { id: string; bags: number; price: number }[] = [];
  let left = available;
  for (const b of rankBids(bids.filter((x) => x.price >= reserve && x.bags > 0))) {
    if (left <= 0) break;
    const take = Math.min(left, b.bags);
    accepted.push({ id: b.id, bags: take, price: b.price });
    left -= take;
  }
  if (accepted.length === 0) return { price: null, fills: [] };
  const price = Math.min(...accepted.map((a) => a.price));
  return { price, fills: accepted.map((a) => ({ orderId: a.id, bags: a.bags, price })) };
}

/**
 * Continuous matching for one listing (DECISIONS D11, amended by D50): an incoming bid at or
 * above the seller's sealed reserve fills immediately at the bid's own price, up to the remaining
 * quantity. Filling at the reserve would publish it in every trade price.
 */
export function matchContinuous(ask: { price: number; bags: number }, bid: { price: number; bags: number }): { bags: number; price: number } | null {
  if (ask.bags <= 0 || bid.price < ask.price) return null;
  return { bags: Math.min(ask.bags, bid.bags), price: bid.price };
}

/** Rule 8: price must be a whole multiple of the step. */
export function isOnStep(price: number, step: number): boolean {
  const ratio = price / step;
  return price > 0 && Math.abs(ratio - Math.round(ratio)) < 1e-9;
}
