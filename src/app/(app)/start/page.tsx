import Link from "next/link";
import { store } from "@/server/market";
import { Card, Note, Page, Status } from "@/ui/kit";
import { Preloader } from "@/ui/preloader";
import { marketBoard } from "@/domain/board";

// The presenter's map of the demo: one lot, every role (PRD "Demo story").
export default async function Home({ searchParams }: { searchParams: Promise<{ intro?: string }> }) {
  const { intro } = await searchParams;
  const s = store();
  const lot = "KD-0412";
  const nyeri = s.get("participants", "org-nyeri")!;
  const inv = s.list("inventory").find((i) => i.lotId === lot && !i.parentId);
  const certs = s.list("certifications").filter((c) => c.lotId === lot);
  const receipt = s.list("receipts").find((r) => r.lotId === lot && !r.parentReceiptId);
  const listing = s.list("listings").filter((l) => l.lotId === lot).at(-1);
  const contractV2 = s.list("contracts").find((c) => c.contractId === "KDCM-COF-ARA-SPOT" && c.version > 1 && c.status === "approved");
  const trade = s.list("trades").find((t) => t.lotId === lot);
  const settlement = trade && s.list("settlements").find((x) => x.tradeId === trade.id);
  const alerts = s.list("alerts").filter((a) => a.status === "open").length;
  const tana = s.get("participants", "org-tana");
  const added = s.list("contracts").find((c) => !c.contractId.startsWith("KDCM-COF-") && c.status === "approved") ?? s.list("contracts").find((c) => !c.contractId.startsWith("KDCM-COF-"));

  const steps: { n: number; role: string; href: string; title: string; detail: string; done: boolean; state?: string }[] = [
    { n: 1, role: "Exchange admin", href: "/admin", title: "Approve the cooperative", detail: "Approve Nyeri Highlands; reject Sunrise Agro with a reason. Show coffee configured as data.", done: nyeri.status === "approved", state: nyeri.status },
    { n: 2, role: "Warehouse", href: "/warehouse", title: "Receive KD-0412", detail: "40 bags of AA: weight, moisture, location. Send it for certification.", done: !!inv && inv.state !== "received", state: inv?.state },
    { n: 3, role: "Certification", href: "/certification", title: "Certify the lot", detail: "KDCM quality inspection and Rainforest Alliance. Then add a new scheme live, with no code.", done: certs.some((c) => c.schemeId === "sch-kdcm-quality" && c.status === "approved"), state: certs.find((c) => c.schemeId === "sch-kdcm-quality")?.status },
    { n: 4, role: "Warehouse", href: "/warehouse", title: "Issue the warehouse receipt", detail: "Through the central registry (simulated).", done: !!receipt, state: receipt?.status },
    { n: 5, role: "Exchange admin", href: "/admin/contracts", title: "Show and version the contract", detail: "Edit the Arabica contract: v2 is created, submitted and approved (simulated CMA). Old listings keep v1.", done: !!contractV2, state: contractV2 ? `v${contractV2.version} approved` : undefined },
    { n: 6, role: "Cooperative", href: "/cooperative", title: "List KD-0412 at US$320", detail: "The admin publishes it in one click.", done: !!listing && listing.status !== "pending_approval" && listing.status !== "draft", state: listing?.status },
    { n: 7, role: "Broker and buyers", href: `/lots/${lot}`, title: "Bid in Sale 49", detail: "Broker acknowledges Mombasa Green's risk disclosure and bids; two refused bids (off the price step, outside today's price limits); East Africa Specialty bids. Admin closes the sale.", done: !!trade, state: trade ? `${trade.ref} @ US$${trade.price}` : undefined },
    { n: 8, role: "Bank and warehouse", href: "/bank", title: "Settle: delivery versus payment", detail: "Bank confirms payment, warehouse confirms release, cooperative sees its KES payout.", done: settlement?.status === "settled", state: settlement?.status },
    { n: 9, role: "Compliance", href: "/compliance", title: "Surveillance and limits", detail: "Review the self-trade alert; set a limit and show a refused order; halt and resume.", done: false, state: `${alerts} open alert(s)` },
    { n: 10, role: "Public", href: "/market", title: "Market board and traceability", detail: "Symbols, last prices and today's limits, with the market status and ticker; KD-0412's full trace.", done: false },
    { n: 11, role: "Exchange admin", href: "/admin/sandbox", title: "Sandbox controls", detail: "Caps and the kill switch.", done: false },
    { n: 12, role: "Exchange admin", href: "/admin/sandbox", title: "A buyer defaults", detail: "Advance the clock one working day: Tana Coffee Exporters has not paid for Sale 48 by its prompt date, so it is declared in default and suspended, the stock returns to the seller, and a public notice appears.", done: tana?.status === "suspended", state: tana?.status === "suspended" ? "suspended" : undefined },
    { n: 13, role: "Public", href: "/regulations", title: "Regulations in practice", detail: "Each Kenyan rule, the control that enforces it, and the live evidence from what the room just watched.", done: false },
    { n: 14, role: "Exchange admin (optional)", href: "/admin/config", title: "Add a new commodity", detail: "Prefill maize and create it: category and grades, quality ranges, a grading scheme and a draft contract, with no code change. Submit and approve the contract: MZW-G1-NBO appears on the market board. A cooperative can then deliver maize, and the warehouse applies maize's own moisture limit.", done: added?.status === "approved", state: added ? `${added.contractId} ${added.status}` : undefined },
    { n: 15, role: "Buyer and bank (optional)", href: "/buyer#fund", title: "Fund and withdraw", detail: "Daniel's deposit instructions and reference; simulate a transfer, and the bank matches and credits it. The bid form shows what the funds cover. Withdraw part or all of the available balance to a registered bank account, confirmed with a one-time code.", done: false },
    { n: 16, role: "Buyer, seller and admin (optional)", href: "/lots/KD-0413", title: "Sealed reserve", detail: "As Daniel, KD-0413's reserve shows as sealed; bid US$285 and it is accepted without comment. Close Sale 49 as the admin: buyers and market data see only \"Not sold\". As Peter (Kiriti), the cooperative screen shows the best bid was US$5 below the reserve, and the reserve can now be changed for the next sale.", done: false },
    { n: 17, role: "Any member and admin (optional)", href: "/inbox", title: "Notifications", detail: "The bell shows each member's unread messages, raised by every change to their money, stock, orders or obligations. Mandatory events are locked on; members can choose Kiswahili. The admin's Notifications tab holds the event catalogue and the email and SMS delivery log.", done: false },
    { n: 18, role: "Exchange finance and the bank (optional)", href: "/reconciliation", title: "Daily reconciliation", detail: "Advance the clock past 17:00: the reconciliation runs with no one logged in, credits transfers that quote a member ID and queues the breaks (a wrong reference, a duplicate bank line, a receipt with no stock). The bank proposes each fix, exchange finance approves it, and the day is signed off only when the queue is empty.", done: false },
    { n: 19, role: "Cooperative and lender (optional)", href: "/financing", title: "Warehouse receipt financing", detail: "As David, offer KD-0432 to Kilele Agri Finance with consent; as Wanjiru (lender), approve it and the lien is recorded, so the lot cannot be listed. Publish a lower AA price on Exchange admin, Financing and revalue: both are alerted. The lender consents to a sale of Ngare's pledged KD-0431 (it is paid first at settlement) or confirms a cash repayment.", done: false },
  ];

  const introLines = [
    "Connecting to the exchange",
    `Loading ${s.list("lots").length} lots and ${s.list("receipts").length} warehouse receipts`,
    `Syncing the market board: ${marketBoard(s).length} symbols, ${s.list("trades").length} trades`,
    `Applying CMA sandbox rules for ${s.list("participants").filter((p) => p.status === "approved" && !["admin", "compliance"].includes(p.role)).length} members`,
  ];

  return (
    <>
    {intro === "1" && <Preloader lines={introLines} />}
    <Page title="One lot, every participant" subtitle="Nyeri Highlands Coffee Cooperative sells certified lot KD-0412 (40 bags of AA) to East Africa Specialty Buyers Ltd.">
      <Note>
        Pick a demo user in the top bar to act as that participant. Every action is checked on the server against the user&apos;s role and status, so a blocked action
        really is blocked. Use <b>Reset demo</b> between rehearsals.
      </Note>
      <Note>
        How participants join: the <Link href="/membership" className="font-medium underline">membership pages</Link> show the seven membership types and an
        application for each, with a sample for every demo persona. Applications there are not stored.
      </Note>
      <Card title="The hero-lot journey">
        <ol className="divide-y divide-stone-100">
          {steps.map((st) => (
            <li key={st.n} className="flex items-start gap-4 py-2.5">
              <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${st.done ? "bg-emerald-700 text-white" : "bg-stone-200 text-stone-700"}`}>{st.done ? "✓" : st.n}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={st.href} className="font-semibold text-emerald-900 hover:underline">{st.title}</Link>
                  <span className="text-xs text-stone-500">{st.role}</span>
                  {st.state && <Status s={st.state} />}
                </div>
                <p className="text-sm text-stone-600">{st.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>
      <Card title="What is real and what is simulated">
        <div className="grid gap-4 text-sm md:grid-cols-2">
          <div>
            <h3 className="font-semibold">Real logic, running on the server</h3>
            <p className="text-stone-600">Participant approval, certification rules, inventory states, single-use receipts, contract versioning, listing eligibility, call-auction and continuous matching, pre-trade checks, limits, fees, the settlement state machine and the append-only audit log.</p>
          </div>
          <div>
            <h3 className="font-semibold">Simulated, marked with a badge</h3>
            <p className="text-stone-600">The central warehouse receipt registry, certification bodies and labs, the settlement bank, identity checks, and CMA approval and reporting. Each sits behind an interface a real integration would replace.</p>
          </div>
        </div>
      </Card>
    </Page>
    </>
  );
}
