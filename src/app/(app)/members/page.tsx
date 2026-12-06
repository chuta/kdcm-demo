import { Card, Page, Status, Table } from "@/ui/kit";
import { MEMBER_CODES, memberRegister } from "@/domain/register";
import { store } from "@/server/market";

// D43: the public register of members, searchable. Open to anyone.
export default async function Members({ searchParams }: { searchParams: Promise<{ q?: string; type?: string }> }) {
  const { q = "", type = "" } = await searchParams;
  const all = memberRegister(store());
  const rows = all.filter((m) => (!type || m.code === type) && (!q || `${m.name} ${m.memberId} ${m.region}`.toLowerCase().includes(q.toLowerCase())));
  const tone = { active: "green", suspended: "red", under_review: "amber" } as const;
  const text = { active: "Active", suspended: "Suspended", under_review: "Application under review" };
  return (
    <Page title="Members register" subtitle="Every admitted member and applicant under review, with its member ID and status. Open to anyone.">
      <form className="flex flex-wrap items-end gap-3" data-testid="members-search">
        <div className="flex flex-col gap-1"><label htmlFor="q">Search</label><input id="q" name="q" defaultValue={q} placeholder="Name, member ID or region" className="w-72" /></div>
        <div className="flex flex-col gap-1">
          <label htmlFor="type">Type</label>
          <select id="type" name="type" defaultValue={type}>
            <option value="">All types</option>
            {Object.values(MEMBER_CODES).map((t) => <option key={t!.code} value={t!.code}>{t!.type}</option>)}
          </select>
        </div>
        <button className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white">Search</button>
      </form>
      <Card title={`${rows.length} of ${all.length} members`}>
        <div data-testid="members">
          <Table
            empty="No member matches."
            head={["Member ID", "Name", "Type", "Region", "Status", "Note"]}
            rows={rows.map((m) => [
              <span key="id" className="whitespace-nowrap font-mono text-[13px]">{m.memberId}</span>,
              <b key="n">{m.name}</b>,
              m.type,
              m.region,
              <Status key="s" s={text[m.status]} tone={tone[m.status]} />,
              m.statusReason ?? (m.clients !== undefined ? `${m.clients} authorized client${m.clients === 1 ? "" : "s"}` : ""),
            ])}
          />
        </div>
      </Card>
    </Page>
  );
}
