// Live evidence for the regulations map (D44): counts drawn from records and the audit log.
import type { Store } from "./store";

/** Refusals by code: rejected orders (rejectCode) plus refused commands in the audit log. */
export function refusalCounts(store: Store): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (code?: string) => { if (code) out[code] = (out[code] ?? 0) + 1; };
  for (const o of store.list("orders")) if (o.status === "rejected") add(o.rejectCode);
  for (const e of store.listAudit()) if (e.action === "refused") add((e.after as { code?: string } | null)?.code);
  return out;
}

export function evidence(store: Store) {
  const refusals = refusalCounts(store);
  const r = (...codes: string[]) => codes.reduce((s, c) => s + (refusals[c] ?? 0), 0);
  const audit = store.listAudit();
  const count = (action: string) => audit.filter((e) => e.action === action).length;
  const settlements = store.list("settlements");
  const settled = settlements.filter((s) => s.status === "settled");
  const contracts = store.list("contracts");
  return {
    r,
    refusalsTotal: Object.values(refusals).reduce((a, b) => a + b, 0),
    auditEvents: audit.length,
    warehouses: store.list("warehouses"),
    receipts: store.list("receipts").filter((x) => x.registryRef).length,
    approvals: count("participant.approved"),
    members: store.list("participants").filter((p) => p.status === "approved" && !["admin", "compliance"].includes(p.role)).length,
    certifiedLots: new Set(store.list("certifications").filter((c) => c.status === "approved").map((c) => c.lotId)).size,
    contractVersions: contracts.length,
    contractsApproved: contracts.filter((c) => c.approvedAt).length,
    settled: settled.length,
    settledOnTime: settled.filter((s) => s.settledAt && s.settledAt <= s.deadline).length,
    failed: settlements.filter((s) => s.status === "failed").length,
    defaults: count("participant.defaulted"),
    halts: count("session.halted"),
    killSwitch: count("market.kill_switch_on"),
    selfTradeAlerts: store.list("alerts").filter((a) => a.rule === "self_trade").length,
    alerts: store.list("alerts").length,
    limitsSet: count("limit.set"),
  };
}
