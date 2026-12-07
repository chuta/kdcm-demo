import { SchemeBuilder } from "@/ui/builders";
import { CommodityWizard } from "@/ui/commodityWizard";
import { Card, Grid, Page, Status, Table, Tabs, ViewingNote } from "@/ui/kit";
import { ADMIN_TABS } from "@/ui/tabs";
import { workspace } from "@/server/view";

export default async function Config() {
  const w = await workspace("admin");
  const { s } = w;
  const categories = s.list("categories");
  const params = s.list("qualityParameters");
  const schemes = s.list("schemes");
  return (
    <Page title="Commodities and certification" subtitle="Everything on this page is configuration, stored as data. Adding a commodity, grade or scheme needs no code change.">
      <Tabs items={ADMIN_TABS} active="/admin/config" />
      <ViewingNote isSelf={w.isSelf} viewingName={w.viewing.name} orgName={w.participant.name} roleLabel={w.roleLabel} />
      <Card title="Add a commodity">
        <p className="mb-3 text-sm text-stone-600">Bring a new product to market as configuration: the commodity and its unit, a category with grades, the quality ranges warehouses and graders check, the certification lots need, and a draft contract. The contract then goes to the CMA; once approved it opens for trading and appears on the market board.</p>
        <CommodityWizard schemes={schemes.filter((x) => x.active).map((x) => ({ id: x.id, name: x.name }))} centres={s.list("warehouses").filter((x) => x.licenseStatus === "licensed").map((x) => x.name)} />
      </Card>
      <Grid>
        <Card title="Commodities and product categories">
          {s.list("commodities").map((c) => (
            <div key={c.id} className="space-y-3">
              <div className="text-sm"><b>{c.name}</b>{c.code && <span className="font-mono text-xs text-stone-500"> {c.code}</span>} · unit: {c.unit}{c.kgPerUnit && !c.unit.includes(`${c.kgPerUnit} kg`) ? ` (${c.kgPerUnit} kg)` : ""}</div>
              {categories.filter((k) => k.commodityId === c.id).map((k) => (
                <div key={k.id}>
                  <div className="text-sm font-semibold">{k.name}{k.code && <span className="font-mono text-xs font-normal text-stone-500"> {k.code}</span>} <span className="text-xs font-normal text-stone-500">product definition v{k.version}</span></div>
                  <Table head={["Grade", "Description"]} rows={k.grades.map((g) => [<b key="g">{g.code}</b>, g.description])} />
                </div>
              ))}
            </div>
          ))}
        </Card>
        <Card title="Quality parameters">
          <p className="mb-2 text-xs text-stone-500">Configured separately from certification schemes. A scheme field can point to a parameter to validate its range.</p>
          <Table
            head={["Parameter", "Unit", "Allowed range", "Categories"]}
            rows={params.map((p) => [p.name, p.unit ?? "—", `${p.min ?? "—"} to ${p.max ?? "—"}`, p.categoryIds.map((id) => categories.find((c) => c.id === id)?.name).join(", ")])}
          />
        </Card>
      </Grid>
      <Card title="Certification schemes">
        <Table
          head={["Scheme", "Body", "Mandatory fields", "Optional fields", "Validity", "Applies to", ""]}
          rows={schemes.map((sc) => [
            <b key="n">{sc.name}</b>,
            sc.body,
            sc.fields.filter((f) => f.required).map((f) => f.label).join(", "),
            sc.fields.filter((f) => !f.required).map((f) => f.label).join(", ") || "—",
            sc.validityDays ? `${sc.validityDays} days` : "From certificate",
            sc.appliesToCategoryIds.map((id) => categories.find((c) => c.id === id)?.name).join(", "),
            <Status key="s" s={sc.active ? "approved" : "withdrawn"} tone={sc.active ? "green" : "grey"} />,
          ])}
        />
      </Card>
      <Card title="Add a certification scheme">
        <SchemeBuilder categories={categories.map((c) => ({ id: c.id, name: c.name }))} params={params.map((p) => ({ key: p.key, name: p.name }))} />
      </Card>
    </Page>
  );
}
