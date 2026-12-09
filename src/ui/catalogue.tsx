import Link from "next/link";
import { money } from "@/ui/format";
import { Card, LotLink, Status, Table } from "@/ui/kit";
import type { Store } from "@/domain/store";
import { Ctx } from "@/domain/context";
import { priceBand } from "@/domain/commands/trading";

export type Filters = { category?: string; grade?: string; cert?: string; region?: string; warehouse?: string; minBags?: string };

/**
 * The sale catalogue: published listings with filters (M6). Shared with the broker screen.
 * D50: reserves are sealed, so the catalogue shows no reserve and cannot filter by it; it shows
 * today's price limits, derived from the grade's reference price.
 */
export function catalogue(s: Store, f: Filters) {
  return s
    .list("listings")
    .filter((l) => l.status === "published")
    .map((l) => {
      const lot = s.get("lots", l.lotId)!;
      const certs = s.list("certifications").filter((c) => c.lotId === l.lotId && c.status === "approved");
      const session = s.list("sessions").find((x) => x.contractId === l.contractId && x.status !== "closed");
      const bids = s.list("orders").filter((o) => o.listingId === l.id && o.side === "buy" && ["open", "partially_filled"].includes(o.status));
      const contract = s.get("contracts", l.contractSpecId)!;
      const { reservePrice: _sealed, ...sealed } = l;
      return { l: sealed, lot, certs, session, bids, contract, band: priceBand(Ctx.system(s), contract, lot.grade) };
    })
    .filter(({ l, lot, certs }) =>
      (!f.category || lot.categoryId === f.category) &&
      (!f.grade || lot.grade === f.grade) &&
      (!f.cert || certs.some((c) => c.schemeId === f.cert)) &&
      (!f.region || lot.region === f.region) &&
      (!f.warehouse || lot.warehouseId === f.warehouse) &&
      (!f.minBags || l.remainingBags >= Number(f.minBags)),
    )
    .sort((a, b) => a.lot.id.localeCompare(b.lot.id));
}

export function CatalogueCard({ s, f, action }: { s: Store; f: Filters; action: string }) {
  const rows = catalogue(s, f);
  const lots = s.list("lots");
  const regions = [...new Set(lots.map((l) => l.region))].sort();
  const grades = [...new Set(s.list("categories").flatMap((c) => c.grades.map((g) => g.code)))];
  return (
    <Card title="Sale catalogue">
      <form action={action} className="mb-3 flex flex-wrap items-end gap-3">
        <Sel name="category" label="Category" value={f.category} options={s.list("categories").map((c) => [c.id, c.name])} />
        <Sel name="grade" label="Grade" value={f.grade} options={grades.map((g) => [g, g])} />
        <Sel name="cert" label="Certification" value={f.cert} options={s.list("schemes").filter((x) => x.id !== "sch-kdcm-quality").map((x) => [x.id, x.name])} />
        <Sel name="region" label="Region" value={f.region} options={regions.map((r) => [r, r])} />
        <Sel name="warehouse" label="Warehouse" value={f.warehouse} options={s.list("warehouses").map((w) => [w.id, w.name])} />
        <div className="flex flex-col gap-1"><label htmlFor="minBags">Min bags</label><input id="minBags" name="minBags" defaultValue={f.minBags} className="w-20" /></div>
        <button className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm">Filter</button>
        <Link href={action} className="text-sm text-stone-500 underline">Clear</Link>
      </form>
      <Table
        empty="No listings match."
        head={["Lot", "Grade", "Cup", "Region", "Certifications", "Warehouse", "Bags", "Today's limits (US$/bag)", "Contract", "Session", "Bids"]}
        rows={rows.map(({ l, lot, certs, session, bids, contract, band }) => [
          <LotLink key="l" id={lot.id} />,
          <b key="g">{lot.grade}</b>,
          lot.cupScore ?? "—",
          lot.region,
          <span key="c" className="text-xs">{certs.map((c) => s.get("schemes", c.schemeId)!.name).join(", ")}</span>,
          <span key="w" className="text-xs">{s.get("warehouses", lot.warehouseId)!.name}</span>,
          l.remainingBags,
          band ? <span key="b"><span className="num">{money(band.lower)}–{money(band.upper)}</span><span className="block text-[11px] text-stone-500">±{Math.round(contract.priceLimitPct * 100)}% of {money(band.reference)}, {band.tradeRef ? `last ${band.grade} sale` : "contract reference price"}</span></span> : <span key="b" className="text-xs text-stone-500">No limit yet</span>,
          <span key="k" className="text-xs">{contract.contractId} v{contract.version}</span>,
          session ? <Status key="s" s={session.status} /> : <span key="s" className="text-xs text-stone-500">closed</span>,
          bids.length,
        ])}
      />
      <p className="mt-2 text-xs text-stone-500">Today&apos;s limits: a bid must be within a set percentage of the grade&apos;s reference price, which is its last sale price before today, or the contract&apos;s reference price if the grade has not traded yet. The limits are set by the contract, not by the seller; reserves are sealed and play no part.</p>
    </Card>
  );
}

function Sel({ name, label, value, options }: { name: string; label: string; value?: string; options: [string, string][] }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name}>{label}</label>
      <select id={name} name={name} defaultValue={value ?? ""}>
        <option value="">Any</option>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </div>
  );
}

