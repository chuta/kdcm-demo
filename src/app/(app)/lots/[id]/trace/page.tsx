import { notFound } from "next/navigation";
import { dateTime } from "@/ui/format";
import { Card, KV, LotLink, Page } from "@/ui/kit";
import { lotTimeline } from "@/domain/queries";
import { store } from "@/server/market";

// M11: lot traceability, every step with its timestamp from the append-only audit log.
export default async function Trace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = store();
  const lot = s.get("lots", id);
  if (!lot) notFound();
  const steps = lotTimeline(s, id);
  const coop = s.get("participants", lot.depositorId)!;
  const receipt = s.list("receipts").find((r) => r.lotId === id && !r.parentReceiptId);
  const trade = s.list("trades").find((t) => t.lotId === id);
  return (
    <Page title={`Traceability: ${id}`} subtitle="Every lot stays traceable to its cooperative and factory. Timestamps come from the append-only audit log.">
      <Card>
        <KV items={[["Lot", <LotLink key="l" id={id} />], ["Region and factory", `${lot.region} · ${lot.factory}`], ["Cooperative", coop.name], ["Warehouse", s.get("warehouses", lot.warehouseId)!.name], lot.cupScore !== undefined ? ["Grade and cup score", `${lot.grade} · ${lot.cupScore}`] : ["Grade", lot.grade], ["Receipt", receipt?.ref ?? "—"], ["Trade", trade ? `${trade.ref}, ${s.get("participants", trade.buyerId)!.name}` : "—"]]} />
      </Card>
      <Card title="Timeline">
        <ol className="relative ml-3 border-l-2 border-emerald-200" data-testid="trace">
          {steps.map((t, i) => (
            <li key={i} className="mb-3 ml-5">
              <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-700" />
              <div className="text-sm font-semibold">{t.label}</div>
              <div className="text-xs text-stone-500">{dateTime(t.at)} · {t.actor} ({t.role}){t.note ? ` · ${t.note}` : ""}</div>
            </li>
          ))}
        </ol>
      </Card>
    </Page>
  );
}
