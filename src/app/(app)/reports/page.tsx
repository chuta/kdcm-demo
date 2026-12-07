import { dateTime, kes, money } from "@/ui/format";
import { Card, LotLink, Page, Status, Table } from "@/ui/kit";
import { certificationReport, inventoryReport, participantActivity, settlementReport } from "@/domain/queries";
import { eatTime } from "@/domain/clock";
import { store } from "@/server/market";

export default async function Reports({ searchParams }: { searchParams: Promise<{ category?: string; from?: string; to?: string }> }) {
  const f = await searchParams;
  const s = store();
  const lotCat = (lotId: string) => s.get("lots", lotId)?.categoryId;
  const inCat = (lotId: string) => !f.category || lotCat(lotId) === f.category;
  const from = f.from ? eatTime(f.from) : undefined;
  const to = f.to ? eatTime(f.to, "23:59:59") : undefined;
  const inDates = (iso?: string) => !iso || ((!from || iso >= from) && (!to || iso <= to));
  const settlements = settlementReport(s).filter((r) => inCat(r.lotId) && inDates(s.list("trades").find((t) => t.ref === r.tradeRef)?.executedAt));
  const exceptions = settlements.filter((r) => ["failed", "disputed"].includes(r.status));
  return (
    <Page title="Reports" subtitle="Inventory, certification, settlement and participant activity. Test environment: illustrative data.">
      <form className="flex flex-wrap items-end gap-3" action="/reports">
        <div className="flex flex-col gap-1"><label htmlFor="category">Category</label><select id="category" name="category" defaultValue={f.category ?? ""}><option value="">All categories</option>{s.list("categories").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="flex flex-col gap-1"><label htmlFor="from">From</label><input id="from" type="date" name="from" defaultValue={f.from} /></div>
        <div className="flex flex-col gap-1"><label htmlFor="to">To</label><input id="to" type="date" name="to" defaultValue={f.to} /></div>
        <button className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm">Apply</button>
      </form>
      <Card title="Settlement and exceptions">
        <p className="mb-2 text-sm">{settlements.length} settlement(s), {exceptions.length} exception(s).</p>
        <Table head={["Trade", "Lot", "Value", "Payment", "Delivery", "Deadline", "Settled", "Payout", "Status"]} rows={settlements.map((r) => [r.tradeRef, <LotLink key="l" id={r.lotId} />, money(r.value), <Status key="p" s={r.payment} />, <Status key="d" s={r.delivery} />, dateTime(r.deadline), dateTime(r.settledAt), kes(r.payoutKes), <Status key="s" s={r.status} />])} />
      </Card>
      <Card title="Inventory">
        <Table head={["Lot", "Warehouse", "Owner", "Grade", "Bags", "Net kg", "State", "Location"]} rows={inventoryReport(s).filter((r) => inCat(r.lotId)).map((r) => [<LotLink key="l" id={r.lotId} />, r.warehouse, r.owner, r.grade, r.bags, r.netKg.toLocaleString(), <Status key="s" s={r.state} />, r.location])} />
      </Card>
      <Card title="Certification status">
        <Table head={["Lot", "Scheme", "Inspector", "Issued", "Expires", "Status"]} rows={certificationReport(s).filter((r) => inCat(r.lotId) && inDates(r.issuedAt)).map((r) => [<LotLink key="l" id={r.lotId} />, r.scheme, r.inspector, dateTime(r.issuedAt), dateTime(r.expiresAt), <Status key="s" s={r.status} />])} />
      </Card>
      <Card title="Participant activity">
        <Table head={["Participant", "Role", "Status", "Orders", "Refused orders", "Bags bought", "Bags sold"]} rows={participantActivity(s).map((r) => [r.participant, r.role, <Status key="s" s={r.status} />, r.orders, r.rejectedOrders, r.boughtBags, r.soldBags])} />
      </Card>
    </Page>
  );
}
