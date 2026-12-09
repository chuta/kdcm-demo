import Link from "next/link";
import { CommandForm } from "@/ui/client";
import { ActionButton } from "@/ui/client";
import { dateTime, kes, money } from "@/ui/format";
import { Card, LotLink, Page, Sim, Stat, Status, Table, ViewingNote } from "@/ui/kit";
import { lotContractMap } from "@/domain/queries";
import { canSeeReserve } from "@/domain/reserve";
import { DeliveryForm } from "@/ui/deliveryForm";
import { addDays } from "@/domain/clock";
import { reserveText, workspace } from "@/server/view";

export default async function Cooperative() {
  const w = await workspace("cooperative");
  const { s, participant: me } = w;
  const cfg = s.getConfig();
  const lots = s.list("lots").filter((l) => l.depositorId === me.id).sort((a, b) => b.id.localeCompare(a.id));
  const listings = s.list("listings").filter((l) => l.sellerId === me.id).sort((a, b) => b.ref.localeCompare(a.ref));
  const trades = s.list("trades").filter((t) => t.sellerId === me.id).sort((a, b) => b.executedAt.localeCompare(a.executedAt));
  const account = s.list("accounts").find((a) => a.participantId === me.id);
  const results = s.list("saleResults").filter((r) => r.sellerId === me.id).sort((a, b) => b.at.localeCompare(a.at));
  const kesPaid = s.list("settlements").filter((st) => st.status === "settled" && trades.some((t) => t.id === st.tradeId)).reduce((a, st) => a + st.payoutKes - (st.lender ? st.lender.paidUsd * st.fxRate : 0), 0);
  const allLots = s.list("lots").map((l) => Number(l.id.match(/(\d+)$/)?.[1] ?? 0));
  const nextLotId = `KD-${String(Math.max(0, ...allLots) + 1).padStart(4, "0")}`;
  const products = s.list("categories").map((c) => {
    const cm = s.get("commodities", c.commodityId);
    return { categoryId: c.id, label: `${cm?.name ?? ""} · ${c.name}`, unit: cm?.unit ?? "bags", grades: c.grades.map((g) => g.code) };
  });
  const warehouses = s.list("warehouses").filter((x) => x.licenseStatus === "licensed").map((x) => ({ id: x.id, name: x.name }));
  const defaultValid = addDays(cfg.clock, 14).slice(0, 10);

  return (
    <Page title="Producer / cooperative" subtitle={`${me.name}${me.region ? ` · ${me.region}` : ""}`}>
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={me.name} roleLabel={w.roleLabel} />
      {me.status !== "approved" && <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Registration status: <b>{me.status}</b>. The exchange must approve {me.name} before it can deliver, list or trade.</div>}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Lots" value={lots.length} />
        <Stat label="Open listings" value={listings.filter((l) => l.status === "published").length} />
        <Stat label="Paid to the cooperative" value={kes(kesPaid)} hint={`at KES ${cfg.fxUsdKes} per US$ (illustrative)`} />
        <Stat label="Settlement account" value={money(account?.balance ?? 0)} hint={<span>Highlands Settlement Bank <Sim /></span>} />
      </div>

      <Card title="My lots">
        <Table
          empty="No lots yet."
          head={["Lot", "Grade", "Bags", "Warehouse status", "Certification", "Receipt", "Can list on", ""]}
          rows={lots.map((lot) => {
            const inv = s.list("inventory").find((i) => i.lotId === lot.id && !i.parentId);
            const certs = s.list("certifications").filter((c) => c.lotId === lot.id);
            const receipt = inv && s.list("receipts").find((r) => r.inventoryId === inv.id && !["cancelled"].includes(r.status));
            const map = lotContractMap(s, lot.id);
            const eligible = map.filter((m) => m.eligible);
            const open = listings.find((l) => l.lotId === lot.id && ["draft", "pending_approval", "published"].includes(l.status));
            const canList = eligible.length > 0 && receipt?.status === "issued" && receipt.holderId === me.id && !open;
            return [
              <LotLink key="l" id={lot.id} />,
              lot.grade,
              inv?.bags ?? lot.bags,
              inv ? <Status key="s" s={inv.state} /> : <span key="s" className="text-xs text-stone-500">Delivered, not yet received</span>,
              <span key="c" className="flex flex-col gap-0.5 text-xs">{certs.map((c) => <span key={c.id}>{s.get("schemes", c.schemeId)!.name}: <Status s={c.status} /></span>)}</span>,
              receipt ? <span key="r" className="text-xs">{receipt.ref} <Status s={receipt.status} /></span> : "—",
              <span key="e" className="text-xs">{eligible.map((m) => `${m.contract.contractId} v${m.contract.version}`).join(", ") || (inv ? map.find((m) => m.contract.categoryId === lot.categoryId)?.reasons[0] : "")}</span>,
              canList ? (
                <CommandForm
                  key="f"
                  inline
                  cmd="listing.create"
                  testId={`list-${lot.id}`}
                  base={{ lotId: lot.id, contractId: eligible[0].contract.contractId }}
                  submit="List for sale"
                  success={`${lot.id} submitted for listing approval.`}
                  endOfDay={["validUntil"]}
                  fields={[
                    { name: "bags", label: "Bags", type: "number", defaultValue: inv!.bags, width: "80px" },
                    { name: "reservePrice", label: "Reserve US$/bag", type: "number", defaultValue: "", width: "120px", required: true },
                    { name: "validUntil", label: "Valid until", type: "date", defaultValue: defaultValid, width: "150px" },
                  ]}
                />
              ) : open ? <Status key="o" s={open.status} /> : null,
            ];
          })}
        />
      </Card>

      {me.status === "approved" && (
        <Card title="Record a delivery note">
          <p className="mb-3 text-xs text-stone-500">Deliver a lot to a licensed warehouse. Any configured product can be delivered; the warehouse then checks it against that product&apos;s quality ranges at intake.</p>
          <DeliveryForm products={products} warehouses={warehouses} nextLotId={nextLotId} region={me.region} />
        </Card>
      )}

      <Card title="My listings">
        <Table
          empty="No listings."
          head={["Listing", "Lot", "Contract", "Bags", "Left", "Reserve", "Bids", "Status", ""]}
          rows={listings.map((l) => {
            const c = s.get("contracts", l.contractSpecId)!;
            const bids = s.list("orders").filter((o) => o.listingId === l.id && o.side === "buy" && ["open", "partially_filled"].includes(o.status));
            return [
              l.ref, <LotLink key="l" id={l.lotId} />, `${c.contractId} v${c.version}`, l.bags, l.remainingBags, reserveText(s, w.user, l),
              bids.length ? `${bids.length} (best ${money(Math.max(...bids.map((b) => b.price)))})` : "—",
              <span key="s" className="flex flex-col gap-0.5"><Status s={l.status} />{l.statusReason && l.status !== "published" && <span className="text-xs text-stone-500">{l.statusReason}</span>}</span>,
              ["draft", "pending_approval", "published"].includes(l.status) ? <ActionButton key="a" cmd="listing.withdraw" args={{ id: l.id }} label="Withdraw" kind="danger" confirm="Withdraw this listing? Open bids are cancelled." success="Listing withdrawn." /> : null,
            ];
          })}
        />
      </Card>

      {results.length > 0 && (
        <Card title="Sale results" actions={<span className="text-xs text-stone-500">Reserve, best bid and gap are visible to you and the exchange only. Buyers see &quot;Sold at&quot; or &quot;Not sold&quot;.</span>}>
          <div data-testid="coop-sale-results">
            <Table
              head={["Sale", "Lot", "Outcome", "Bags sold", "Price", "Best bid", "Reserve", "Gap", ""]}
              rows={results.slice(0, 12).map((r) => {
                const sees = canSeeReserve(s, w.user, r.sellerId);
                const waiting = r.outcome === "awaiting_seller";
                return [
                  r.sessionName, <LotLink key="l" id={r.lotId} />,
                  waiting ? <span key="o" className="font-semibold text-amber-800">Awaiting your decision until {dateTime(r.decisionUntil)}</span> : <Status key="o" s={r.outcome} />,
                  r.bagsSold || "—", r.clearingPrice !== undefined ? money(r.clearingPrice) : "—",
                  sees ? (r.bestBid !== undefined ? money(r.bestBid) : "No bids") : "Sealed",
                  sees ? money(r.reserve) : "Sealed",
                  sees && r.bestBid !== undefined && r.bestBid < r.reserve ? <span key="g" className="text-rose-800">{money(r.reserve - r.bestBid)} below</span> : "—",
                  waiting && w.isSelf ? (
                    <span key="d" className="flex gap-2">
                      <ActionButton cmd="sale.acceptBestBid" args={{ id: r.id }} label={`Accept ${money(r.bestBid!)}`} kind="primary" success="Best bid accepted: the lot is sold." testId={`accept-${r.lotId}`} />
                      <ActionButton cmd="sale.declineBestBid" args={{ id: r.id }} label="Decline" success="Declined: the lot is not sold." testId={`decline-${r.lotId}`} />
                    </span>
                  ) : null,
                ];
              })}
            />
          </div>
        </Card>
      )}

      <Card title="Sales and payouts" sim="Settlement bank">
        <Table
          empty="No sales yet."
          head={["Trade", "Lot", "Buyer", "Bags × price", "Value", "Fees", "Net", "Payout", "Settlement", ""]}
          rows={trades.map((t) => {
            const st = s.list("settlements").find((x) => x.tradeId === t.id)!;
            return [
              t.ref, <LotLink key="l" id={t.lotId} />, s.get("participants", t.buyerId)!.name, `${t.bags} × ${money(t.price)}`, money(t.value),
              money(t.value - t.sellerNet), money(t.sellerNet),
              <b key="k" className={st.status === "settled" ? "text-emerald-800" : "text-stone-500"}>{kes(st.payoutKes - (st.lender ? st.lender.paidUsd * st.fxRate : 0))}{st.lender && <span className="block text-[11px] font-normal text-stone-500">after {money(st.lender.paidUsd)} to the lender</span>}</b>,
              <span key="s" className="flex flex-col gap-0.5"><Status s={st.status} /><span className="text-xs text-stone-500">{st.status === "settled" ? `paid ${dateTime(st.settledAt)}` : `due by ${dateTime(st.deadline)}`}</span></span>,
              <Link key="n" href={`/trades/${t.id}`} className="text-xs text-emerald-800 underline">Contract note</Link>,
            ];
          })}
        />
      </Card>
    </Page>
  );
}
