import { notFound } from "next/navigation";
import Link from "next/link";
import { ActionButton, CommandForm } from "@/ui/client";
import { dateTime, money } from "@/ui/format";
import { Card, Grid, KV, Note, Page, Sim, Status, Table } from "@/ui/kit";
import { lotTimeline } from "@/domain/queries";
import { computeFees } from "@/domain/fees";
import { Ctx } from "@/domain/context";
import { activeSession, priceBand } from "@/domain/commands/trading";
import { canSeeReserve, publicOutcome } from "@/domain/reserve";
import { store } from "@/server/market";
import { requireUser } from "@/server/session";

export default async function LotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = store();
  const lot = s.get("lots", id);
  if (!lot) notFound();
  const user = await requireUser();
  const me = s.get("participants", user.participantId)!;
  const name = (pid?: string) => (pid ? s.get("participants", pid)?.name ?? pid : "—");
  const cat = s.get("categories", lot.categoryId)!;
  const commodity = s.get("commodities", cat.commodityId);
  // Cup score and tasting notes only where the category configures a cup score (coffee), D48.
  const cupped = lot.cupScore !== undefined || s.list("qualityParameters").some((p) => p.key === "cup_score" && p.categoryIds.includes(cat.id));
  const inv = s.list("inventory").find((i) => i.lotId === id && !i.parentId);
  const wh = s.get("warehouses", lot.warehouseId)!;
  const receipts = s.list("receipts").filter((r) => r.lotId === id);
  const certs = s.list("certifications").filter((c) => c.lotId === id);
  const listing = s.list("listings").filter((l) => l.lotId === id).sort((a, b) => b.ref.localeCompare(a.ref))[0];
  const contract = listing && s.get("contracts", listing.contractSpecId)!;
  const session = listing && s.list("sessions").find((x) => x.contractId === listing.contractId && x.status !== "closed");
  const orders = listing ? s.list("orders").filter((o) => o.listingId === listing.id) : [];
  const book = orders.filter((o) => o.side === "buy" && ["open", "partially_filled"].includes(o.status)).sort((a, b) => b.price - a.price || a.seq - b.seq);
  const myOrders = orders.filter((o) => o.side === "buy" && (o.participantId === me.id || o.brokerId === me.id)).sort((a, b) => b.seq - a.seq);
  const trades = s.list("trades").filter((t) => t.lotId === id);
  const timeline = lotTimeline(s, id);
  const cfg = s.getConfig();
  const clients = user.role === "broker" ? s.list("brokerClients").filter((b) => b.brokerId === me.id) : [];
  const canBid = listing?.status === "published" && ["buyer", "broker"].includes(user.role);
  const band = contract ? priceBand(Ctx.system(s), contract, lot.grade) : undefined;
  // D50: the reserve is sealed. Only the seller, its agent and the exchange see it.
  const seesReserve = !!listing && canSeeReserve(s, user, listing.sellerId);
  const actsForSeller = !!listing && seesReserve && !["admin", "compliance"].includes(user.role);
  const catalogueOpen = !!listing && (["draft", "pending_approval"].includes(listing.status) || (listing.status === "published" && !activeSession(Ctx.system(s), listing.contractId)));
  const results = listing ? s.list("saleResults").filter((r) => r.lotId === id).sort((a, b) => b.at.localeCompare(a.at)) : [];
  const basis = band?.reference;
  // D49: what the bidder can afford, so a refusal for funds is no surprise.
  const fundsFor = (pid: string) => {
    const a = s.list("accounts").find((x) => x.participantId === pid);
    const avail = a ? Math.round((a.balance - a.held) * 100) / 100 : 0;
    let bags = 0;
    if (listing && basis) for (let n = listing.remainingBags; n > 0; n--) if (computeFees(basis, n, cfg.fees, user.role === "broker").buyerTotal <= avail) { bags = n; break; }
    return { avail, bags };
  };
  const bidders = user.role === "broker" ? clients.map((c) => ({ id: c.clientId, ...fundsFor(c.clientId) })) : [{ id: me.id, ...fundsFor(me.id) }];
  const hint = listing ? computeFees(100, 1, cfg.fees, user.role === "broker") : undefined;

  return (
    <Page title={`Lot ${lot.id}`} subtitle={`${name(lot.depositorId)} · ${lot.region} · ${lot.factory}`} actions={<Link href={`/lots/${id}/trace`} className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm">Traceability</Link>}>
      <Grid cols={3}>
        <Card title="Quality">
          <KV items={[["Commodity", `${commodity?.name ?? ""} · ${cat.name}`], ["Grade", `${lot.grade} (${cat.grades.find((g) => g.code === lot.grade)?.description})`], ...(cupped ? ([["Cup score", lot.cupScore ?? "—"], ["Tasting notes", lot.tastingNotes ?? "—"]] as [string, React.ReactNode][]) : []), ["Quantity", `${inv?.bags ?? lot.bags} × ${commodity?.unit ?? "bag"}`], ["Net weight", inv ? `${inv.netKg.toLocaleString()} kg` : "—"], ["Moisture", inv ? `${inv.moisturePct}%` : "—"]]} />
        </Card>
        <Card title="Warehouse and receipt" sim="Central warehouse receipt registry">
          <KV items={[["Warehouse", `${wh.name} (${wh.licenseStatus})`], ["Location", inv?.location ?? "—"], ["Inventory state", inv ? <Status key="s" s={inv.state} /> : "Not yet received"], ...receipts.map((r) => [r.ref, <span key={r.id}>{name(r.holderId)} · {r.bags} bags · <Status s={r.status} /></span>] as [string, React.ReactNode])]} />
        </Card>
        <Card title="Certification">
          {certs.length === 0 ? <p className="text-sm text-stone-500">None recorded.</p> : (
            <ul className="space-y-2 text-sm">
              {certs.map((c) => (
                <li key={c.id}>
                  <div className="flex items-center gap-2"><b>{s.get("schemes", c.schemeId)!.name}</b> <Status s={c.status} /></div>
                  <div className="text-xs text-stone-500">{c.expiresAt ? `valid until ${dateTime(c.expiresAt)}` : ""} {c.evidence.map((e) => <a key={e.ref} href={`/evidence?ref=${encodeURIComponent(e.ref)}&name=${encodeURIComponent(e.name)}`} className="ml-1 text-emerald-800 underline">{e.name}</a>)}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Grid>

      {listing && contract && (
        <Card title={<>Listing {listing.ref} <span className="font-normal text-stone-500">· {contract.contractId} v{contract.version} · {contract.matchingMode === "call" ? "call auction" : "continuous"}</span></>} actions={<Status s={listing.status} />}>
          <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
            <div className="space-y-3">
              <KV items={[["Reserve", seesReserve ? <span key="r" data-testid="reserve-visible">{money(listing.reservePrice)} per bag <span className="text-xs text-stone-500">(sealed: only the seller, its agent and the exchange see it)</span></span> : <span key="r" data-testid="reserve-sealed" className="text-stone-500">Sealed. Bids below it are accepted; the lot sells only if the best bid meets it.</span>], ["Bags remaining", `${listing.remainingBags} of ${listing.bags}`], ["Today's price limits", band ? <span key="b" data-testid="price-band">{money(band.lower)} to {money(band.upper)} <span className="text-stone-500">(±{Math.round(contract.priceLimitPct * 100)}% of {money(band.reference)}, {band.tradeRef ? `last ${band.grade} price` : "contract reference price"})</span></span> : "None"], ["Session", session ? <span key="s">{session.name} <Status s={session.status} /></span> : "No session open"], ["Delivery", contract.deliveryCenters.join("; ")], ["Settlement", `DvP, T+${contract.settlementDays} working days`], ["Valid until", dateTime(listing.validUntil)]]} />
              {contract.matchingMode === "call" && <Note>Bids are collected during the session. At close, the highest bids fill first and everyone pays one clearing price: the lowest accepted bid. Bidder names are hidden.</Note>}
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">Order book (bids)</div>
              <Table
                empty="No bids yet."
                head={["Price (US$/bag)", "Bags", "Time", "Bidder"]}
                rows={book.map((o) => [money(o.price), o.bags - o.filledBags, dateTime(o.placedAt), o.participantId === me.id || o.brokerId === me.id ? <b key="m">You{o.brokerId ? ` (for ${name(o.participantId)})` : ""}</b> : <span key="h" className="text-stone-400">Hidden</span>])}
              />
            </div>
          </div>
          {canBid && (
            <div className="mt-4 rounded-md bg-stone-50 p-3">
              <div className="mb-2 text-sm font-semibold">{user.role === "broker" ? "Place a bid for a client" : "Place a bid"}</div>
              {user.role === "broker" && clients.filter((c) => !c.riskDisclosureAckAt).map((c) => (
                <div key={c.id} className="mb-2 flex items-center gap-3 text-sm">
                  <span>{name(c.clientId)} has not acknowledged the risk disclosure.</span>
                  <ActionButton cmd="broker.acknowledge" args={{ brokerId: me.id, clientId: c.clientId }} label="Record risk disclosure acknowledgment" success="Risk disclosure acknowledged." testId={`ack-${c.clientId}`} />
                </div>
              ))}
              <CommandForm
                cmd="order.place"
                inline
                testId="bid"
                base={{ listingId: listing.id }}
                submit="Submit bid"
                success="Bid accepted. Pre-trade checks passed and funds are held."
                fields={[
                  ...(user.role === "broker" ? [{ name: "clientId", label: "Client", type: "select" as const, options: clients.map((c) => ({ value: c.clientId, label: name(c.clientId) })) }] : []),
                  { name: "price", label: "Price US$/bag", type: "number", defaultValue: "", width: "130px", required: true, step: "any" },
                  { name: "bags", label: "Bags", type: "number", defaultValue: listing.remainingBags, width: "90px" },
                ]}
              />
              <div className="mt-2 rounded border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700" data-testid="bid-funds">
                {bidders.map((b) => (
                  <div key={b.id}>
                    {user.role === "broker" && <b>{name(b.id)}: </b>}
                    Available to bid <b>{money(b.avail)}</b>.{" "}
                    {basis ? (b.bags > 0 ? <>At today&apos;s reference price of {money(basis)} a bag, that covers up to <b>{b.bags} bags</b> including fees.</> : <>Not enough for one bag at today&apos;s reference price of {money(basis)}.</>) : <>Your bid and fees are held from this when you submit.</>}
                    {user.role === "buyer" && <> <Link href="/buyer#fund" className="text-emerald-800 underline">Add funds</Link></>}
                  </div>
                ))}
              </div>
              {hint && <p className="mt-2 text-xs text-stone-500">Buyer fees from configuration: {hint.lines.filter((l) => l.payer === "buyer").map((l) => `${l.label} ${+(l.rate * 100).toFixed(3)}%${l.toConfirm ? " (rate to confirm)" : ""}`).join(", ")}. Funds are checked at the settlement bank <Sim />.</p>}
            </div>
          )}
          {actsForSeller && catalogueOpen && (
            <div className="mt-4 rounded-md bg-stone-50 p-3" data-testid="reserve-change">
              <div className="mb-2 text-sm font-semibold">Change the reserve</div>
              <CommandForm cmd="listing.setReserve" inline testId="reserve" base={{ id: listing.id }} submit="Save reserve" success="Reserve changed. Buyers are not told." fields={[{ name: "reservePrice", label: "New reserve US$/bag", type: "number", defaultValue: listing.reservePrice, width: "140px", required: true, step: "any" }]} />
              <p className="mt-1 text-xs text-stone-500">You can change it until the catalogue closes, when the next sale opens. Every change is in the audit log.</p>
            </div>
          )}
          {myOrders.length > 0 && (
            <div className="mt-4">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">Your orders on this listing</div>
              <Table
                head={["Order", "For", "Price", "Bags", "Filled", "Status", ""]}
                rows={myOrders.map((o) => [o.ref, name(o.participantId), money(o.price), o.bags, o.filledBags, <span key="s" className="flex flex-col gap-0.5"><Status s={o.status} />{o.rejectReason && <span className="text-xs text-rose-800">{o.rejectReason}</span>}</span>, ["open", "partially_filled"].includes(o.status) ? <ActionButton key="c" cmd="order.cancel" args={{ id: o.id }} label="Cancel" success="Order cancelled." /> : null])}
              />
            </div>
          )}
        </Card>
      )}

      {results.length > 0 && (
        <Card title="Sale results" actions={seesReserve ? <span className="text-xs text-stone-500">Best bid and reserve: visible to the seller and the exchange only</span> : undefined}>
          <div data-testid="sale-results"><Table
            head={["Sale", "Outcome", "Bags sold", "Price", ...(seesReserve ? ["Best bid", "Reserve", "Gap", ""] : [])]}
            rows={results.map((r) => {
              const o = publicOutcome(r);
              const waiting = r.outcome === "awaiting_seller";
              return [
                r.sessionName,
                waiting && !seesReserve ? "Not sold" : waiting ? <span key="o" className="font-semibold text-amber-800">Awaiting your decision until {dateTime(r.decisionUntil)}</span> : <b key="o" data-testid={`outcome-${r.sessionName}`}>{o.label}</b>,
                o.bags ?? "—",
                o.price !== undefined ? money(o.price) : "—",
                ...(seesReserve ? [
                  r.bestBid !== undefined ? money(r.bestBid) : "No bids",
                  money(r.reserve),
                  r.bestBid !== undefined && r.bestBid < r.reserve ? <span key="g" className="text-rose-800">{money(r.reserve - r.bestBid)} below</span> : "—",
                  waiting && actsForSeller ? (
                    <span key="d" className="flex gap-2">
                      <ActionButton cmd="sale.acceptBestBid" args={{ id: r.id }} label={`Accept ${money(r.bestBid!)}`} kind="primary" success="Best bid accepted: the lot is sold." testId={`accept-${r.id}`} />
                      <ActionButton cmd="sale.declineBestBid" args={{ id: r.id }} label="Decline" success="Declined: the lot is not sold." testId={`decline-${r.id}`} />
                    </span>
                  ) : null,
                ] : []),
              ];
            })}
          /></div>
        </Card>
      )}

      {trades.length > 0 && (
        <Card title="Trades">
          <Table
            head={["Trade", "Buyer", "Bags", "Price", "Value", "Settlement", ""]}
            rows={trades.map((t) => [t.ref, name(t.buyerId), t.bags, money(t.price), money(t.value), <Status key="s" s={s.list("settlements").find((x) => x.tradeId === t.id)?.status} />, <Link key="n" href={`/trades/${t.id}`} className="text-xs text-emerald-800 underline">Contract note</Link>])}
          />
        </Card>
      )}

      <Card title="Recent history" actions={<Link href={`/lots/${id}/trace`} className="text-sm text-emerald-800 underline">Full traceability</Link>}>
        <Table head={["When", "Step", "By"]} rows={timeline.slice(-6).reverse().map((t) => [dateTime(t.at), t.label, `${t.actor} (${t.role})`])} />
      </Card>
    </Page>
  );
}
