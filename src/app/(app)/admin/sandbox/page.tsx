import { ActionButton, CommandForm } from "@/ui/client";
import { dateTime, money } from "@/ui/format";
import { Card, Grid, KV, Note, Page, Stat, Tabs, ViewingNote } from "@/ui/kit";
import { ADMIN_TABS } from "@/ui/tabs";
import { workspace } from "@/server/view";

export default async function Sandbox() {
  const w = await workspace("admin");
  const { s } = w;
  const cfg = s.getConfig();
  const sb = cfg.sandbox;
  const tested = s.list("trades").filter((t) => t.executedAt >= sb.testStart);
  const used = tested.reduce((a, t) => a + t.value, 0);
  const activeParticipants = s.list("participants").filter((p) => p.status === "approved" && !["admin", "compliance"].includes(p.role)).length;
  const activeListings = s.list("listings").filter((l) => l.status === "published").length;
  const contractIds = [...new Set(s.list("contracts").map((c) => c.contractId))];

  return (
    <Page title="Sandbox controls" subtitle="How a restricted CMA sandbox test could run. All limits are illustrative; real limits are set with the regulator and legal advisers.">
      <Tabs items={ADMIN_TABS} active="/admin/sandbox" />
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={w.participant.name} roleLabel={w.roleLabel} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Test volume used" value={money(used)} hint={`of ${money(sb.aggregateCapUsd)} cap · ${tested.length} trade(s) since ${dateTime(sb.testStart)}`} />
        <Stat label="Active participants" value={activeParticipants} hint={`cap ${sb.maxActiveParticipants}`} />
        <Stat label="Active listings" value={activeListings} hint={`cap ${sb.maxActiveListings}`} />
        <Stat label="Per-transaction cap" value={money(sb.maxTransactionUsd)} />
      </div>
      <Grid>
        <Card title="Emergency controls">
          <div className="space-y-3">
            {sb.killSwitch ? (
              <>
                <Note tone="red">The kill switch is on. Every session is halted and all new orders are refused. Open orders stay in the book.</Note>
                <ActionButton cmd="market.killSwitch" args={{ on: false }} label="Turn the kill switch off" success="Kill switch off. Resume sessions from the admin desk." testId="kill-off" />
              </>
            ) : (
              <ActionButton cmd="market.killSwitch" args={{ on: true }} label="Kill switch: stop all trading now" kind="danger" confirm="Halt every session and refuse all new orders?" success="Kill switch on. All trading stopped." testId="kill-on" />
            )}
          </div>
        </Card>
        <Card title="Demo clock">
          <KV items={[["Now (EAT)", dateTime(cfg.clock)], ["Kenyan public holidays", cfg.holidays.join(", ")]]} />
          <div className="mt-3 flex items-center gap-3">
            <ActionButton cmd="clock.advance" label="Advance one working day" success="Clock advanced. Expiries and settlement deadlines were checked." testId="advance-clock" />
            <span className="text-xs text-stone-500">Moving the clock runs the time rules: certificate and listing expiry, and T+5 settlement failure.</span>
          </div>
        </Card>
      </Grid>
      <Card title="Test caps">
        <CommandForm
          cmd="sandbox.update"
          inline
          submit="Save caps"
          success="Sandbox caps saved."
          fields={[
            { name: "maxTransactionUsd", label: "Max transaction (US$)", type: "number", defaultValue: sb.maxTransactionUsd },
            { name: "aggregateCapUsd", label: "Aggregate volume cap (US$)", type: "number", defaultValue: sb.aggregateCapUsd },
            { name: "maxActiveParticipants", label: "Max active participants", type: "number", defaultValue: sb.maxActiveParticipants },
            { name: "maxActiveListings", label: "Max active listings", type: "number", defaultValue: sb.maxActiveListings },
          ]}
          numbers={["maxTransactionUsd", "aggregateCapUsd", "maxActiveParticipants", "maxActiveListings"]}
          wrapIn="changes"
        />
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs font-medium text-stone-600">Contracts open for trading in this test:</span>
          {contractIds.map((cid) => {
            const open = sb.openContractIds.includes(cid);
            return (
              <ActionButton
                key={cid}
                cmd="sandbox.update"
                args={{ changes: { openContractIds: open ? sb.openContractIds.filter((x) => x !== cid) : [...sb.openContractIds, cid] } }}
                label={`${open ? "✓ " : ""}${cid}`}
                kind={open ? "primary" : "secondary"}
                success="Saved."
              />
            );
          })}
        </div>
      </Card>
      <Card title="Records and the test report">
        <div className="flex flex-wrap gap-2 text-sm">
          {[["audit", "Audit log"], ["trades", "Trades"], ["settlements", "Settlements and exceptions"], ["inventory", "Inventory"], ["certifications", "Certification status"], ["participants", "Participant activity"], ["sales", "Sale results (restricted)"]].map(([k, t]) => (
            <a key={k} href={`/api/export/${k}`} className="rounded-md border border-stone-300 px-3 py-1.5 hover:bg-stone-50">{t} (CSV)</a>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-500">Every export is labeled &quot;Test environment: illustrative data&quot;. Exports are for the exchange administrator and compliance only, because they carry restricted data such as reserve prices.</p>
      </Card>
      <Card title="Innovation layer (optional)">
        <p className="text-sm text-stone-600">Off by default. When on, it would show each receipt as a token on a simulated ledger with its ownership history. Not built for this demonstration unless approved; nothing token-related is visible while it is off.</p>
      </Card>
    </Page>
  );
}
