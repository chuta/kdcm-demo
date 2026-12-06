import { dateTime } from "@/ui/format";
import { Card, Page, Table } from "@/ui/kit";
import { store } from "@/server/market";

// Append-only audit log: who, what, when, before and after (M9).
export default async function Audit({ searchParams }: { searchParams: Promise<{ q?: string; all?: string }> }) {
  const { q, all } = await searchParams;
  const s = store();
  const users = new Map(s.list("users").map((u) => [u.id, u.name]));
  let events = s.listAudit().reverse();
  if (!all) events = events.filter((e) => !e.action.startsWith("account.") && !e.action.startsWith("hold."));
  if (q) events = events.filter((e) => `${e.action} ${e.entity} ${e.entityId} ${e.note ?? ""} ${users.get(e.actorId) ?? e.actorId}`.toLowerCase().includes(q.toLowerCase()));
  const shown = events.slice(0, 200);
  const brief = (v: unknown) => {
    if (!v || typeof v !== "object") return "";
    const o = v as Record<string, unknown>;
    return String(o.status ?? o.state ?? "");
  };
  return (
    <Page title="Audit log" subtitle={`${s.listAudit().length} events. Append-only: the database rejects any update or delete of an audit event.`}>
      <form className="flex items-end gap-3" action="/audit">
        <div className="flex flex-col gap-1"><label htmlFor="q">Search</label><input id="q" name="q" defaultValue={q} placeholder="e.g. KD-0412, refused, settlement" className="w-80" /></div>
        <label className="flex items-center gap-1 pb-2 font-normal text-stone-700"><input type="checkbox" name="all" value="1" defaultChecked={!!all} /> Include account and hold entries</label>
        <button className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm">Search</button>
      </form>
      <Card>
        <Table
          head={["#", "When", "Who", "Role", "Action", "Record", "Before → after", "Note"]}
          rows={shown.map((e) => [
            e.seq,
            dateTime(e.at),
            users.get(e.actorId) ?? e.actorId,
            e.role,
            <code key="a" className={`text-xs ${e.action === "refused" ? "text-rose-700" : ""}`}>{e.action}</code>,
            <span key="r" className="text-xs">{e.entity} {e.entityId}</span>,
            <span key="b" className="text-xs">{brief(e.before) || brief(e.after) ? `${brief(e.before) || "—"} → ${brief(e.after) || "—"}` : ""}</span>,
            <span key="n" className="text-xs text-stone-600">{e.note}</span>,
          ])}
        />
        {events.length > shown.length && <p className="mt-2 text-xs text-stone-500">Showing the latest 200 of {events.length}. Export the full log as CSV from Sandbox controls.</p>}
      </Card>
    </Page>
  );
}
