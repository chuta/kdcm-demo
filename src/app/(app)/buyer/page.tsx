import Link from "next/link";
import { CommandForm } from "@/ui/client";
import { WithdrawalFlow } from "@/ui/funds";
import { CLIENT_FUNDS_ACCOUNT, depositReference, withdrawalFee } from "@/domain/commands/cash";
import { Ctx } from "@/domain/context";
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
  const available = acc ? Math.round((acc.balance - acc.held) * 100) / 100 : 0;
  const reference = depositReference(s, me.id);
  const deposits = s.list("deposits").filter((d) => d.participantId === me.id).sort((a, b) => b.ref.localeCompare(a.ref)).slice(0, 6);
  const fee = withdrawalFee(Ctx.system(s));
  const bankAccounts = (acc?.bankAccounts ?? []).map((b) => ({ id: b.id, label: `${b.bank} · ${b.currency} ${b.number}`, currency: b.currency }));
  const openWd = s.list("withdrawals").find((x) => x.participantId === me.id && x.status === "awaiting_code");
  // Statement (D49): ledger entries with a running balance, newest first.
  const ENTRY: Record<string, string> = { opening: "Opening balance", deposit: "Deposit", trade_debit: "Trade payment", trade_credit: "Sale proceeds", fee: "Fee", withdrawal: "Withdrawal" };
  let running = 0;
  const statement = s.list("accountEntries").filter((e) => e.accountId === acc?.id).sort((a, b) => a.at.localeCompare(b.at)).map((e) => {
    running = Math.round((running + e.amount) * 100) / 100;
    return { e, after: running, label: e.type === "trade_credit" && /refund/i.test(e.ref) ? "Refund" : e.type === "deposit" && e.amount < 0 ? "Balance adjustment" : ENTRY[e.type] ?? e.type };
  }).reverse().slice(0, 15);
  const owed = trades.map((t) => ({ t, st: s.list("settlements").find((x) => x.tradeId === t.id)! })).filter(({ st }) => ["pending", "processing", "disputed"].includes(st.status));

  return (
    <Page title="Buyer / trader" subtitle={me.name}>
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={me.name} roleLabel={w.roleLabel} />
      {w.isSelf && me.status === "approved" && available <= 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950" data-testid="unfunded-banner">
          <span><b>Fund your account to start bidding.</b> Bids are accepted only up to the funds available in your settlement account.</span>
          <a href="#fund" className="font-medium underline">How to deposit</a>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Balance" value={money(acc?.balance)} hint={<span>Highlands Settlement Bank <Sim /></span>} />
        <Stat label="Held for bids and trades" value={money(acc?.held)} />
        <Stat label="Available to bid" value={money(available)} hint={<a href="#fund" className="underline">Add funds</a>} />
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
      <div id="fund" className="scroll-mt-24">
        <Card title="Fund your account" sim="Settlement bank">
          <div className="grid gap-6 lg:grid-cols-2" data-testid="fund-card">
            <div className="space-y-3 text-sm">
              <p>Bids are accepted only up to your available funds, fees included. Send a bank transfer to the exchange&apos;s segregated client-funds account and quote your member ID as the reference.</p>
              <dl className="grid grid-cols-[150px_1fr] gap-x-4 gap-y-1.5 rounded-md border border-stone-200 bg-stone-50 p-3">
                <dt className="text-stone-500">Bank</dt><dd>{CLIENT_FUNDS_ACCOUNT.bank}</dd>
                <dt className="text-stone-500">Account name</dt><dd>{CLIENT_FUNDS_ACCOUNT.accountName}</dd>
                <dt className="text-stone-500">Account number</dt><dd className="font-mono">{CLIENT_FUNDS_ACCOUNT.number}</dd>
                <dt className="text-stone-500">Currency</dt><dd>{CLIENT_FUNDS_ACCOUNT.currency}</dd>
                <dt className="font-semibold text-stone-700">Your reference</dt><dd><b className="rounded bg-amber-100 px-2 py-0.5 font-mono text-base text-amber-950" data-testid="deposit-reference">{reference}</b></dd>
              </dl>
              <ol className="list-decimal space-y-1 pl-5 text-stone-700">
                <li>Send the transfer from your own bank account, quoting <b className="font-mono">{reference}</b>.</li>
                <li>The settlement bank matches the reference and credits your account, usually the same working day.</li>
                <li>The amount appears under Available to bid, and every movement is on your statement below.</li>
              </ol>
              <p className="text-xs text-stone-500">Test environment: these are not real bank details. A transfer without the right reference cannot be matched and is returned.</p>
            </div>
            <div className="space-y-3">
              <div className="text-sm font-semibold">Incoming transfers</div>
              <Table
                empty="No transfers yet."
                head={["Transfer", "Amount", "Received", "Status"]}
                rows={deposits.map((d) => [d.ref, money(d.amount), dateTime(d.receivedAt), <Status key="s" s={d.status === "incoming" ? "awaiting bank" : "credited"} tone={d.status === "incoming" ? "amber" : "green"} />])}
              />
              {w.isSelf && (
                <div className="rounded-md bg-stone-50 p-3">
                  <div className="mb-2 text-xs text-stone-600">Demo: simulate your bank transfer arriving. The settlement bank then credits it from its own screen.</div>
                  <CommandForm cmd="funds.notifyDeposit" inline testId="deposit" submit="Simulate an incoming transfer" success={`Transfer received with reference ${reference}. The settlement bank will credit it.`} fields={[{ name: "amount", label: "Amount (US$)", type: "number", defaultValue: "10000", width: "150px", required: true, step: "0.01" }, { name: "reference", label: "Reference quoted", defaultValue: reference, width: "170px", hint: "Your member ID. Anything else needs a manual match." }]} />
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
      {w.isSelf && (
        <Card title="Withdraw funds" sim="Settlement bank">
          {bankAccounts.length === 0 ? <p className="text-sm text-stone-500">No bank account is registered for withdrawals. The exchange registers accounts at admission.</p> : (
            <WithdrawalFlow fx={s.getConfig().fxUsdKes} available={available} fee={fee} accounts={bankAccounts} phoneHint={`${w.viewing.name}'s phone`} pending={openWd && { id: openWd.id, ref: openWd.ref, amount: openWd.amount, fee: openWd.fee, total: openWd.total, bankAccountId: openWd.bankAccountId, code: openWd.code }} />
          )}
        </Card>
      )}
      <Card title="Account statement">
        <Table
          empty="No movements yet."
          head={["Date", "Movement", "Reference", "Amount", "Balance after"]}
          rows={statement.map(({ e, after, label }) => [dateTime(e.at), label, <span key="r" className="font-mono text-xs">{e.ref}</span>, <span key="a" className={e.amount < 0 ? "text-rose-800" : "text-emerald-800"}>{e.amount < 0 ? "−" : "+"}{money(Math.abs(e.amount))}</span>, money(after)])}
        />
        <p className="mt-2 text-xs text-stone-500">Funds held for open bids and unsettled trades are not movements: they stay in the balance, shown as Held above, until the bid is cancelled or the trade settles.</p>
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
