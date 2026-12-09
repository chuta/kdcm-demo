import { ActionButton, CommandForm } from "@/ui/client";
import { dateTime, money } from "@/ui/format";
import { Card, LotLink, Note, Page, Status, Table, ViewingNote } from "@/ui/kit";
import { Ctx } from "@/domain/context";
import { financingConfig, lienOn, pledgeProblems, valuationNote, valueReceipt } from "@/domain/commands/financing";
import { ROLE_LABELS } from "@/domain/permissions";
import { requireUser } from "@/server/session";
import { store } from "@/server/market";
import { addDays, eatDate } from "@/domain/clock";

// D53: a receipt holder borrows against its warehouse receipts from an approved lender.
export default async function Financing() {
  const user = await requireUser();
  const s = store();
  const viewing = ["cooperative", "buyer"].includes(user.role) ? user : s.get("users", "u-faith")!;
  const me = s.get("participants", viewing.participantId)!;
  const c = Ctx.system(s);
  const cfg = financingConfig(c);
  const name = (id: string) => s.get("participants", id)?.name ?? id;
  const lenders = s.list("participants").filter((p) => p.role === "lender" && p.status === "approved");
  const receipts = s.list("receipts").filter((r) => r.holderId === me.id && ["issued", "pledged", "encumbered"].includes(r.status));
  const pledges = s.list("pledges").filter((p) => p.borrowerId === me.id).sort((a, b) => b.ref.localeCompare(a.ref));
  const defaultMaturity = eatDate(addDays(c.now(), 90));

  return (
    <Page title="Financing against warehouse receipts" subtitle={`${me.name} · borrow from an approved financing member, using a pledged receipt as security`}>
      <ViewingNote isSelf={viewing.id === user.id} viewingName={viewing.name} orgName={me.name} roleLabel={ROLE_LABELS[viewing.role]} />
      <Note>KDCM does not lend. The lender decides and sets the interest. KDCM records the pledge, values your coffee from its own prices, and if the coffee is sold, pays the lender first and you the balance. A pledged lot cannot be listed, transferred or pledged again until the lien is released, unless the lender consents to a sale.</Note>

      <Card title={<span data-testid="borrower-receipts">Your receipts</span>}>
        <Table
          empty="You hold no receipts."
          keys={receipts.map((r) => r.id)}
          head={["Receipt", "Lot", "Collateral value", "Most you can borrow", "Status", "Request a pledge"]}
          rows={receipts.map((r) => {
            const lot = s.get("lots", r.lotId)!;
            const v = valueReceipt(c, r);
            const lien = lienOn(c, r);
            const problems = pledgeProblems(c, r, me.id);
            return [
              <span key="r" className="font-mono text-xs">{r.ref}</span>,
              <span key="l"><LotLink id={r.lotId} /> · {lot.grade} · {r.bags} bags</span>,
              v ? <span key="v">{money(v.value)}<span className="block text-[11px] text-stone-500">{money(v.price)}/bag less {v.haircutPct}%</span><span className="block text-[11px] text-stone-500">{v.source.replace(/ \(TR-.*\)$/, "")}</span></span> : "No reference price",
              v ? money(v.maxLoan) : "—",
              <span key="s"><Status s={r.status} />{lien && <span className="block text-[11px] text-stone-500">to {name(lien.lenderId)} ({lien.ref})</span>}</span>,
              problems.length ? <span key="p" className="text-xs text-stone-500" data-testid={`not-eligible-${r.lotId}`}>{problems[0]}</span> : (
                <CommandForm key="f" cmd="pledge.request" inline base={{ receiptId: r.id }} testId={`pledge-${r.lotId}`} submit="Offer for pledge" success="Request sent to the lender." numbers={["principal"]}
                  fields={[
                    { name: "lenderId", label: "Lender", type: "select", options: lenders.map((l) => ({ value: l.id, label: `${l.name} (up to ${Math.min(l.lender?.maxLtvPct ?? cfg.maxLtvPct, cfg.maxLtvPct)}%)` })), width: "230px" },
                    { name: "principal", label: "Amount (US$)", type: "number", required: true, width: "110px", step: "0.01" },
                    { name: "maturity", label: "Repay by", type: "date", defaultValue: defaultMaturity, required: true, width: "150px" },
                    { name: "consent", label: "Consent", type: "select", required: true, options: [{ value: "", label: "Choose…" }, { value: "yes", label: "I consent to this lender seeing this receipt and lot" }], width: "300px" },
                  ]}
                />
              ),
            ];
          })}
        />
      </Card>

      <Card title={<span data-testid="borrower-pledges">Your pledges</span>}>
        <Table
          empty="No pledges yet."
          head={["Pledge", "Lender", "Lot", "Borrowed", "Amount due", "Value now", "Loan-to-value", "Repay by", "Status"]}
          rows={pledges.map((p) => {
            const r = s.get("receipts", p.receiptId)!;
            const v = valueReceipt(c, { ...r, bags: p.bags }, p.lenderId);
            const live = p.status === "active" || p.status === "alert";
            const ltv = v && v.value > 0 && live ? Math.round((p.amountDue / v.value) * 1000) / 10 : undefined;
            return [
              p.ref, name(p.lenderId), <LotLink key="l" id={p.lotId} />, money(p.principal), live ? money(p.amountDue) : "—",
              v && live ? money(v.value) : "—",
              <span key="t" className={ltv !== undefined && ltv > cfg.alertLtvPct ? "font-semibold text-rose-700" : ""}>{ltv !== undefined ? `${ltv}%` : "—"}</span>,
              dateTime(p.maturity).slice(0, 12),
              <div key="s" className="space-y-1">
                <Status s={p.ending ?? p.status} tone={p.ending ? "blue" : undefined} />
                {p.cureBy && <div className="text-[11px] text-rose-700">Top up or repay by {dateTime(p.cureBy).slice(0, 12)}</div>}
                {p.saleConsent && live && <div className="text-[11px] text-emerald-800">The lender consents to a sale: you may list the lot</div>}
                {p.paidToLender ? <div className="text-[11px] text-stone-500">{money(p.paidToLender)} paid to the lender from a sale</div> : null}
                {p.status === "requested" && <ActionButton cmd="pledge.withdraw" args={{ id: p.id }} label="Withdraw request" success="Request withdrawn." testId={`withdraw-${p.ref}`} />}
              </div>,
            ];
          })}
        />
        <p className="mt-2 text-xs text-stone-500" data-testid="valuation-note">{valuationNote(cfg)}</p>
        <p className="mt-1 text-xs text-stone-500">Value alert above {cfg.alertLtvPct}% loan-to-value, with {cfg.cureDays} working days to top up or repay. Sandbox caps: {money(cfg.perBorrowerCapUsd)} per borrower, {money(cfg.totalCapUsd)} in total.</p>
      </Card>
    </Page>
  );
}
