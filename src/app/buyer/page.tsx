import Link from "next/link";
import { dateTime, money } from "@/ui/format";
import { Card, LotLink, Page, Sim, Stat, Status, Table, ViewingNote } from "@/ui/kit";
import { workspace } from "@/server/view";
import { CatalogueCard, type Filters } from "@/ui/catalogue";

export default async function Buyer({ searchParams }: { searchParams: Promise<Filters> }) {
  const f = await searchParams;
  const w = await workspace("buyer");
  const { s, participant: me } = w;
  const acc = s.list("accounts").find((a) => a.participantId === me.id);
  const orders = s.list("orders").filter((o) => o.participantId === me.id && o.side === "buy").sort((a, b) => b.seq - a.seq).slice(0, 12);
  const trades = s.list("trades").filter((t) => t.buyerId === me.id).sort((a, b) => b.executedAt.localeCompare(a.executedAt));
  const limits = s.list("limits").filter((l) => l.participantId === me.id && l.value < Number.MAX_SAFE_INTEGER);
  const owed = trades.map((t) => ({ t, st: s.list("settlements").find((x) => x.tradeId === t.id)! })).filter(({ st }) => ["pending", "processing", "disputed"].includes(st.status));

  return (
    <Page title="Buyer / trader" subtitle={me.name}>
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={me.name} roleLabel={w.roleLabel} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Balance" value={money(acc?.balance)} hint={<span>Highlands Settlement Bank <Sim /></span>} />
        <Stat label="Held for bids and trades" value={money(acc?.held)} />
        <Stat label="Available to bid" value={money(acc ? acc.balance - acc.held : 0)} />
        <Stat label="Trading limits" value={limits.length ? limits.map((l) => (l.type === "max_order_value" ? `${money(l.value)} per order` : `${l.value} bags`)).join(" · ") : "None set"} />
      </div>
      <CatalogueCard s={s} f={f} action="/buyer" />
      <Card title="Payment obligations" sim="Settlement bank">
        <Table
          empty="Nothing owed."
          head={["Trade", "Lot", "Amount payable", "Payment", "Delivery", "Deadline", "Status"]}
          rows={owed.map(({ t, st }) => [<Link key="t" href={`/trades/${t.id}`} className="underline">{t.ref}</Link>, <LotLink key="l" id={t.lotId} />, money(t.buyerTotal), <Status key="p" s={st.paymentStatus} />, <Status key="d" s={st.deliveryStatus} />, dateTime(st.deadline), <Status key="s" s={st.status} />])}
        />
      </Card>
      <Card title="My recent orders">
        <Table
          empty="No orders."
          head={["Order", "Lot", "Price", "Bags", "Filled", "Status", "Placed"]}
          rows={orders.map((o) => {
            const l = s.get("listings", o.listingId)!;
            return [o.ref, <LotLink key="l" id={l.lotId} />, money(o.price), o.bags, o.filledBags, <span key="s" className="flex flex-col gap-0.5"><Status s={o.status} />{o.rejectReason && <span className="text-xs text-rose-800">{o.rejectReason}</span>}</span>, dateTime(o.placedAt)];
          })}
        />
      </Card>
      <Card title="My trades">
        <Table
          empty="No trades."
          head={["Trade", "Lot", "Grade", "Bags", "Price", "Total", "Settlement", "Receipt"]}
          rows={trades.map((t) => {
            const st = s.list("settlements").find((x) => x.tradeId === t.id)!;
            const r = s.list("receipts").find((x) => x.lotId === t.lotId && x.holderId === me.id);
            return [<Link key="t" href={`/trades/${t.id}`} className="underline">{t.ref}</Link>, <LotLink key="l" id={t.lotId} />, t.grade, t.bags, money(t.price), money(t.buyerTotal), <Status key="s" s={st.status} />, r ? `${r.ref}` : "—"];
          })}
        />
      </Card>
    </Page>
  );
}
