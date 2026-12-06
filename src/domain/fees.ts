// Fee calculation (rule 11: rates come from configuration, never code).
import { cents } from "./money";
import type { FeeLine, FeeRule } from "./types";

export interface FeeBreakdown {
  value: number;
  lines: FeeLine[];
  buyerFees: number;
  sellerFees: number;
  buyerTotal: number; // value + buyer fees
  sellerNet: number; // value - seller fees
}

export function computeFees(price: number, bags: number, rules: FeeRule[], brokered: boolean): FeeBreakdown {
  const value = cents(price * bags);
  const lines: FeeLine[] = [];
  for (const r of rules) {
    if (r.brokeredOnly && !brokered) continue;
    const payers: ("buyer" | "seller")[] = r.payer === "both" ? ["buyer", "seller"] : [r.payer];
    for (const payer of payers) {
      lines.push({ code: r.code, label: r.label, rate: r.rate, amount: cents(value * r.rate), payer, toConfirm: r.toConfirm });
    }
  }
  const sum = (p: "buyer" | "seller") => cents(lines.filter((l) => l.payer === p).reduce((s, l) => s + l.amount, 0));
  const buyerFees = sum("buyer");
  const sellerFees = sum("seller");
  return { value, lines, buyerFees, sellerFees, buyerTotal: cents(value + buyerFees), sellerNet: cents(value - sellerFees) };
}

export function toKes(usdAmount: number, rate: number): number {
  return cents(usdAmount * rate);
}
