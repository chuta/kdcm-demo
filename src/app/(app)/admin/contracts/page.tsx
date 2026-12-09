import { ActionButton } from "@/ui/client";
import { ContractEditor } from "@/ui/builders";
import { dateTime, label, money } from "@/ui/format";
import { Card, KV, Page, Status, Table, Tabs, ViewingNote } from "@/ui/kit";
import { ADMIN_TABS } from "@/ui/tabs";
import { workspace } from "@/server/view";

export default async function Contracts() {
  const w = await workspace("admin");
  const { s } = w;
  const all = s.list("contracts");
  const ids = [...new Set(all.map((c) => c.contractId))];
  const schemes = s.list("schemes");
  const schemeName = (id: string) => schemes.find((x) => x.id === id)?.name ?? id;
  const cfg = s.getConfig();

  return (
    <Page title="Contract specifications" subtitle="Each listing references one approved contract version. Approved versions are never edited: a change creates a new version for CMA approval.">
      <Tabs items={ADMIN_TABS} active="/admin/contracts" />
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={w.participant.name} roleLabel={w.roleLabel} />
      {ids.map((cid) => {
        const versions = all.filter((c) => c.contractId === cid).sort((a, b) => b.version - a.version);
        const approved = versions.find((v) => v.status === "approved");
        // A newly onboarded commodity (D48) has only a draft until the CMA approves it.
        const current = approved ?? versions[0];
        const draft = versions.find((v) => v.status === "draft" || v.status === "submitted");
        const cat = s.get("categories", current.categoryId)!;
        const commodity = s.get("commodities", cat.commodityId);
        const listingsOn = (id: string) => s.list("listings").filter((l) => l.contractSpecId === id).length;
        const tradesOn = (id: string) => s.list("trades").filter((t) => t.contractSpecId === id).length;
        return (
          <Card key={cid} title={<>{cid} <span className="font-normal text-stone-500">· {current.name}</span></>} sim="CMA approval">
            <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
              <div>
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold">{approved ? `Current version v${current.version}` : `Proposed v${current.version}: not yet approved, not open for trading`} <Status s={current.status} /></div>
                <KV
                  items={[
                    ["Commodity and category", `${commodity?.name ?? ""} · ${cat.name}`],
                    ["Permitted grades", current.permittedGrades.join(", ")],
                    ["Quality criteria", current.qualityCriteria],
                    ["Required certification", current.requiredSchemeIds.map(schemeName).join(", ")],
                    ["Optional certification", current.optionalSchemeIds.map(schemeName).join(", ") || "—"],
                    ["Quantity per listing", `${current.minBags} to ${current.maxBags} × ${commodity?.unit ?? "bag"}`],
                    ["Lot size and unit", current.lotUnit],
                    ["Price", `${current.priceUnit}, minimum step ${money(current.priceStep)}`],
                    ["Daily price limits", current.priceLimitPct ? `±${+(current.priceLimitPct * 100).toFixed(2)}% of the grade's last price before today` : "None"],
                    ["Delivery centers", current.deliveryCenters.join("; ")],
                    ["Delivery", `${current.deliveryTerms}; within ${current.deliveryPeriodDays} days`],
                    ["Settlement", `Delivery versus payment, T+${current.settlementDays} working days`],
                    ["Matching", current.matchingMode === "call" ? "Call auction (single clearing price at close)" : "Continuous (price-time priority)"],
                    ["Reserve prices", "Sealed: seen only by the seller, its agent and the exchange (D50)"],
                    ["Reference price (no trade yet)", current.referencePrice ? `US$ ${current.referencePrice}` : "Not set"],
                    ["Seller decision window", current.matchingMode === "call" && current.sellerDecisionMins ? `${current.sellerDecisionMins} minutes after the auction` : "Off"],
                    ["Fees and levies", cfg.fees.map((f) => `${f.label} ${+(f.rate * 100).toFixed(3)}%${f.toConfirm ? " (rate to confirm)" : ""}`).join("; ")],
                    ["CMA reference", current.regulatorRef ?? "—"],
                    ["Effective from", dateTime(current.effectiveFrom)],
                  ]}
                />
              </div>
              <div className="space-y-4">
                <div>
                  <div className="mb-1 text-sm font-semibold">Version history</div>
                  <Table
                    head={["Version", "Status", "Change", "Listings", "Trades", ""]}
                    rows={versions.map((v) => [
                      `v${v.version}`,
                      <Status key="s" s={v.status} />,
                      <span key="c" className="text-xs text-stone-600">{v.changeNote ?? v.history.at(-1)?.note}</span>,
                      listingsOn(v.id),
                      tradesOn(v.id),
                      v.status === "draft" ? (
                        <ActionButton key="a" cmd="contract.submit" args={{ id: v.id }} label="Submit to CMA" kind="primary" success={`v${v.version} submitted to the CMA (simulated).`} testId={`submit-${cid}`} />
                      ) : v.status === "submitted" ? (
                        <ActionButton key="a" cmd="contract.approve" args={{ id: v.id }} label="Record CMA approval" kind="primary" success={approved ? `v${v.version} approved. v${approved.version} is superseded.` : `v${v.version} approved. ${cid} is open for trading.`} testId={`approve-${cid}`} />
                      ) : null,
                    ])}
                  />
                </div>
                {draft?.status === "submitted" ? (
                  <p className="text-sm text-stone-600">v{draft.version} is with the CMA ({draft.regulatorRef}). Record the decision above.</p>
                ) : (
                  <div>
                    <div className="mb-1 text-sm font-semibold">{draft ? `Edit draft v${draft.version}` : `Change the contract (creates v${versions[0].version + 1})`}</div>
                    <ContractEditor
                      contractId={cid}
                      current={draft ?? current}
                      schemes={schemes.filter((x) => x.appliesToCategoryIds.includes(current.categoryId) && !current.requiredSchemeIds.includes(x.id)).map((x) => ({ id: x.id, name: x.name }))}
                      grades={cat.grades.map((g) => g.code)}
                    />
                  </div>
                )}
                <p className="text-xs text-stone-500">{label("Listings and trades keep the version they were made on.")}</p>
              </div>
            </div>
          </Card>
        );
      })}
    </Page>
  );
}
