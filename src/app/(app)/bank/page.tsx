import { ActionButton } from "@/ui/client";
import { dateTime, money } from "@/ui/format";
import { Card, LotLink, Note, Page, Sim, Status, Table, ViewingNote } from "@/ui/kit";
import type { ReconciliationResult } from "@/domain/queries";
import { workspace } from "@/server/view";

export default async function Bank() {
  const w = await workspace("bank");
  const { s, participant: me } = w;
  const name = (id: string) => s.get("participants", id)?.name ?? id;
  const due = s.list("settlements").filter((st) => st.paymentStatus === "pending" && ["pending", "processing"].includes(st.status));
  const accounts = s.list("accounts");
  const lastRecon = s.listAudit().filter((e) => e.action === "bank.reconciliation_run").at(-1);
  const recon = lastRecon?.after as ReconciliationResult | undefined;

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
      <Card title="Segregated client accounts">
        <Table
          head={["Account", "Client", "Balance", "Held", "Available"]}
          rows={accounts.map((a) => [a.id, name(a.participantId), money(a.balance), money(a.held), money(a.balance - a.held)])}
        />
      </Card>
      <Card title="Daily reconciliation" actions={<ActionButton cmd="bank.reconcile" label="Run reconciliation" kind="primary" success="Reconciliation complete." testId="reconcile" />}>
        {!recon ? <p className="text-sm text-stone-500">Not run yet today.</p> : (
          <div className="space-y-3">
            <p className="text-sm">Run {dateTime(lastRecon!.at)} for {recon.date}: {recon.accounts.filter((a) => a.ok).length} of {recon.accounts.length} accounts agree with the ledger.</p>
            {recon.exceptions.length === 0 ? <Note tone="green">No exceptions.</Note> : (
              <Table head={["Exception", "Account", "Reference", "Amount", "Detail"]} rows={recon.exceptions.map((e) => [<Status key="k" s={e.kind} tone="amber" />, e.accountId, e.ref, money(e.amount), e.detail])} />
            )}
          </div>
        )}
      </Card>
    </Page>
  );
}
