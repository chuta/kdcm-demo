import { store } from "@/server/market";
import { certificationReport, inventoryReport, participantActivity, settlementReport, toCsv } from "@/domain/queries";

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const s = store();
  const rows: Record<string, unknown>[] = (() => {
    switch (kind) {
      case "audit": return s.listAudit().map((e) => ({ seq: e.seq, at: e.at, actor: e.actorId, role: e.role, action: e.action, entity: e.entity, entityId: e.entityId, note: e.note, before: e.before, after: e.after }));
      case "trades": return s.list("trades").map((t) => ({ ref: t.ref, executedAt: t.executedAt, lot: t.lotId, grade: t.grade, bags: t.bags, price: t.price, value: t.value, buyer: s.get("participants", t.buyerId)?.name, seller: s.get("participants", t.sellerId)?.name, sandbox: t.sandbox }));
      case "settlements": return settlementReport(s);
      case "inventory": return inventoryReport(s);
      case "certifications": return certificationReport(s);
      case "participants": return participantActivity(s);
      default: return [];
    }
  })();
  return new Response(toCsv(rows), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="kdcm-test-${kind}.csv"` },
  });
}
