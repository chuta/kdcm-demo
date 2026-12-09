// Read models: market data, contract notes, traceability, reconciliation, reports.
import { contractEligibility } from "./certification";
import { eatDate } from "./clock";
import { cents } from "./money";
import type { Store } from "./store";
import type { AuditEvent, ISODate, Trade } from "./types";

// ---------- Market data (M10) ----------

export interface GradeStats {
  grade: string;
  trades: number;
  bags: number;
  low: number;
  high: number;
  average: number; // volume-weighted
  last: number;
}

export function marketData(store: Store, opts: { from?: ISODate; to?: ISODate; categoryId?: string } = {}) {
  const trades = settledOrExecuted(store)
    .filter((t) => (!opts.from || t.executedAt >= opts.from) && (!opts.to || t.executedAt <= opts.to))
    .filter((t) => !opts.categoryId || store.get("lots", t.lotId)?.categoryId === opts.categoryId)
    .sort((a, b) => a.executedAt.localeCompare(b.executedAt));
  const byGrade = new Map<string, Trade[]>();
  for (const t of trades) byGrade.set(t.grade, [...(byGrade.get(t.grade) ?? []), t]);
  const grades: GradeStats[] = [...byGrade.entries()].map(([grade, ts]) => {
    const bags = ts.reduce((s, t) => s + t.bags, 0);
    return {
      grade,
      trades: ts.length,
      bags,
      low: Math.min(...ts.map((t) => t.price)),
      high: Math.max(...ts.map((t) => t.price)),
      average: cents(ts.reduce((s, t) => s + t.price * t.bags, 0) / bags),
      last: ts[ts.length - 1].price,
    };
  });
  const weekly = new Map<string, { bags: number; value: number }>();
  for (const t of trades) {
    const d = new Date(eatDate(t.executedAt) + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // Monday of the week
    const k = d.toISOString().slice(0, 10);
    const w = weekly.get(k) ?? { bags: 0, value: 0 };
    weekly.set(k, { bags: w.bags + t.bags, value: cents(w.value + t.value) });
  }
  return {
    grades: grades.sort((a, b) => a.grade.localeCompare(b.grade)),
    totalBags: trades.reduce((s, t) => s + t.bags, 0),
    totalValue: cents(trades.reduce((s, t) => s + t.value, 0)),
    weekly: [...weekly.entries()].map(([week, v]) => ({ week, ...v })),
    recent: [...trades].reverse().slice(0, 15).map((t) => ({ ref: t.ref, at: t.executedAt, lotId: t.lotId, grade: t.grade, bags: t.bags, price: t.price, status: store.list("settlements").find((s) => s.tradeId === t.id)?.status })),
  };
}

/**
 * D50: public sale results. Clearing prices and volumes only: an unsold lot shows "Not sold"
 * with no price, and nothing about the reserve or the best bid.
 */
export function publicSaleResults(store: Store, limit = 15) {
  return store
    .list("saleResults")
    .sort((a, b) => b.at.localeCompare(a.at) || a.lotId.localeCompare(b.lotId))
    .slice(0, limit)
    .map((r) => ({
      sale: r.sessionName,
      lotId: r.lotId,
      grade: store.get("lots", r.lotId)?.grade ?? "",
      at: r.at,
      outcome: r.outcome === "sold" ? "Sold" : r.outcome === "awaiting_seller" ? "Result pending" : "Not sold",
      bags: r.outcome === "sold" ? r.bagsSold : undefined,
      price: r.outcome === "sold" ? r.clearingPrice : undefined,
    }));
}

/** Public data shows trades that have not failed. Settled trades plus those still settling. */
function settledOrExecuted(store: Store): Trade[] {
  const failed = new Set(store.list("settlements").filter((s) => s.status === "failed").map((s) => s.tradeId));
  return store.list("trades").filter((t) => !failed.has(t.id));
}

// ---------- Contract note (M7 Should) ----------

export function contractNote(store: Store, tradeId: string) {
  const t = store.get("trades", tradeId);
  if (!t) return undefined;
  const contract = store.get("contracts", t.contractSpecId)!;
  const name = (id?: string) => (id ? store.get("participants", id)?.name : undefined);
  return {
    tradeRef: t.ref,
    executedAt: t.executedAt,
    contract: `${contract.contractId} v${contract.version}`,
    lotId: t.lotId,
    grade: t.grade,
    bags: t.bags,
    price: t.price,
    value: t.value,
    buyer: name(t.buyerId),
    seller: name(t.sellerId),
    broker: name(t.brokerId),
    buyerLines: t.fees.filter((f) => f.payer === "buyer"),
    sellerLines: t.fees.filter((f) => f.payer === "seller"),
    buyerTotal: t.buyerTotal,
    sellerNet: t.sellerNet,
  };
}

// ---------- Traceability (M11) ----------

export interface TraceStep {
  at: ISODate;
  label: string;
  actor: string;
  role: string;
  entity: string;
  entityId: string;
  action: string;
  note?: string;
}

const TRACE_LABELS: Record<string, string> = {
  "lot.delivered": "Delivered to warehouse by cooperative",
  "inventory.received": "Received and weighed at warehouse",
  "inventory.in_certification": "Sent for certification",
  "certification.recorded": "Inspection results recorded",
  "certification.approved": "Certification approved",
  "certification.rejected": "Certification rejected",
  "certification.expired": "Certification expired",
  "inventory.available": "Available to list",
  "receipt.issued": "Electronic warehouse receipt issued",
  "listing.created": "Listing created",
  "listing.published": "Listing approved and published",
  "trade.executed": "Trade executed",
  "settlement.created": "Clearing obligations created",
  "settlement.payment_confirmed": "Payment confirmed by settlement bank",
  "settlement.release_confirmed": "Release confirmed by warehouse",
  "settlement.settled": "Settled: delivery versus payment complete",
  "settlement.failed": "Settlement failed",
  "receipt.transferred": "Receipt transferred to buyer",
  "inventory.released": "Stock released to buyer",
  "account.credited": "Payout credited to cooperative",
};

/** Every step for a lot, in order, with timestamps from the audit log. */
export function lotTimeline(store: Store, lotId: string): TraceStep[] {
  const ids = new Set<string>([lotId]);
  for (const c of ["inventory", "receipts", "certifications", "listings", "trades"] as const) {
    for (const x of store.list(c) as { id: string; lotId: string }[]) if (x.lotId === lotId) ids.add(x.id);
  }
  const tradeIds = store.list("trades").filter((t) => t.lotId === lotId).map((t) => t.id);
  const tradeRefs = new Set(store.list("trades").filter((t) => t.lotId === lotId).map((t) => t.ref));
  for (const s of store.list("settlements")) if (tradeIds.includes(s.tradeId)) ids.add(s.id);
  const users = new Map(store.list("users").map((u) => [u.id, u.name]));
  return store
    .listAudit()
    .filter((e) => TRACE_LABELS[e.action])
    .filter((e) => ids.has(e.entityId) || (e.action === "account.credited" && tradeRefs.has(e.note ?? "")))
    .map((e: AuditEvent) => ({
      at: e.at,
      label: TRACE_LABELS[e.action],
      actor: users.get(e.actorId) ?? e.actorId,
      role: e.role,
      entity: e.entity,
      entityId: e.entityId,
      action: e.action,
      note: e.note,
    }));
}

// ---------- Reconciliation (M8 Should) ----------

export interface StatementLine {
  accountId: string;
  amount: number;
  ref: string;
  at: ISODate;
}

export interface ReconciliationResult {
  date: string;
  accounts: { accountId: string; participant: string; ledgerBalance: number; bookBalance: number; held: number; holdsTotal: number; ok: boolean }[];
  exceptions: { kind: "unmatched_bank_line" | "unmatched_ledger_entry" | "balance_mismatch" | "hold_mismatch"; accountId: string; ref: string; amount: number; detail: string }[];
}

/** Compare internal ledger to the bank statement, and balances to entries and holds. */
export function reconcile(store: Store, statement: StatementLine[], date: string): ReconciliationResult {
  const result: ReconciliationResult = { date, accounts: [], exceptions: [] };
  const entries = store.list("accountEntries");
  for (const a of store.list("accounts")) {
    const mine = entries.filter((e) => e.accountId === a.id);
    const ledgerBalance = cents(mine.reduce((s, e) => s + e.amount, 0));
    const holdsTotal = cents(store.list("holds").filter((h) => h.accountId === a.id && h.status === "active").reduce((s, h) => s + h.amount, 0));
    const ok = ledgerBalance === cents(a.balance) && holdsTotal === cents(a.held);
    result.accounts.push({ accountId: a.id, participant: store.get("participants", a.participantId)?.name ?? a.participantId, ledgerBalance, bookBalance: a.balance, held: a.held, holdsTotal, ok });
    if (ledgerBalance !== cents(a.balance)) result.exceptions.push({ kind: "balance_mismatch", accountId: a.id, ref: "-", amount: cents(a.balance - ledgerBalance), detail: "Account balance differs from ledger entries" });
    if (holdsTotal !== cents(a.held)) result.exceptions.push({ kind: "hold_mismatch", accountId: a.id, ref: "-", amount: cents(a.held - holdsTotal), detail: "Held amount differs from active holds" });
    const bank = statement.filter((l) => l.accountId === a.id);
    const unmatchedBank = [...bank];
    for (const e of mine.filter((e) => e.type !== "opening")) {
      const i = unmatchedBank.findIndex((l) => l.ref === e.ref && cents(l.amount) === cents(e.amount));
      if (i >= 0) unmatchedBank.splice(i, 1);
      else result.exceptions.push({ kind: "unmatched_ledger_entry", accountId: a.id, ref: e.ref, amount: e.amount, detail: "In KDCM ledger, not on bank statement" });
    }
    for (const l of unmatchedBank) result.exceptions.push({ kind: "unmatched_bank_line", accountId: a.id, ref: l.ref, amount: l.amount, detail: "On bank statement, not in KDCM ledger" });
  }
  return result;
}

// ---------- Mapper and reports ----------

/** Certification mapper (M3): every current contract and whether this lot qualifies. */
export function lotContractMap(store: Store, lotId: string) {
  const lot = store.get("lots", lotId);
  if (!lot) return [];
  const inv = store.list("inventory").find((i) => i.lotId === lotId && !i.parentId);
  const certs = store.list("certifications").filter((c) => c.lotId === lotId);
  const now = store.getConfig().clock;
  return store
    .list("contracts")
    .filter((c) => c.status === "approved")
    .map((c) => contractEligibility(lot, inv, certs, c, store.list("schemes"), now));
}

export function inventoryReport(store: Store) {
  return store.list("inventory").filter((i) => i.bags > 0).map((i) => ({
    lotId: i.lotId,
    warehouse: store.get("warehouses", i.warehouseId)?.name,
    owner: store.get("participants", i.ownerId)?.name,
    grade: i.grade,
    bags: i.bags,
    netKg: i.netKg,
    state: i.state,
    location: i.location,
  }));
}

export function certificationReport(store: Store) {
  return store.list("certifications").map((c) => ({
    lotId: c.lotId,
    scheme: store.get("schemes", c.schemeId)?.name,
    status: c.status,
    inspector: c.inspector,
    issuedAt: c.issuedAt,
    expiresAt: c.expiresAt,
  }));
}

export function settlementReport(store: Store) {
  return store.list("settlements").map((s) => {
    const t = store.get("trades", s.tradeId)!;
    return { tradeRef: t.ref, lotId: t.lotId, value: t.value, status: s.status, payment: s.paymentStatus, delivery: s.deliveryStatus, deadline: s.deadline, settledAt: s.settledAt, payoutKes: s.payoutKes };
  });
}

export function participantActivity(store: Store) {
  const trades = store.list("trades");
  const orders = store.list("orders");
  return store.list("participants").map((p) => ({
    participant: p.name,
    role: p.role,
    status: p.status,
    orders: orders.filter((o) => o.participantId === p.id).length,
    rejectedOrders: orders.filter((o) => o.participantId === p.id && o.status === "rejected").length,
    boughtBags: trades.filter((t) => t.buyerId === p.id).reduce((s, t) => s + t.bags, 0),
    soldBags: trades.filter((t) => t.sellerId === p.id).reduce((s, t) => s + t.bags, 0),
  }));
}

export function toCsv(rows: Record<string, unknown>[], label = "Test environment: illustrative data"): string {
  if (rows.length === 0) return `# ${label}\n`;
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [`# ${label}`, cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n") + "\n";
}
