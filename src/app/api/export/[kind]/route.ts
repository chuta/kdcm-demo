import { store } from "@/server/market";
import { currentUser } from "@/server/session";
import { certificationReport, inventoryReport, participantActivity, settlementReport, toCsv } from "@/domain/queries";

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  // D50: exports carry restricted data (the audit log holds every reserve), so only the
  // exchange may download them. A signed-in demo user is required.
  const user = await currentUser();
  if (!user || !["admin", "compliance"].includes(user.role)) {
    return new Response("Exports are available to the exchange administrator and compliance only.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const s = store();
  const rows: Record<string, unknown>[] = (() => {
    switch (kind) {
      case "audit": return s.listAudit().map((e) => ({ seq: e.seq, at: e.at, actor: e.actorId, role: e.role, action: e.action, entity: e.entity, entityId: e.entityId, note: e.note, before: e.before, after: e.after }));
      case "trades": return s.list("trades").map((t) => ({ ref: t.ref, executedAt: t.executedAt, lot: t.lotId, grade: t.grade, bags: t.bags, price: t.price, value: t.value, buyer: s.get("participants", t.buyerId)?.name, seller: s.get("participants", t.sellerId)?.name, sandbox: t.sandbox }));
      case "settlements": return settlementReport(s);
      case "inventory": return inventoryReport(s);
      case "certifications": return certificationReport(s);
      case "participants": return participantActivity(s);
      case "sales": return s.list("saleResults").map((r) => ({ sale: r.sessionName, lot: r.lotId, seller: s.get("participants", r.sellerId)?.name, outcome: r.outcome, bagsOffered: r.bagsOffered, bagsSold: r.bagsSold, clearingPrice: r.clearingPrice ?? "", bestBid: r.bestBid ?? "", reserve: r.reserve, decision: r.decision ?? "", at: r.at }));
      case "reconciliation": return s.list("reconExceptions").map((x) => ({ ref: x.ref, type: x.type, check: x.check, amount: x.amount, account: x.accountId ?? "", status: x.status, raisedAt: x.raisedAt, run: x.runId, detail: x.detail, proposedAction: x.proposal?.action ?? "", proposedBy: x.proposal?.by ?? "", reason: x.proposal?.reason ?? "", approvedBy: x.approvedBy ?? "", approvedAt: x.approvedAt ?? "", resolution: x.resolution ?? "" }));
      case "statement": return s.list("statementLines").map((l) => ({ bankRef: l.bankRef, valueDate: l.valueDate, amount: l.amount, currency: l.currency, reference: l.reference, narrative: l.narrative, source: l.source, status: l.status, matchedTo: l.matchedTo ?? "", note: l.matchNote ?? "" }));
      default: return [];
    }
  })();
  return new Response(toCsv(rows), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="kdcm-test-${kind}.csv"` },
  });
}
