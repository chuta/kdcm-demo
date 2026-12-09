import { ActionButton, CommandForm } from "@/ui/client";
import { ReceiptCheck } from "@/ui/financing";
import { dateTime, money } from "@/ui/format";
import { Card, Grid, KV, LotLink, Note, Page, Stat, Status, Table, ViewingNote } from "@/ui/kit";
import { Ctx } from "@/domain/context";
import { financingConfig, valuationNote, valueReceipt } from "@/domain/commands/financing";
import { workspace } from "@/server/view";

// D53: the financing member's read-only view of what is pledged, or offered, to it. KDCM does not lend.
export default async function Lender() {
  const w = await workspace("lender");
  const { s, participant: me } = w;
  const c = Ctx.system(s);
  const cfg = financingConfig(c);
  const name = (id: string) => s.get("participants", id)?.name ?? id;
  const mine = s.list("pledges").filter((p) => p.lenderId === me.id);
  const requests = mine.filter((p) => p.status === "requested");
  const live = mine.filter((p) => p.status === "active" || p.status === "alert");
  const closed = mine.filter((p) => !["requested", "active", "alert"].includes(p.status)).slice(-10).reverse();
  const val = (p: (typeof mine)[number]) => {
    const r = s.get("receipts", p.receiptId)!;
    return valueReceipt(c, { ...r, bags: p.bags }, p.lenderId);
  };
  const exposure = live.reduce((t, p) => t + p.amountDue, 0);

  return (
    <Page title="Financing member" subtitle={`${me.name} · licence ${me.lender?.licenseRef ?? "—"} (${me.lender?.regulator ?? ""}) · lends up to ${me.lender?.maxLtvPct ?? cfg.maxLtvPct}% of collateral value`}>
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={me.name} roleLabel={w.roleLabel} />
      <Note>You see only receipts pledged to you, or offered to you with the borrower&apos;s recorded consent. You make every credit decision and set the interest; KDCM records the lien, values the coffee daily from its own prices and pays you first if the coffee is sold.</Note>
      <Grid cols={4}>
        <Stat label="Requests waiting" value={requests.length} />
        <Stat label="Live pledges" value={live.length} hint={`${live.filter((p) => p.status === "alert").length} on value alert`} />
        <Stat label="Amount due to you" value={money(exposure)} hint="As you last reported it" />
        <Stat label="Paid to you from sales" value={money(mine.reduce((t, p) => t + (p.paidToLender ?? 0), 0))} />
      </Grid>

      <Card title={<span data-testid="lender-requests">Pledge requests ({requests.length})</span>}>
        <Table
          empty="No requests."
          keys={requests.map((p) => p.id)}
          head={["Request", "Borrower", "Collateral", "Value (after haircut)", "Asked", "Maturity", "Consent", "Decision"]}
          rows={requests.map((p) => {
            const v = val(p);
            return [
              p.ref, name(p.borrowerId),
              <span key="c"><LotLink id={p.lotId} /> · {p.grade} · {p.bags} bags</span>,
              v ? <span key="v">{money(v.value)}<span className="block text-xs text-stone-500">{p.bags} × {money(v.price)} less {v.haircutPct}%; up to {money(v.maxLoan)}</span></span> : "—",
              money(p.principal), dateTime(p.maturity).slice(0, 12),
              <span key="n" className="font-mono text-xs">{p.consentRef}</span>,
              <div key="d" className="space-y-1.5">
                <CommandForm cmd="pledge.approve" inline base={{ id: p.id }} testId={`approve-${p.ref}`} submit="Approve and record lien" success={`${p.ref} approved; the lien is recorded.`} numbers={["principal"]}
                  fields={[{ name: "termsRef", label: "Loan agreement ref", placeholder: "KAF/WRF/2026/…", required: true, width: "160px" }, { name: "principal", label: "Amount (US$)", type: "number", defaultValue: p.principal, width: "110px", step: "0.01" }]} />
                <ActionButton cmd="pledge.decline" args={{ id: p.id }} label="Decline" ask="Reason for the borrower" success="Request declined." testId={`decline-${p.ref}`} />
              </div>,
            ];
          })}
        />
      </Card>

      <Card title={<span data-testid="lender-pledges">Pledged to you ({live.length})</span>}>
        <Table
          empty="Nothing pledged to you."
          keys={live.map((p) => p.id)}
          head={["Pledge", "Borrower", "Collateral", "Advanced", "Amount due", "Value now", "Loan-to-value", "Maturity", "Status", ""]}
          rows={live.map((p) => {
            const v = val(p);
            const ltv = v && v.value > 0 ? Math.round((p.amountDue / v.value) * 1000) / 10 : undefined;
            return [
              <span key="r">{p.ref}<span className="block font-mono text-[11px] text-stone-500">{p.termsRef}</span></span>,
              name(p.borrowerId),
              <span key="c"><LotLink id={p.lotId} /> · {p.grade} · {p.bags} bags</span>,
              money(p.principal),
              <span key="d">{money(p.amountDue)}<span className="block text-[11px] text-stone-500">reported {dateTime(p.amountDueAt).slice(0, 12)}</span></span>,
              v ? <span key="v">{money(v.value)}<span className="block text-[11px] text-stone-500">{money(v.price)}/bag · {v.source.replace(/ \(TR-.*\)$/, "").replace(/ sale price/, " sale")}</span></span> : "—",
              <span key="l" className={ltv !== undefined && ltv > cfg.alertLtvPct ? "font-semibold text-rose-700" : ""}>{ltv !== undefined ? `${ltv}%` : "—"}</span>,
              dateTime(p.maturity).slice(0, 12),
              <span key="s"><Status s={p.status} />{p.cureBy && <span className="block text-[11px] text-rose-700">top up or repay by {dateTime(p.cureBy).slice(0, 12)}</span>}{p.saleConsent && <span className="block text-[11px] text-stone-500">sale consented</span>}</span>,
              <div key="a" className="flex flex-col items-start gap-1.5">
                <CommandForm cmd="pledge.reportClaim" inline base={{ id: p.id }} testId={`claim-${p.ref}`} submit="Report amount due" success="Amount due recorded." numbers={["amount"]} fields={[{ name: "amount", label: "Amount due (US$)", type: "number", defaultValue: p.amountDue, width: "120px", step: "0.01" }]} />
                {!p.saleConsent && <ActionButton cmd="pledge.consentSale" args={{ id: p.id }} label="Consent to a sale" success="Sale consented. You are paid first from the proceeds." testId={`consent-${p.ref}`} />}
                <ActionButton cmd="pledge.confirmRepayment" args={{ id: p.id }} label="Confirm repayment" kind="primary" confirm="Confirm you have been repaid in full? The lien will be released." success="Repayment confirmed; lien released." testId={`repaid-${p.ref}`} />
              </div>,
            ];
          })}
        />
      </Card>

      <Grid cols={2}>
        <Card title="Receipt check">
          <ReceiptCheck />
        </Card>
        <Card title="Closed">
          <Table empty="Nothing closed yet." head={["Pledge", "Lot", "Outcome", "Paid to you from a sale"]}
            rows={closed.map((p) => [p.ref, <LotLink key="l" id={p.lotId} />, <Status key="s" s={p.ending ?? p.status} tone={p.ending ? "blue" : "grey"} />, p.paidToLender ? money(p.paidToLender) : "—"])} />
        </Card>
      </Grid>
      <Card title="Exchange rules for financing (sandbox)">
        <KV items={[["Maximum loan-to-value", `${cfg.maxLtvPct}% (yours: ${me.lender?.maxLtvPct ?? cfg.maxLtvPct}%)`], ["Haircuts by grade", Object.entries(cfg.haircutPct).map(([g, h]) => `${g === "*" ? "other" : g} ${h}%`).join(" · ")], ["Value alert", `above ${cfg.alertLtvPct}% loan-to-value; ${cfg.cureDays} working days to top up or repay`], ["Sandbox caps", `${money(cfg.totalCapUsd)} in total, ${money(cfg.perBorrowerCapUsd)} per borrower`]]} />
        <p className="mt-2 text-xs text-stone-500">{valuationNote(cfg)}</p>
      </Card>
    </Page>
  );
}
