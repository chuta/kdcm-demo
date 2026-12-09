import { ActionButton, CommandForm } from "@/ui/client";
import { dateTime, money } from "@/ui/format";
import { Card, Grid, LotLink, Note, Page, Stat, Status, Table, Tabs } from "@/ui/kit";
import { Ctx } from "@/domain/context";
import { collateralPrice, financingConfig, haircutFor, valueReceipt } from "@/domain/commands/financing";
import { ADMIN_TABS } from "@/ui/tabs";
import { store } from "@/server/market";
import { requireUser } from "@/server/session";

// D53: the exchange's controls for warehouse receipt financing, and the pledge register.
export default async function FinancingAdmin() {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const s = store();
  const c = Ctx.system(s);
  const cfg = financingConfig(c);
  const name = (id: string) => s.get("participants", id)?.name ?? id;
  const pledges = s.list("pledges").sort((a, b) => b.ref.localeCompare(a.ref));
  const live = pledges.filter((p) => p.status === "active" || p.status === "alert");
  const pledged = live.reduce((t, p) => t + p.principal, 0);
  const lenders = s.list("participants").filter((p) => p.role === "lender");
  const pledgedGrades = new Set(pledges.map((p) => p.grade));
  const allGrades = s.list("contracts").filter((k) => k.status === "approved").flatMap((k) => k.permittedGrades.map((g) => ({ categoryId: k.categoryId, contractId: k.contractId, grade: g })));
  // Grades KDCM can value today, or that back a pledge; the rest are listed by name only.
  const grades = allGrades.filter((g) => collateralPrice(c, g.categoryId, g.grade) || pledgedGrades.has(g.grade));
  const unpriced = allGrades.filter((g) => !grades.includes(g)).map((g) => g.grade);
  const valuations = s.list("pledgeValuations").sort((a, b) => b.valuedAt.localeCompare(a.valuedAt) || Number(b.id.slice(3)) - Number(a.id.slice(3))).slice(0, 10);

  return (
    <Page title="Exchange administrator" subtitle="Warehouse receipt financing: limits, collateral prices and the pledge register">
      <Tabs items={ADMIN_TABS} active="/admin/financing" />
      <Note>KDCM does not lend. It records each pledge, values the collateral from its own prices, blocks any listing, transfer or second pledge of a pledged receipt, and pays the lender first from a sale. Figures are sandbox placeholders to confirm with the pilot lender.</Note>
      <Grid cols={4}>
        <Stat label="Live pledges" value={live.length} hint={`${pledges.filter((p) => p.status === "requested").length} request(s) waiting for a lender`} />
        <Stat label="Pledged against the sandbox cap" value={money(pledged)} hint={`of ${money(cfg.totalCapUsd)} (${Math.round((pledged / cfg.totalCapUsd) * 100)}%)`} />
        <Stat label="Value alerts" value={live.filter((p) => p.status === "alert").length} hint={`above ${cfg.alertLtvPct}% loan-to-value`} />
        <Stat label="Financing members" value={lenders.length} hint={lenders.map((l) => `${l.name.split(" ")[0]} ${l.lender?.maxLtvPct}%`).join(" · ")} />
      </Grid>

      <Grid cols={2}>
        <Card title="Limits and alerts">
          {isAdmin ? (
            <CommandForm cmd="financing.configure" testId="financing-config" submit="Save limits" success="Financing limits saved." numbers={["maxLtvPct", "alertLtvPct", "cureDays", "maturityNoticeDays", "totalCapUsd", "perBorrowerCapUsd"]}
              fields={[
                { name: "maxLtvPct", label: "Maximum loan-to-value (%)", type: "number", defaultValue: cfg.maxLtvPct, hint: "Each lender sets its own within this" },
                { name: "alertLtvPct", label: "Value alert above (%)", type: "number", defaultValue: cfg.alertLtvPct },
                { name: "cureDays", label: "Days to top up or repay", type: "number", defaultValue: cfg.cureDays, hint: "Working days; to confirm" },
                { name: "maturityNoticeDays", label: "Maturity reminder (working days)", type: "number", defaultValue: cfg.maturityNoticeDays },
                { name: "totalCapUsd", label: "Sandbox cap, total pledged (US$)", type: "number", defaultValue: cfg.totalCapUsd },
                { name: "perBorrowerCapUsd", label: "Sandbox cap per borrower (US$)", type: "number", defaultValue: cfg.perBorrowerCapUsd },
              ]}
            />
          ) : <p className="text-sm text-stone-500">Only the exchange administrator can change these.</p>}
        </Card>
        <Card title="Collateral prices and haircuts by grade" actions={isAdmin ? <ActionButton cmd="financing.revalue" label="Revalue pledges now" kind="primary" success="Pledges revalued." testId="revalue" /> : undefined}>
          <Table
            head={["Grade", "Price (US$/bag)", "Source", "Haircut", isAdmin ? "Publish a price" : ""]}
            keys={grades.map((g) => g.contractId + g.grade)}
            rows={grades.map((g) => {
              const p = collateralPrice(c, g.categoryId, g.grade);
              return [
                g.grade,
                p ? money(p.price) : "—",
                <span key="s" className="text-xs">{p?.source ?? "No price yet"}</span>,
                `${haircutFor(cfg, g.grade)}%`,
                isAdmin ? <CommandForm key="f" cmd="financing.setPrice" inline base={{ grade: g.grade }} testId={`price-${g.grade.replace(/\s+/g, "-")}`} submit="Publish" success={`Collateral price for ${g.grade} saved.`} fields={[{ name: "price", label: "US$/bag", type: "number", width: "90px", step: "0.01", placeholder: "last price" }]} /> : null,
              ];
            })}
          />
          {unpriced.length > 0 && <p className="mt-2 text-xs text-stone-500">No price yet, so not pledgeable: {unpriced.join(", ")}.</p>}
          <p className="mt-2 text-xs text-stone-500">Pledges are revalued every working day when the demo clock moves. Publishing a price, or leaving it empty to use the last cleared price, takes effect at the next revaluation.</p>
        </Card>
      </Grid>

      <Card title={<span data-testid="pledge-register">Pledge register</span>}>
        <Table
          empty="No pledges."
          head={["Pledge", "Borrower", "Lender", "Lot", "Advanced", "Amount due", "Value now", "Loan-to-value", "Maturity", "Consent", "Status"]}
          rows={pledges.map((p) => {
            const r = s.get("receipts", p.receiptId)!;
            const v = valueReceipt(c, { ...r, bags: p.bags }, p.lenderId);
            const isLive = p.status === "active" || p.status === "alert";
            const ltv = v && v.value > 0 && isLive ? Math.round((p.amountDue / v.value) * 1000) / 10 : undefined;
            return [p.ref, name(p.borrowerId), name(p.lenderId), <span key="l"><LotLink id={p.lotId} /> · {p.grade} · {p.bags}</span>, money(p.principal), isLive ? money(p.amountDue) : "—", v && isLive ? money(v.value) : "—", ltv !== undefined ? `${ltv}%` : "—", dateTime(p.maturity).slice(0, 12), <span key="c" className="font-mono text-xs">{p.consentRef}</span>, <Status key="s" s={p.ending ?? p.status} tone={p.ending ? "blue" : undefined} />];
          })}
        />
      </Card>
      <Card title="Latest valuations">
        <Table empty="None yet." head={["Pledge", "Valued", "Price", "Haircut", "Collateral", "Amount due", "Loan-to-value", "Alert"]}
          rows={valuations.map((v) => [s.get("pledges", v.pledgeId)?.ref ?? v.pledgeId, dateTime(v.valuedAt), money(v.referencePrice), `${v.haircutPct}%`, money(v.collateralValue), money(v.amountDue), `${v.ltvNowPct}%`, v.alertRaised ? <Status key="a" s="alert" /> : "—"])} />
      </Card>
    </Page>
  );
}
