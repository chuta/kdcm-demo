import { ActionButton, CommandForm } from "@/ui/client";
import { dateTime, money } from "@/ui/format";
import { Card, Grid, LotLink, Page, Status, Table, ViewingNote } from "@/ui/kit";
import { workspace } from "@/server/view";

export default async function Compliance() {
  const w = await workspace("compliance");
  const { s, participant: me } = w;
  const name = (id: string) => s.get("participants", id)?.name ?? id;
  const alerts = s.list("alerts").sort((a, b) => (a.status === "open" ? -1 : 1) - (b.status === "open" ? -1 : 1) || b.raisedAt.localeCompare(a.raisedAt));
  const limits = s.list("limits").filter((l) => l.value < Number.MAX_SAFE_INTEGER);
  const traders = s.list("participants").filter((p) => ["buyer", "broker", "cooperative"].includes(p.role) && ["approved", "suspended"].includes(p.status));
  const disputes = s.list("settlements").filter((x) => x.status === "disputed");
  const sessions = s.list("sessions").filter((x) => x.status !== "closed");

  return (
    <Page title="Compliance / risk officer" subtitle={me.name}>
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={me.name} roleLabel={w.roleLabel} />
      <Card title="Surveillance alerts">
        <Table
          empty="No alerts."
          head={["Raised", "Rule", "Participant", "Detail", "Severity", "Status", ""]}
          rows={alerts.map((a) => [
            dateTime(a.raisedAt),
            <Status key="r" s={a.rule} tone="violet" />,
            name(a.participantId),
            <span key="d" className="text-xs">{a.detail}</span>,
            <Status key="v" s={a.severity} />,
            <span key="s" className="flex flex-col gap-0.5"><Status s={a.status} />{a.outcome && <span className="text-xs text-stone-500">{a.outcome}</span>}</span>,
            a.status === "open" ? <ActionButton key="a" cmd="alert.review" args={{ id: a.id }} askArg="outcome" ask="Investigation outcome" label="Record outcome" success="Outcome recorded; alert closed." testId={`review-${a.id}`} /> : null,
          ])}
        />
      </Card>
      <Grid>
        <Card title="Trading and position limits">
          <CommandForm
            cmd="limits.set"
            testId="set-limit"
            submit="Set limit"
            success="Limit set. Orders over it are refused."
            fields={[
              { name: "participantId", label: "Participant", type: "select", options: traders.filter((p) => p.role !== "cooperative").map((p) => ({ value: p.id, label: p.name })) },
              { name: "type", label: "Limit", type: "select", options: [{ value: "max_order_value", label: "Maximum order value (US$)" }, { value: "position_bags", label: "Position limit (bags)" }] },
              { name: "value", label: "Value", type: "number", defaultValue: "", required: true },
            ]}
          />
          <div className="mt-3">
            <Table
              empty="No limits set."
              head={["Participant", "Limit", "Value", ""]}
              rows={limits.map((l) => [name(l.participantId), l.type === "max_order_value" ? "Max order value" : "Position (bags)", l.type === "max_order_value" ? money(l.value) : l.value, <ActionButton key="x" cmd="limits.set" args={{ participantId: l.participantId, type: l.type, value: null }} label="Remove" success="Limit removed." />])}
            />
          </div>
        </Card>
        <Card title="Participants and market halts">
          <Table
            head={["Participant", "Status", ""]}
            rows={traders.map((p) => [
              p.name,
              <span key="s" className="flex flex-col gap-0.5"><Status s={p.status} />{p.status === "suspended" && <span className="text-xs text-stone-500">{p.statusReason}</span>}</span>,
              p.status === "approved" ? <ActionButton key="a" cmd="participant.suspend" args={{ id: p.id }} ask="Reason for suspension" label="Suspend" kind="danger" success={`${p.name} suspended.`} /> : <ActionButton key="a" cmd="participant.reinstate" args={{ id: p.id }} label="Reinstate" success={`${p.name} reinstated.`} />,
            ])}
          />
          <div className="mt-3 space-y-2">
            {sessions.map((x) => (
              <div key={x.id} className="flex items-center gap-3 text-sm">
                <span>{x.contractId} {x.name}</span> <Status s={x.status} />
                {x.status === "open" && <ActionButton cmd="session.halt" args={{ id: x.id }} label="Halt trading" kind="danger" success={`${x.name} halted.`} testId={`halt-${x.contractId}`} />}
                {x.status === "halted" && <span className="text-xs text-stone-500">The exchange administrator resumes trading.</span>}
              </div>
            ))}
          </div>
        </Card>
      </Grid>
      <Card title="Settlement disputes">
        <Table
          empty="No disputes."
          head={["Trade", "Lot", "Dispute", "Deadline", ""]}
          rows={disputes.map((d) => {
            const t = s.get("trades", d.tradeId)!;
            return [t.ref, <LotLink key="l" id={t.lotId} />, d.disputeNote, dateTime(d.deadline), <div key="a" className="flex gap-2"><ActionButton cmd="settlement.resolve" args={{ tradeId: t.id, outcome: "processing" }} askArg="note" ask="Outcome" label="Resume settlement" /><ActionButton cmd="settlement.resolve" args={{ tradeId: t.id, outcome: "failed" }} askArg="note" ask="Outcome" label="Fail the trade" kind="danger" /></div>];
          })}
        />
      </Card>
    </Page>
  );
}
