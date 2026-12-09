import { ActionButton } from "@/ui/client";
import { dateTime, label, money } from "@/ui/format";
import { Card, LotLink, Page, Sim, Status, Table, Tabs, ViewingNote } from "@/ui/kit";
import { reserveText, workspace } from "@/server/view";
import { ROLE_LABELS } from "@/domain/permissions";
import { ADMIN_TABS } from "@/ui/tabs";


export default async function Admin() {
  const w = await workspace("admin");
  const { s } = w;
  const participants = s.list("participants").filter((p) => !["admin"].includes(p.role)).sort((a, b) => (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1));
  const pendingListings = s.list("listings").filter((l) => l.status === "pending_approval");
  const contracts = [...new Set(s.list("contracts").filter((c) => c.status === "approved").map((c) => c.contractId))];
  const sessions = s.list("sessions");

  return (
    <Page title="Exchange administrator" subtitle="KDCM operations desk">
      <Tabs items={ADMIN_TABS} active="/admin" />
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={w.participant.name} roleLabel={w.roleLabel} />

      <Card title="Participants" sim="Identity checks">
        <Table
          head={["Organization", "Role", "Registration", "Identity check", "Status", ""]}
          keys={participants.map((p) => p.id)}
          rows={participants.map((p) => [
              <span key="n" className="font-medium">{p.name}</span>,
              ROLE_LABELS[p.role],
              <span key="r" className="text-stone-600">{p.regNo}</span>,
              p.kyc ? <span key="k" className="flex items-center gap-1.5"><Status s={p.kyc.result} /><span className="text-xs text-stone-500">{p.kyc.ref}</span></span> : "—",
              <span key="s" className="flex flex-col items-start gap-0.5"><Status s={p.status} />{p.statusReason && <span className="text-xs text-stone-500">{p.statusReason}</span>}</span>,
              p.status === "pending" ? (
                <div key="a" className="flex gap-2">
                  <ActionButton cmd="participant.approve" args={{ id: p.id }} label="Approve" kind="primary" success={`${p.name} approved.`} testId={`approve-${p.id}`} />
                  <ActionButton cmd="participant.reject" args={{ id: p.id }} label="Reject" kind="danger" ask="Reason for rejection" success={`${p.name} rejected.`} testId={`reject-${p.id}`} />
                  <ActionButton cmd="participant.kyc" args={{ id: p.id }} label="Re-run identity check" success="Identity check recorded (simulated)." />
                </div>
              ) : null,
            ])}
        />
      </Card>

      <Card title="Listings awaiting approval">
        <Table
          empty="No listings are waiting for approval."
          head={["Listing", "Lot", "Seller", "Contract", "Bags", "Reserve (US$/bag)", "Valid until", ""]}
          rows={pendingListings.map((l) => {
            const c = s.get("contracts", l.contractSpecId)!;
            return [
              l.ref,
              <LotLink key="l" id={l.lotId} />,
              s.get("participants", l.sellerId)!.name,
              `${c.contractId} v${c.version}`,
              l.bags,
              reserveText(s, w.user, l),
              dateTime(l.validUntil),
              <div key="a" className="flex gap-2">
                <ActionButton cmd="listing.publish" args={{ id: l.id }} label="Approve and publish" kind="primary" success={`${l.ref} published.`} testId={`publish-${l.lotId}`} />
                <ActionButton cmd="listing.decline" args={{ id: l.id }} label="Decline" kind="danger" ask="Reason" />
              </div>,
            ];
          })}
        />
      </Card>

      <Card title="Trading sessions">
        <div className="space-y-4">
          {contracts.map((cid) => {
            const active = sessions.find((x) => x.contractId === cid && x.status !== "closed");
            const last = sessions.filter((x) => x.contractId === cid).at(-1);
            const listed = s.list("listings").filter((l) => l.contractId === cid && l.status === "published");
            const bids = (lid: string) => s.list("orders").filter((o) => o.listingId === lid && o.side === "buy" && active && o.sessionId === active.id && ["open", "partially_filled"].includes(o.status));
            return (
              <div key={cid} className="rounded-md border border-stone-200 p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold">{cid}</span>
                  <span className="text-xs text-stone-500">{label(s.list("contracts").find((c) => c.contractId === cid && c.status === "approved")!.matchingMode === "call" ? "call auction" : "continuous")}</span>
                  {active ? <><span className="text-sm">{active.name}</span><Status s={active.status} /><span className="text-xs text-stone-500">opened {dateTime(active.openedAt)}</span></> : <span className="text-sm text-stone-500">No session open{last ? ` (last: ${last.name}, closed ${dateTime(last.closedAt)})` : ""}</span>}
                  <div className="ml-auto flex gap-2">
                    {!active && <ActionButton cmd="session.open" args={{ contractId: cid }} label="Open next session" kind="primary" success="Session opened." testId={`open-${cid}`} />}
                    {active?.status === "open" && <ActionButton cmd="session.halt" args={{ id: active.id }} label="Halt" kind="danger" success={`${active.name} halted.`} />}
                    {active?.status === "halted" && <ActionButton cmd="session.resume" args={{ id: active.id }} label="Resume" success={`${active.name} resumed.`} testId={`resume-${cid}`} />}
                    {active && <ActionButton cmd="session.close" args={{ id: active.id }} label={active.mode === "call" ? "Close and run the auction" : "Close session"} kind="primary" confirm={`Close ${active.name}? ${active.mode === "call" ? "The auction clears every listing now." : ""}`} testId={`close-${cid}`} success={`${active.name} closed.`} />}
                  </div>
                </div>
                {active && (
                  <div className="mt-2">
                    <Table
                      empty="No published listings in this contract."
                      head={["Lot", "Grade", "Bags left", "Reserve", "Bids in session", "Best bid"]}
                      rows={listed.map((l) => {
                        const b = bids(l.id);
                        return [<LotLink key="l" id={l.lotId} />, s.get("lots", l.lotId)!.grade, l.remainingBags, reserveText(s, w.user, l), b.length, b.length ? money(Math.max(...b.map((x) => x.price))) : "—"];
                      })}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
      <p className="text-xs text-stone-500">Identity checks are <Sim /> through the identity adapter.</p>
    </Page>
  );
}
