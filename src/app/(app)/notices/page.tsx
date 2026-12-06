import Link from "next/link";
import { dateTime } from "@/ui/format";
import { Card, Note, Page } from "@/ui/kit";
import { noticeLabel, publicNotices, type NoticeKind } from "@/domain/register";
import { store } from "@/server/market";

// D43: public market notices, derived from the audit log. Open to anyone.
const TONE: Record<NoticeKind, string> = {
  default: "bg-rose-50 text-rose-800 ring-rose-600/20",
  suspension: "bg-rose-50 text-rose-800 ring-rose-600/20",
  kill_switch: "bg-rose-50 text-rose-800 ring-rose-600/20",
  halt: "bg-amber-50 text-amber-800 ring-amber-600/20",
  admission: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  reinstatement: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  resumption: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  contract: "bg-sky-50 text-sky-800 ring-sky-600/20",
};

export default async function Notices() {
  const notices = publicNotices(store());
  return (
    <Page title="Market notices" subtitle="Admissions, defaults, suspensions, halts and contract approvals, published as they happen. Open to anyone.">
      <Note>Every notice is generated from the exchange&apos;s append-only audit log, so it cannot differ from what happened. See also the <Link href="/members" className="underline">members register</Link>.</Note>
      <Card>
        <ol className="divide-y divide-stone-100" data-testid="notices">
          {notices.map((n) => (
            <li key={n.no} className="grid gap-1 py-3 sm:grid-cols-[150px_1fr]" data-testid={`notice-${n.kind}`}>
              <div className="text-xs text-stone-500">
                <div className="font-mono text-stone-700">{n.no}</div>
                <div className="num">{dateTime(n.at)}</div>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONE[n.kind]}`}>{noticeLabel(n.kind)}</span>
                  <span className="font-semibold">{n.title}</span>
                </div>
                <p className="mt-1 text-sm text-stone-700">{n.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </Page>
  );
}
