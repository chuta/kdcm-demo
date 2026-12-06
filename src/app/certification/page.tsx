import { ActionButton } from "@/ui/client";
import { SchemeBuilder } from "@/ui/builders";
import { CertForm } from "@/ui/certForm";
import { dateTime } from "@/ui/format";
import { Card, LotLink, Page, Status, Table, ViewingNote } from "@/ui/kit";
import { lotContractMap } from "@/domain/queries";
import { workspace } from "@/server/view";

export default async function Certification() {
  const w = await workspace("certifier");
  const { s, participant, viewing } = w;
  const schemes = s.list("schemes").filter((x) => x.active);
  const lots = s
    .list("inventory")
    .filter((i) => !i.parentId && ["in_certification", "available", "reserved"].includes(i.state))
    .map((i) => ({ inv: i, lot: s.get("lots", i.lotId)! }))
    .sort((a, b) => (a.inv.state === "in_certification" ? -1 : 1) - (b.inv.state === "in_certification" ? -1 : 1) || b.lot.id.localeCompare(a.lot.id));
  const focus = lots.filter((x) => x.inv.state === "in_certification" || x.lot.deliveredAt >= "2026-12-01");
  const name = (id: string) => s.get("participants", id)?.name ?? id;

  return (
    <Page title="Certification officer" subtitle={`${participant.name} (fictional) · products are certified before they can be listed`}>
      <ViewingNote isSelf={w.isSelf} viewingName={viewing.name} orgName={participant.name} roleLabel={w.roleLabel} />
      {focus.map(({ inv, lot }) => {
        const recs = s.list("certifications").filter((c) => c.lotId === lot.id);
        const openSchemeIds = new Set(recs.filter((r) => ["pending", "info_requested", "approved"].includes(r.status)).map((r) => r.schemeId));
        const available = schemes.filter((sc) => sc.appliesToCategoryIds.includes(lot.categoryId) && !openSchemeIds.has(sc.id));
        const map = lotContractMap(s, lot.id);
        return (
          <Card key={lot.id} title={<><LotLink id={lot.id} /> <span className="font-normal text-stone-600">· {name(lot.depositorId)} · {s.get("categories", lot.categoryId)!.name} {lot.grade} · {inv.bags} bags</span></>} actions={<Status s={inv.state} />}>
            <div className="space-y-4">
              <Table
                empty="No certification recorded yet."
                head={["Scheme", "Results", "Evidence", "Status", "Valid until", ""]}
                rows={recs.map((r) => {
                  const sc = s.get("schemes", r.schemeId)!;
                  return [
                    <b key="n">{sc.name}</b>,
                    <span key="r" className="text-xs">{sc.fields.map((f) => `${f.label}: ${r.results[f.key] ?? "—"}`).join(" · ")}</span>,
                    <span key="e" className="text-xs">{r.evidence.map((e) => <a key={e.ref} href={`/evidence?ref=${encodeURIComponent(e.ref)}&name=${encodeURIComponent(e.name)}`} className="block text-emerald-800 underline">{e.name}</a>)}</span>,
                    <span key="s" className="flex flex-col gap-0.5"><Status s={r.status} />{r.status !== "approved" && r.history.at(-1)?.note && <span className="text-xs text-stone-500">{r.history.at(-1)!.note}</span>}</span>,
                    r.expiresAt ? dateTime(r.expiresAt) : "—",
                    r.status === "pending" ? (
                      <div key="a" className="flex flex-wrap gap-2">
                        <ActionButton cmd="certification.approve" args={{ id: r.id }} label="Approve" kind="primary" success={`${sc.name} approved.`} testId={`certapprove-${lot.id}-${sc.id}`} />
                        <ActionButton cmd="certification.requestInfo" args={{ id: r.id }} askArg="note" ask="What is needed?" label="Request info" success="Information requested." />
                        <ActionButton cmd="certification.reject" args={{ id: r.id }} ask="Reason" label="Reject" kind="danger" success="Rejected." />
                      </div>
                    ) : r.status === "info_requested" ? (
                      <CertForm key="f" lotId={lot.id} schemes={[sc]} inspector={viewing.name} mode="resubmit" recordId={r.id} initial={r.results} />
                    ) : null,
                  ];
                })}
              />
              <div className="rounded-md bg-stone-50 p-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">Record results</div>
                <CertForm lotId={lot.id} schemes={available} inspector={viewing.name} />
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">Certification mapper: contracts this lot qualifies for</div>
                <Table
                  head={["Contract", "Qualifies", "Optional schemes carried", "Why not"]}
                  rows={map.map((m) => [
                    `${m.contract.contractId} v${m.contract.version}`,
                    <Status key="q" s={m.eligible ? "eligible" : "not eligible"} tone={m.eligible ? "green" : "grey"} />,
                    m.optionalCarried.map((id) => s.get("schemes", id)?.name).join(", ") || "—",
                    <span key="w" className="text-xs text-stone-600">{m.reasons.join(" ")}</span>,
                  ])}
                />
              </div>
            </div>
          </Card>
        );
      })}
      <Card title="Add a certification scheme">
        <p className="mb-3 text-sm text-stone-600">Products are certified differently. A new scheme is configuration: give it a name and its inspection fields, and it is ready for the next lot.</p>
        <SchemeBuilder categories={s.list("categories").map((c) => ({ id: c.id, name: c.name }))} params={s.list("qualityParameters").map((p) => ({ key: p.key, name: p.name }))} />
      </Card>
    </Page>
  );
}
