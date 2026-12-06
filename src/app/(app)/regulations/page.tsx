import Link from "next/link";
import type { ReactNode } from "react";
import { Note, Page, Stat } from "@/ui/kit";
import { evidence } from "@/domain/evidence";
import { store } from "@/server/market";

// D44: Kenya's commodity and coffee rules, each mapped to the KDCM control that enforces it and
// live evidence from this demo's records. Plain-language summaries, to be confirmed with counsel.

type Level = "enforced" | "simulated" | "partly";
interface Row {
  id: string;
  instrument: string;
  requirement: string;
  control: string;
  evidence: ReactNode;
  level: Level;
  tryIt?: { href: string; text: string };
}

const LEVEL: Record<Level, [string, string]> = {
  enforced: ["Enforced in the platform", "bg-emerald-50 text-emerald-800 ring-emerald-600/20"],
  simulated: ["Enforced; external system simulated", "bg-sky-50 text-sky-800 ring-sky-600/20"],
  partly: ["Partly covered", "bg-amber-50 text-amber-800 ring-amber-600/25"],
};

function Ev({ n, children }: { n: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="num text-xl font-semibold text-stone-900">{n}</span>
      <span className="text-xs text-stone-600">{children}</span>
    </span>
  );
}

export default async function Regulations() {
  const e = evidence(store());
  const licensed = e.warehouses.filter((w) => w.licenseStatus === "licensed").length;
  const LN41 = "Capital Markets (Commodity Markets) Regulations, 2020 (LN 41/2020)";
  const LN40 = "Capital Markets (Coffee Exchange) Regulations, 2020 (LN 40/2020)";
  const LN102 = "Crops (Coffee) (General) Regulations, 2019 (LN 102/2019)";
  const rows: Row[] = [
    {
      id: "licensed-warehouses", instrument: `${LN41}; Warehouse Receipt System Act, 2019`, level: "enforced",
      requirement: "Only licensed warehouses may hold commodities traded on the exchange.",
      control: "Intake and receipts are refused at a warehouse whose licence is suspended or expired (rule 2).",
      evidence: <Ev n={e.r("warehouse_unlicensed")}>attempts refused · {licensed} of {e.warehouses.length} warehouses licensed</Ev>,
      tryIt: { href: "/warehouse", text: "Act as Joseph G. at Thika Bulk Stores (suspended)" },
    },
    {
      id: "registry", instrument: `Warehouse Receipt System Act, 2019; ${LN41}`, level: "simulated",
      requirement: "Warehouse receipts are issued through the central registry; one receipt cannot back two deals.",
      control: "Every receipt carries a registry reference; a receipt backs at most one open listing or pledge (rule 5).",
      evidence: <Ev n={e.receipts}>receipts with a registry reference · {e.r("encumbered", "duplicate")} duplicates refused</Ev>,
      tryIt: { href: "/warehouse", text: "Issue a receipt" },
    },
    {
      id: "admission", instrument: `${LN41}; Proceeds of Crime and Anti-Money Laundering Act`, level: "simulated",
      requirement: "Only admitted members trade; identity is verified before admission; a suspended member cannot trade.",
      control: "Identity check (simulated) before approval; pending and suspended participants can only view (rule 1).",
      evidence: <Ev n={e.r("participant_not_approved", "participant_suspended", "kyc_failed")}>actions refused · {e.members} active members</Ev>,
      tryIt: { href: "/members", text: "Members register" },
    },
    {
      id: "portal", instrument: LN40, level: "enforced",
      requirement: "The exchange shows buyers each lot's samples, quality and quantity online.",
      control: "Lots list only with every required certification approved and unexpired (rule 3); the lot page shows grade, cup score, moisture, certificates and evidence.",
      evidence: <Ev n={e.certifiedLots}>lots with approved certification · {e.r("incomplete", "not_eligible")} listings refused</Ev>,
      tryIt: { href: "/lots/KD-0412", text: "Open lot KD-0412" },
    },
    {
      id: "contracts", instrument: `${LN40}; ${LN41}`, level: "simulated",
      requirement: "Contract specifications are approved by the CMA; changes need approval too.",
      control: "Approved contracts are never edited: a change is a new version submitted to the CMA (simulated); old listings keep their version (rule 10).",
      evidence: <Ev n={e.contractsApproved}>approved versions · {e.contractVersions} versions on record</Ev>,
      tryIt: { href: "/admin/contracts", text: "Contract versions" },
    },
    {
      id: "dss", instrument: LN102, level: "simulated",
      requirement: "Buyers remit sale proceeds through the Direct Settlement System within 5 working days; growers are paid from it.",
      control: "Delivery versus payment within T+5 working days (Kenyan holidays counted): title moves only when payment and release are both confirmed (rule 9).",
      evidence: <Ev n={`${e.settledOnTime}/${e.settled}`}>settlements completed within T+5 · {e.failed} failed</Ev>,
      tryIt: { href: "/bank", text: "Act as the settlement bank" },
    },
    {
      id: "default", instrument: `${LN102}; exchange rules`, level: "enforced",
      requirement: "A buyer that does not pay by the prompt date can be suspended from trading, and the market is told.",
      control: "When T+5 passes unpaid, the buyer is declared in default and suspended, its bids are cancelled, the stock returns to the seller and a public notice is published (D43).",
      evidence: <Ev n={e.defaults}>{e.defaults === 1 ? "default" : "defaults"} declared · notices published at once</Ev>,
      tryIt: { href: "/admin/sandbox", text: "Advance the clock a working day" },
    },
    {
      id: "orderly", instrument: "Capital Markets Act (Cap. 485A): fair, orderly and efficient markets", level: "enforced",
      requirement: "Prices are formed in an orderly way; the exchange can stop trading.",
      control: "Price step (rule 8) and daily price limits of ±10% (D41); sessions can be halted; a kill switch stops all trading (rule 13).",
      evidence: <Ev n={e.r("price_step", "price_limit", "session_halted", "kill_switch")}>orders refused · {e.halts} halt{e.halts === 1 ? "" : "s"} · {e.killSwitch} market-wide stop{e.killSwitch === 1 ? "" : "s"}</Ev>,
      tryIt: { href: "/market", text: "Market board and today's limits" },
    },
    {
      id: "abuse", instrument: "Capital Markets Act (Cap. 485A): market misconduct", level: "enforced",
      requirement: "No wash trades or self-dealing; unusual activity is surveilled.",
      control: "Self-trades are refused and raise an alert (rule 7); price-deviation and limit-breach alerts go to compliance for review.",
      evidence: <Ev n={e.r("self_trade")}>self-trades refused · {e.alerts} surveillance alert{e.alerts === 1 ? "" : "s"}</Ev>,
      tryIt: { href: "/compliance", text: "Compliance desk" },
    },
    {
      id: "brokers", instrument: LN40, level: "enforced",
      requirement: "Brokers act only for clients who have authorized them, after risk disclosure.",
      control: "A broker order is refused without the client link and the client's risk-disclosure acknowledgment.",
      evidence: <Ev n={e.r("broker_not_authorized", "risk_disclosure")}>broker orders refused</Ev>,
      tryIt: { href: "/broker", text: "Act as Brian T., broker" },
    },
    {
      id: "risk", instrument: "Exchange risk management (CMA supervision)", level: "enforced",
      requirement: "Orders are covered by funds; members have position and value limits.",
      control: "Pre-trade checks hold funds for price, quantity and fees (rule 6) and enforce limits set by compliance.",
      evidence: <Ev n={e.r("funds", "limit")}>orders refused · {e.limitsSet} limit{e.limitsSet === 1 ? "" : "s"} set</Ev>,
      tryIt: { href: "/compliance", text: "Set a limit" },
    },
    {
      id: "sandbox", instrument: "CMA Regulatory Sandbox Policy Guidance Note, 2019", level: "enforced",
      requirement: "Testing stays within agreed caps on value, participants and products.",
      control: "Per-transaction and aggregate value caps, a participant cap and the list of open contracts are configuration, enforced on every order.",
      evidence: <Ev n={e.r("sandbox_cap", "sandbox_closed")}>orders refused by sandbox caps</Ev>,
      tryIt: { href: "/admin/sandbox", text: "Sandbox controls" },
    },
    {
      id: "records", instrument: "Proceeds of Crime and Anti-Money Laundering Act; Capital Markets Act", level: "partly",
      requirement: "Keep complete records; monitor and report suspicious transactions to the Financial Reporting Centre.",
      control: "Every change and every refusal is written to an append-only audit log the database cannot edit (rule 12). Transaction monitoring and reports to the FRC are the next build.",
      evidence: <Ev n={e.auditEvents.toLocaleString()}>audit events · {e.refusalsTotal} refusal{e.refusalsTotal === 1 ? "" : "s"} recorded with reasons</Ev>,
      tryIt: { href: "/audit", text: "Audit log" },
    },
    {
      id: "data", instrument: "Data Protection Act, 2019", level: "partly",
      requirement: "Personal data is processed lawfully, with consent, for a stated purpose.",
      control: "Applicants consent in the membership declaration; the public register shows organizations, not personal contacts.",
      evidence: <Ev n="0">personal contacts on public pages</Ev>,
      tryIt: { href: "/membership/apply", text: "Membership application" },
    },
  ];
  const enforced = rows.filter((r) => r.level !== "partly").length;

  return (
    <Page title="Regulations in practice" subtitle="Each Kenyan requirement, the control that enforces it in KDCM, and live evidence from this demo.">
      <Note tone="amber">Plain-language summaries for discussion, to be confirmed with counsel. The evidence updates as you use the demo: every number is counted from records and the audit log.</Note>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Requirements mapped" value={rows.length} />
        <Stat label="Enforced by the platform" value={`${enforced} of ${rows.length}`} hint="The rest are partly covered" />
        <Stat label="Refusals recorded" value={e.refusalsTotal} hint="Each with its reason" />
        <Stat label="Audit events" value={e.auditEvents.toLocaleString()} hint="Append-only" />
      </div>
      <div className="overflow-hidden rounded-lg border border-stone-200 bg-white" data-testid="regulations">
        <div className="hidden grid-cols-[1.25fr_1.25fr_1fr_0.7fr] gap-5 border-b border-stone-100 px-4 py-2 text-xs font-medium text-stone-500 lg:grid">
          <span>Requirement</span><span>KDCM control</span><span>Live evidence</span><span>Try it</span>
        </div>
        <ol className="divide-y divide-stone-100">
          {rows.map((r) => (
            <li key={r.id} className="grid gap-3 px-4 py-3.5 lg:grid-cols-[1.25fr_1.25fr_1fr_0.7fr] lg:gap-5" data-testid={`reg-${r.id}`}>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-stone-500">{r.instrument}</div>
                <div className="mt-0.5 text-sm font-medium text-stone-900">{r.requirement}</div>
              </div>
              <div className="text-sm text-stone-700">
                <span className={`mb-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${LEVEL[r.level][1]}`}>{LEVEL[r.level][0]}</span>
                <div>{r.control}</div>
              </div>
              <div data-testid={`reg-${r.id}-evidence`}>{r.evidence}</div>
              <div className="text-sm">{r.tryIt && <Link href={r.tryIt.href} className="text-emerald-800 underline underline-offset-2">{r.tryIt.text} →</Link>}</div>
            </li>
          ))}
        </ol>
      </div>
      <p className="text-xs text-stone-500">
        Also relevant: the Capital Markets (Licensing Requirements) (General) Regulations, 2025, under which existing licensees meet any new requirements within twelve months (around Dec 11, 2026). KDCM&apos;s own licensing is outside this demonstrator.
      </p>
    </Page>
  );
}
