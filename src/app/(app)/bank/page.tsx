import { ActionButton } from "@/ui/client";
import { dateTime, money } from "@/ui/format";
import { Card, LotLink, Note, Page, Sim, Status, Table, ViewingNote } from "@/ui/kit";
import { depositReference } from "@/domain/commands/cash";
import Link from "next/link";
import { workspace } from "@/server/view";

export default async function Bank() {
  const w = await workspace("bank");
  const { s, participant: me } = w;
  const name = (id: string) => s.get("participants", id)?.name ?? id;
  const due = s.list("settlements").filter((st) => st.paymentStatus === "pending" && ["pending", "processing"].includes(st.status));
  const accounts = s.list("accounts");
  const deposits = s.list("deposits").sort((a, b) => (a.status === b.status ? b.ref.localeCompare(a.ref) : a.status === "incoming" ? -1 : 1)).slice(0, 10);
  const withdrawals = s.list("withdrawals").filter((x) => x.status === "completed").sort((a, b) => b.ref.localeCompare(a.ref)).slice(0, 10);
  const bankAccount = (pid: string, id: string) => accounts.find((a) => a.participantId === pid)?.bankAccounts?.find((b) => b.id === id);
  const run = s.list("reconRuns").sort((a, b) => b.at.localeCompare(a.at))[0];
  const openBreaks = s.list("reconExceptions").filter((x) => x.status === "open" || x.status === "proposed");
  const quotesMember = (d: { participantId: string; reference: string }) => d.reference === depositReference(s, d.participantId);

  return (
    <Page title={<>Settlement bank <Sim what="Settlement bank and payment rails" /></> } subtitle={`${me.name} (simulated) · segregated client accounts, payment confirmation, daily reconciliation`}>
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={me.name} roleLabel={w.roleLabel} />
      <Card title="Payments due under delivery versus payment" sim="Payment rails">
        <Table
          empty="No payments due."
          head={["Trade", "Lot", "Buyer", "Amount", "Seller delivery", "Deadline", "Status", ""]}
          rows={due.map((st) => {
            const t = s.get("trades", st.tradeId)!;
            return [t.ref, <LotLink key="l" id={t.lotId} />, name(t.buyerId), money(t.buyerTotal), <Status key="d" s={st.deliveryStatus} />, dateTime(st.deadline), <Status key="s" s={st.status} />, <ActionButton key="a" cmd="settlement.confirmPayment" args={{ tradeId: t.id }} label="Confirm payment" kind="primary" success="Payment confirmed." testId={`pay-${t.lotId}`} />];
          })}
        />
        <p className="mt-2 text-xs text-stone-500">A trade settles only when the payment and the warehouse release are both confirmed. Confirming one leg alone moves it to processing.</p>
      </Card>
      <Card title="Incoming transfers to the client-funds account" sim="Payment rails">
        <Table
          empty="No transfers."
          head={["Transfer", "From", "Reference quoted", "Amount", "Received", "Status", ""]}
          rows={deposits.map((d) => [d.ref, d.payer, <span key="r" className="font-mono">{d.reference}</span>, money(d.amount), dateTime(d.receivedAt), <Status key="s" s={d.status === "incoming" ? "to match" : d.status} tone={d.status === "incoming" ? "amber" : d.status === "returned" ? "grey" : "green"} />, d.status !== "incoming" ? null : quotesMember(d) ? <ActionButton key="a" cmd="funds.creditDeposit" args={{ id: d.id }} label="Match and credit" kind="primary" success={`${d.ref} credited to ${d.payer}.`} testId={`credit-${d.ref}`} /> : <Link key="a" href="/reconciliation" className="text-xs font-medium text-amber-800 underline" data-testid={`unmatched-${d.ref}`}>Unmatched reference: in the exceptions queue</Link>])}
        />
        <p className="mt-2 text-xs text-stone-500">A transfer is matched by the member ID quoted as its reference, then credited to that member&apos;s segregated account. The daily reconciliation credits these automatically; a transfer with any other reference waits in the exceptions queue for a two-person fix.</p>
      </Card>
      <Card title="Withdrawals paid">
        <Table
          empty="No withdrawals."
          head={["Withdrawal", "Member", "Paid", "Fee", "To account", "Bank reference", "Completed"]}
          rows={withdrawals.map((x) => { const b = bankAccount(x.participantId, x.bankAccountId); return [x.ref, name(x.participantId), money(x.amount), money(x.fee), b ? `${b.bank} ${b.number}` : x.bankAccountId, <span key="r" className="font-mono text-xs">{x.bankRef}</span>, dateTime(x.completedAt!)]; })}
        />
      </Card>
      <Card title="Segregated client accounts">
        <Table
          head={["Account", "Client", "Balance", "Held", "Available"]}
          rows={accounts.map((a) => [a.id, name(a.participantId), money(a.balance), money(a.held), money(a.balance - a.held)])}
        />
      </Card>
      <Card title="Daily reconciliation" actions={<Link href="/reconciliation" className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm" data-testid="reconcile">Open reconciliation</Link>}>
        {!run ? <p className="text-sm text-stone-500">No run yet.</p> : (
          <p className="text-sm">Last run {run.ref} for {run.runDate} ({run.trigger === "scheduled" ? "scheduled" : "on demand"}, {dateTime(run.at)}): {run.newExceptions} new break(s), {openBreaks.length} open or awaiting approval. {run.status === "signed_off" ? "Signed off." : "Awaiting sign-off by exchange finance."}</p>
        )}
        {openBreaks.length > 0 && <div className="mt-2"><Note tone="amber">{openBreaks.length} break(s) need a fix. The bank proposes; exchange finance approves.</Note></div>}
      </Card>
    </Page>
  );
}
