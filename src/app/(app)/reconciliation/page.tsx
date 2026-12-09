import { ActionButton, CommandForm } from "@/ui/client";
import { dateTime, money } from "@/ui/format";
import { Card, Grid, KV, Note, Page, Sim, Stat, Status, Table } from "@/ui/kit";
import { ACTIONS_FOR, reconConfig } from "@/domain/commands/recon";
import { Ctx } from "@/domain/context";
import { eatDate, eatTime, isWorkingDay } from "@/domain/clock";
import { requireUser } from "@/server/session";
import { store } from "@/server/market";
import type { ReconAction, ReconciliationException } from "@/domain/types";

const ACTION_LABEL: Record<ReconAction, string> = {
  credit_member: "Credit a member",
  return: "Return to the sender",
  void_line: "Void the bank line (bank error)",
  adjust: "Post an adjusting entry",
  explain: "Explain (no money moves)",
};

const TYPE_TONE = (x: ReconciliationException) => (x.status === "resolved" || x.status === "cleared" ? "green" : x.status === "proposed" ? "blue" : Math.abs(x.amount) >= 1000 ? "red" : "amber");

// D52: the daily reconciliation report, the exceptions queue and sign-off.
export default async function Reconciliation() {
  const user = await requireUser();
  const s = store();
  if (!["admin", "bank", "compliance"].includes(user.role)) {
    return (
      <Page title="Daily reconciliation">
        <Note tone="amber">Reconciliation is restricted to the exchange (finance and compliance) and the settlement bank. Switch to one of those demo users to see it.</Note>
      </Page>
    );
  }
  const cfg = reconConfig(Ctx.system(s));
  const userName = (id?: string) => (id === "system" ? "Scheduled (no one logged in)" : s.get("users", id ?? "")?.name ?? id ?? "");
  const pname = (id?: string) => s.get("participants", id ?? "")?.name ?? id ?? "";
  const runs = s.list("reconRuns").sort((a, b) => b.at.localeCompare(a.at));
  const run = runs[0];
  const all = s.list("reconExceptions");
  const queue = all.filter((x) => x.status === "open" || x.status === "proposed").sort((a, b) => a.raisedAt.localeCompare(b.raisedAt));
  const closed = all.filter((x) => x.status === "resolved" || x.status === "cleared").sort((a, b) => (b.approvedAt ?? b.raisedAt).localeCompare(a.approvedAt ?? a.raisedAt)).slice(0, 10);
  const lines = s.list("statementLines").sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)).slice(0, 15);
  const members = s.list("accounts").map((a) => ({ value: a.id, label: pname(a.participantId) }));
  const canRun = ["admin", "bank"].includes(user.role);
  const canPropose = ["admin", "bank"].includes(user.role);
  const canApprove = ["admin", "compliance"].includes(user.role);
  // Lines received since the last run are not breaks: they wait for the next scheduled run.
  const now = s.getConfig().clock;
  const today = eatDate(now);
  const tonight = isWorkingDay(today, s.getConfig().holidays) && now < eatTime(today, `${cfg.cutOff}:00`);
  const waitingLabel = tonight ? "awaiting tonight's run" : "awaiting the next run";
  const waiting = s.list("statementLines").filter((l) => l.status === "unmatched").length;
  const openForRun = run ? all.filter((x) => (x.status === "open" || x.status === "proposed") && x.raisedAt <= run.at).length : 0;

  const fixCell = (x: ReconciliationException) => {
    if (x.status === "proposed" && x.proposal) {
      const p = x.proposal;
      return (
        <div className="space-y-1.5 text-xs" data-testid={`proposal-${x.id}`}>
          <p><b>{ACTION_LABEL[p.action]}</b>{p.accountId && p.action !== "void_line" ? ` · ${pname(s.get("accounts", p.accountId)?.participantId)}` : ""}{p.amount !== undefined ? ` · ${money(p.amount)}` : ""}</p>
          <p className="text-stone-600">“{p.reason}” proposed by {userName(p.by)}, {dateTime(p.at)}</p>
          {canApprove && (
            p.by === user.id
              ? <p className="text-amber-700">Waiting for a second person: you proposed this fix.</p>
              : <div className="flex flex-wrap gap-1.5">
                  <ActionButton cmd="recon.approve" args={{ id: x.id }} label="Approve fix" kind="primary" success="Fix approved and applied." testId={`approve-${x.id}`} />
                  <ActionButton cmd="recon.reject" args={{ id: x.id }} label="Reject" ask="Why reject?" success="Fix rejected; the break is open again." testId={`reject-${x.id}`} />
                </div>
          )}
        </div>
      );
    }
    if (!canPropose) return <span className="text-xs text-stone-500">Awaiting a proposal from the bank or exchange finance</span>;
    const acts = ACTIONS_FOR[x.type];
    const needsAccount = acts.includes("credit_member") || acts.includes("adjust");
    return (
      <CommandForm
        cmd="recon.propose" inline testId={`fix-${x.id}`} base={{ id: x.id }} submit="Propose fix" success="Fix proposed. A second person must approve it." numbers={["amount"]}
        fields={[
          { name: "action", label: "Fix", type: "select", options: acts.map((a) => ({ value: a, label: ACTION_LABEL[a] })), width: "190px" },
          ...(needsAccount ? [{ name: "accountId", label: "Member", type: "select" as const, options: [{ value: "", label: "Choose…" }, ...members], defaultValue: x.accountId ?? "", width: "200px" }] : []),
          ...(acts.includes("adjust") ? [{ name: "amount", label: "Amount (US$)", type: "number" as const, width: "110px", step: "0.01" }] : []),
          { name: "reason", label: "Reason", placeholder: "e.g. payer confirmed by phone", required: true, width: "220px" },
        ]}
      />
    );
  };

  return (
    <Page
      title={<>Daily reconciliation <Sim what="Bank statement feed (camt.053-style)" /></>}
      subtitle={`Runs automatically at ${cfg.cutOff} EAT each working day on the demo clock. Cash tolerance ${money(cfg.toleranceUsd)} and ${cfg.toleranceDays} working day(s). Any fix needs two people: one proposes, a different person approves.`}
      actions={<>
        {canRun && <ActionButton cmd="recon.run" label="Run reconciliation now" kind="primary" success="Reconciliation run complete." testId="recon-run" />}
        {user.role !== "bank" && <><a className="whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm" href="/api/export/reconciliation">Export breaks</a><a className="whitespace-nowrap rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm" href="/api/export/statement">Export statement</a></>}
      </>}
    >
      {!run ? <Note>No reconciliation has run yet.</Note> : (
        <Card title={<span data-testid="recon-report">Report {run.ref} for {run.runDate}</span>} actions={run.status === "signed_off"
          ? <Status s={`signed off by ${userName(run.signedOffBy)}`} tone="green" />
          : canApprove ? <ActionButton cmd="recon.signOff" args={{ id: run.id }} label="Sign off the day" kind="primary" success={`${run.ref} signed off.`} testId="recon-signoff" /> : <Status s="awaiting sign-off" tone="amber" />}>
          <div className="space-y-4">
            <Grid cols={4}>
              <Stat label="Bank lines considered" value={run.linesConsidered} hint={`${run.matched} matched exactly, ${run.matchedWithinTolerance} within tolerance`} />
              <Stat label="Deposits credited automatically" value={run.autoCredited} hint="Reference quoted a member ID" />
              <Stat label="New breaks" value={run.newExceptions} hint={`${openForRun} still open or awaiting approval`} />
              <Stat label="Client funds" value={money(run.ledgerTotal)} hint={`Bank ${money(run.bankTotal)}`} />
            </Grid>
            {waiting > 0 && <p className="text-sm text-stone-600" data-testid="recon-waiting">{waiting} bank line{waiting === 1 ? "" : "s"} received since this run {waiting === 1 ? "is" : "are"} {waitingLabel} at {cfg.cutOff} EAT{tonight ? " today" : ""}. {waiting === 1 ? "It is" : "They are"} not breaks of {run.runDate}.</p>}
            <KV items={[["Started", `${dateTime(run.at)} · ${run.trigger === "scheduled" ? "scheduled, no one logged in" : `on demand by ${userName(run.startedBy)}`}`], ["Sign-off", run.status === "signed_off" ? `${userName(run.signedOffBy)}, ${dateTime(run.signedOffAt)}` : openForRun ? `Blocked: ${openForRun} break(s) to resolve or explain first` : "Ready to sign off"]]} />
            <Table
              head={["Check", "Result", "Items", "Detail"]}
              rows={run.checks.map((c) => [c.label, <Status key="s" s={c.ok ? "agrees" : "breaks"} tone={c.ok ? "green" : "amber"} />, c.items, <span key="d" className="text-xs">{c.detail}</span>])}
            />
          </div>
        </Card>
      )}

      <Card title={<span data-testid="recon-queue">Exceptions queue ({queue.length})</span>}>
        <Table
          empty="No open breaks. The day can be signed off."
          keys={queue.map((x) => x.id)}
          head={["Break", "Reference", "Amount", "Detail", "Raised", "Fix"]}
          rows={queue.map((x) => [
            <div key="t" className="space-y-1"><Status s={x.type.replace(/_/g, " ")} tone={TYPE_TONE(x)} />{x.alerted && <div className="text-[11px] font-medium text-rose-700">Alerted finance and compliance</div>}</div>,
            <span key="r" className="font-mono text-xs">{x.ref}</span>,
            money(x.amount),
            <span key="d" className="text-xs">{x.detail}</span>,
            <span key="w" className="text-xs">{dateTime(x.raisedAt)}</span>,
            <div key="f" data-testid={`break-${x.type}`}>{fixCell(x)}</div>,
          ])}
        />
      </Card>

      <Grid cols={2}>
        <Card title="Runs">
          <Table
            head={["Run", "Day", "Trigger", "Breaks", "Status"]}
            rows={runs.slice(0, 8).map((r) => [r.ref, r.runDate, r.trigger === "scheduled" ? "Scheduled" : `On demand (${userName(r.startedBy)})`, r.newExceptions, <Status key="s" s={r.status === "signed_off" ? "signed off" : "open"} tone={r.status === "signed_off" ? "green" : "amber"} />])}
          />
        </Card>
        <Card title="Resolved and cleared">
          <Table
            empty="Nothing resolved yet."
            head={["Break", "Reference", "Resolution", "Approved by"]}
            rows={closed.map((x) => [<Status key="t" s={x.type.replace(/_/g, " ")} tone="green" />, <span key="r" className="font-mono text-xs">{x.ref}</span>, <span key="d" className="text-xs">{x.status === "cleared" ? "Cleared itself on a later run" : x.resolution}</span>, x.status === "cleared" ? "—" : `${userName(x.approvedBy)} (proposed by ${userName(x.proposal?.by)})`])}
          />
        </Card>
      </Grid>

      <Card title="Bank statement lines (latest)" sim="Bank statement feed">
        <Table
          head={["Bank ref", "Value date", "Amount", "Reference", "Source", "Status", "Note"]}
          rows={lines.map((l) => [<span key="b" className="font-mono text-xs">{l.bankRef}</span>, l.valueDate, money(l.amount), <span key="r" className="font-mono text-xs">{l.reference}</span>, l.source.replace(/_/g, " "), <Status key="s" s={l.status === "unmatched" ? waitingLabel : l.status === "exception" ? "break" : l.status} tone={l.status === "matched" ? "green" : l.status === "void" ? "grey" : l.status === "exception" ? "amber" : "blue"} />, <span key="n" className="text-xs">{l.matchNote ?? ""}</span>])}
        />
        <p className="mt-2 text-xs text-stone-500">The bank sends its statement for the client-funds account; each line is matched to a ledger entry by reference and amount. Nothing in the ledger is edited: every fix is a new entry with its reason and both names.</p>
      </Card>
    </Page>
  );
}
