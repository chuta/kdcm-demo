import { ActionButton, CommandForm } from "@/ui/client";
import { dateTime, formatDate, label } from "@/ui/format";
import { Card, Grid, KV, LotLink, Note, Page, Sim, Status, Table, ViewingNote } from "@/ui/kit";
import { workspace } from "@/server/view";

export default async function WarehousePage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { ref } = await searchParams;
  const w = await workspace("warehouse");
  const { s, participant } = w;
  const mine = s.list("warehouses").filter((x) => x.operatorId === participant.id);
  const ids = new Set(mine.map((x) => x.id));
  const inv = s.list("inventory").filter((i) => ids.has(i.warehouseId) && i.bags > 0);
  const name = (id: string) => s.get("participants", id)?.name ?? id;
  const awaiting = s.list("lots").filter((l) => ids.has(l.warehouseId) && !inv.some((i) => i.lotId === l.id));
  const received = inv.filter((i) => i.state === "received");
  const needReceipt = inv.filter((i) => i.state === "available" && !i.parentId && !s.list("receipts").some((r) => r.inventoryId === i.id && r.status !== "cancelled"));
  const releases = s.list("settlements").filter((st) => {
    const t = s.get("trades", st.tradeId)!;
    const ti = s.get("inventory", t.inventoryId);
    return ti && ids.has(ti.warehouseId) && st.deliveryStatus === "pending" && ["pending", "processing"].includes(st.status);
  });
  const looked = ref ? s.list("receipts").find((r) => r.ref === ref.trim().toUpperCase()) : undefined;
  const categories = s.list("categories");

  return (
    <Page title="Warehouse operator" subtitle={participant.name}>
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={participant.name} roleLabel={w.roleLabel} />
      {mine.map((wh) => {
        const used = inv.filter((i) => i.warehouseId === wh.id && !["released"].includes(i.state)).reduce((a, i) => a + i.bags, 0);
        return (
          <Note key={wh.id} tone={wh.licenseStatus === "licensed" ? "green" : "red"}>
            <b>{wh.name}</b>, {wh.location} · licence <b>{wh.licenseStatus}</b> until {formatDate(wh.licenseExpiry)} · {used} of {wh.capacityBags} bags in store
          </Note>
        );
      })}

      <Card title="Deliveries awaiting intake">
        {awaiting.length === 0 ? <p className="text-sm text-stone-500">No deliveries waiting.</p> : awaiting.map((lot) => (
          <div key={lot.id} className="mb-4 rounded-md border border-stone-200 p-3 last:mb-0">
            <div className="mb-2 text-sm"><LotLink id={lot.id} /> from <b>{name(lot.depositorId)}</b> · delivery note: {lot.bags} bags, {lot.grade}, {lot.region}, {lot.factory} · delivered {dateTime(lot.deliveredAt)}</div>
            <CommandForm
              cmd="inventory.intake"
              inline
              testId={`intake-${lot.id}`}
              base={{ lotId: lot.id }}
              submit="Record intake"
              success={`${lot.id} received.`}
              fields={[
                { name: "bags", label: "Bags counted", type: "number", defaultValue: lot.bags, width: "110px" },
                { name: "netKg", label: "Net weight (kg)", type: "number", defaultValue: lot.bags * (s.get("commodities", categories.find((c) => c.id === lot.categoryId)?.commodityId ?? "")?.kgPerUnit ?? 50), width: "130px" },
                { name: "grade", label: "Grade", type: "select", defaultValue: lot.grade, options: categories.find((c) => c.id === lot.categoryId)!.grades.map((g) => ({ value: g.code, label: g.code })), width: "110px" },
                { name: "moisturePct", label: "Moisture %", type: "number", step: "0.1", defaultValue: "", width: "110px", required: true },
                { name: "location", label: "Storage location", defaultValue: "", placeholder: "e.g. Bay B-07", width: "150px", required: true },
              ]}
            />
          </div>
        ))}
      </Card>

      <Grid>
        <Card title="Received: send for certification">
          <Table empty="Nothing waiting." head={["Lot", "Depositor", "Bags", "Grade", ""]} rows={received.map((i) => [<LotLink key="l" id={i.lotId} />, name(i.ownerId), i.bags, i.grade, <ActionButton key="a" cmd="inventory.sendForCertification" args={{ lotId: i.lotId }} label="Send for certification" kind="primary" success={`${i.lotId} sent for certification.`} testId={`sendcert-${i.lotId}`} />])} />
        </Card>
        <Card title="Certified: issue the warehouse receipt" sim="Central warehouse receipt registry">
          <Table empty="No certified lots without a receipt." head={["Lot", "Depositor", "Bags", ""]} rows={needReceipt.map((i) => [<LotLink key="l" id={i.lotId} />, name(i.ownerId), i.bags, <ActionButton key="a" cmd="receipt.issue" args={{ lotId: i.lotId }} label="Issue electronic receipt" kind="primary" success={`Receipt issued for ${i.lotId} through the central registry (simulated).`} testId={`receipt-${i.lotId}`} />])} />
        </Card>
      </Grid>

      <Card title="Releases owed under settlement" sim="Warehouse management system">
        <Table
          empty="No releases owed."
          head={["Trade", "Lot", "Bags", "Buyer", "Payment", "Deadline", ""]}
          rows={releases.map((st) => {
            const t = s.get("trades", st.tradeId)!;
            return [t.ref, <LotLink key="l" id={t.lotId} />, t.bags, name(t.buyerId), <Status key="p" s={st.paymentStatus} />, dateTime(st.deadline), <ActionButton key="a" cmd="settlement.confirmRelease" args={{ tradeId: t.id }} label="Confirm release to buyer" kind="primary" success="Release confirmed." testId={`release-${t.lotId}`} />];
          })}
        />
      </Card>

      <Card title="Inventory">
        <Table
          head={["Lot", "Owner", "Grade", "Bags", "Net kg", "Moisture", "Location", "State", "Receipt", "Last movement"]}
          rows={inv.sort((a, b) => b.lotId.localeCompare(a.lotId)).map((i) => {
            const r = s.list("receipts").find((x) => x.inventoryId === i.id);
            const m = i.movements.at(-1);
            return [<LotLink key="l" id={i.lotId} />, name(i.ownerId), i.grade, i.bags, i.netKg.toLocaleString(), `${i.moisturePct}%`, i.location, <Status key="s" s={i.state} />, r ? <span key="r" className="text-xs">{r.ref} <Status s={r.status} /></span> : "—", <span key="m" className="text-xs text-stone-500">{label(m?.type)} · {dateTime(m?.at)}</span>];
          })}
        />
      </Card>

      <Card title="Receipt verification" sim="Central warehouse receipt registry">
        <form className="flex items-end gap-2" action="/warehouse">
          <div className="flex flex-col gap-1"><label htmlFor="ref">Receipt reference</label><input id="ref" name="ref" defaultValue={ref} placeholder="WR-KE-2026-000412" className="w-64" /></div>
          <button className="rounded-md border border-stone-300 px-3 py-1.5 text-sm">Look up</button>
        </form>
        {ref && !looked && <p className="mt-3 text-sm text-rose-800">No receipt with reference {ref}.</p>}
        {looked && (
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <KV items={[["Reference", looked.ref], ["Registry reference", <span key="r">{looked.registryRef} <Sim /></span>], ["Lot", <LotLink key="l" id={looked.lotId} />], ["Holder", name(looked.holderId)], ["Bags", looked.bags], ["Status", <Status key="s" s={looked.status} />], ["Encumbrance", looked.encumbrance ? `${looked.encumbrance.type} ${s.get("listings", looked.encumbrance.id)?.ref ?? looked.encumbrance.id}` : "None"]]} />
            <Table head={["When", "Status", "Note"]} rows={looked.history.map((h) => [dateTime(h.at), <Status key="s" s={h.status} />, h.note ?? ""])} />
          </div>
        )}
      </Card>
    </Page>
  );
}
