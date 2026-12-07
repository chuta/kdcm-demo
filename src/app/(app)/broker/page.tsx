import Link from "next/link";
import { ActionButton } from "@/ui/client";
import { dateTime, money } from "@/ui/format";
import { Card, LotLink, Page, Status, Table, ViewingNote } from "@/ui/kit";
import { CatalogueCard, type Filters } from "@/ui/catalogue";
import { workspace } from "@/server/view";
import { depositReference } from "@/domain/commands/cash";

export default async function Broker({ searchParams }: { searchParams: Promise<Filters> }) {
  const f = await searchParams;
  const w = await workspace("broker");
  const { s, participant: me } = w;
  const name = (id: string) => s.get("participants", id)?.name ?? id;
  const clients = s.list("brokerClients").filter((b) => b.brokerId === me.id);
  const clientIds = new Set(clients.map((c) => c.clientId));
  const orders = s.list("orders").filter((o) => o.brokerId === me.id).sort((a, b) => b.seq - a.seq);
  const trades = s.list("trades").filter((t) => t.brokerId === me.id || clientIds.has(t.buyerId)).sort((a, b) => b.executedAt.localeCompare(a.executedAt));

  return (
    <Page title="Broker / exchange member" subtitle={`${me.name} · places orders for the clients it is authorized for`}>
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={me.name} roleLabel={w.roleLabel} />
      <Card title="Authorized clients">
        <Table
          head={["Client", "Status", "Risk disclosure", "Limits", "Available funds", "Deposit reference", ""]}
          rows={clients.map((c) => {
            const p = s.get("participants", c.clientId)!;
            const acc = s.list("accounts").find((a) => a.participantId === c.clientId);
            const limits = s.list("limits").filter((l) => l.participantId === c.clientId && l.value < Number.MAX_SAFE_INTEGER);
            return [
              <b key="n">{p.name}</b>,
              <Status key="s" s={p.status} />,
              c.riskDisclosureAckAt ? <span key="r" className="text-sm">Acknowledged {dateTime(c.riskDisclosureAckAt)}</span> : <Status key="r" s="pending" />,
              limits.map((l) => (l.type === "max_order_value" ? `${money(l.value)} per order` : `${l.value} bags`)).join(", ") || "None",
              money(acc ? acc.balance - acc.held : 0),
              <span key="ref" className="font-mono text-xs">{depositReference(s, c.clientId)}</span>,
              !c.riskDisclosureAckAt ? <ActionButton key="a" cmd="broker.acknowledge" args={{ brokerId: me.id, clientId: c.clientId }} label="Record acknowledgment" success="Risk disclosure acknowledged." testId={`ack-${c.clientId}`} /> : null,
            ];
          })}
        />
        <p className="mt-2 text-xs text-stone-500">A client must acknowledge the terms and risk disclosure before its first order through the broker (Regulations 43 and 44). To bid, open a lot from the catalogue. Clients fund their own segregated accounts by bank transfer, quoting their deposit reference.</p>
      </Card>
      <CatalogueCard s={s} f={f} action="/broker" />
      <Card title="Orders placed for clients">
        <Table
          empty="No orders."
          head={["Order", "Client", "Lot", "Price", "Bags", "Status", "Placed"]}
          rows={orders.map((o) => [o.ref, name(o.participantId), <LotLink key="l" id={s.get("listings", o.listingId)!.lotId} />, money(o.price), o.bags, <span key="s" className="flex flex-col gap-0.5"><Status s={o.status} />{o.rejectReason && <span className="text-xs text-rose-800">{o.rejectReason}</span>}</span>, dateTime(o.placedAt)])}
        />
      </Card>
      <Card title="Client trade history and contract notes">
        <Table
          empty="No trades."
          head={["Trade", "Client", "Lot", "Bags", "Price", "Broker fee", "Settlement", ""]}
          rows={trades.map((t) => [t.ref, name(t.buyerId), <LotLink key="l" id={t.lotId} />, t.bags, money(t.price), money(t.fees.find((x) => x.code === "broker")?.amount ?? 0), <Status key="s" s={s.list("settlements").find((x) => x.tradeId === t.id)?.status} />, <Link key="n" href={`/trades/${t.id}`} className="text-xs text-emerald-800 underline">Contract note</Link>])}
        />
      </Card>
    </Page>
  );
}
