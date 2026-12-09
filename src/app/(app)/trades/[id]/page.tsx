import { notFound } from "next/navigation";
import { dateTime, kes, money, pct } from "@/ui/format";
import { Card, Grid, KV, LotLink, Page, Sim, Status, Table } from "@/ui/kit";
import { contractNote } from "@/domain/queries";
import { store } from "@/server/market";

export default async function TradePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = store();
  const note = contractNote(s, id);
  if (!note) notFound();
  const lot = s.get("lots", note.lotId);
  const unit = (lot && s.get("commodities", s.get("categories", lot.categoryId)?.commodityId ?? "")?.unit) ?? "50 kg bag";
  const st = s.list("settlements").find((x) => x.tradeId === id)!;
  const line = (l: { label: string; rate: number; amount: number; toConfirm?: boolean }) => [`${l.label}${l.toConfirm ? " (rate to confirm)" : ""}`, pct(l.rate), money(l.amount)];
  return (
    <Page title={`Contract note ${note.tradeRef}`} subtitle={`Executed ${dateTime(note.executedAt)} · Test environment: illustrative data`}>
      <Grid>
        <Card title="Trade">
          <KV items={[["Contract", note.contract], ["Lot", <LotLink key="l" id={note.lotId} />], ["Grade", note.grade], ["Quantity", `${note.bags} × ${unit}`], ["Price", `${money(note.price)} per ${unit}`], ["Value", money(note.value)], ["Buyer", note.buyer], ["Seller", note.seller], ["Broker", note.broker ?? "None (direct)"]]} />
        </Card>
        <Card title="Clearing and settlement" sim="Settlement bank and warehouse systems">
          <KV items={[["Status", <Status key="s" s={st.status} />], ["Buyer payment", <span key="p"><Status s={st.paymentStatus} /> {st.bankRef}</span>], ["Seller delivery", <span key="d"><Status s={st.deliveryStatus} /> {st.releaseRef}</span>], ["Deadline (T+5)", dateTime(st.deadline)], ["Settled", dateTime(st.settledAt)], ["Cooperative payout", `${money(st.payoutUsd)} = ${kes(st.payoutKes)} at ${st.fxRate}`], ...(st.lender ? [["Paid to the lender first", `${money(st.lender.paidUsd)} to ${s.get("participants", st.lender.id)?.name} (${st.lender.pledgeRef}); the cooperative receives ${money(st.payoutUsd - st.lender.paidUsd)}`] as [string, string]] : [])]} />
        </Card>
      </Grid>
      <Grid>
        <Card title="Buyer charges">
          <Table head={["Item", "Rate", "Amount"]} rows={[["Trade value", "", money(note.value)], ...note.buyerLines.map(line), [<b key="t">Total payable</b>, "", <b key="v">{money(note.buyerTotal)}</b>]]} />
        </Card>
        <Card title="Seller deductions">
          <Table head={["Item", "Rate", "Amount"]} rows={[["Trade value", "", money(note.value)], ...note.sellerLines.map(line), [<b key="t">Net to seller</b>, "", <b key="v">{money(note.sellerNet)}</b>]]} />
        </Card>
      </Grid>
      <p className="text-xs text-stone-500">Fee and levy rates come from configuration. Payment and release confirmations are <Sim />.</p>
    </Page>
  );
}
