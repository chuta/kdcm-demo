// Presentational building blocks (server-safe).
import Link from "next/link";
import type { ReactNode } from "react";
import { label } from "./format";

export function Page({ title, subtitle, children, actions }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mx-auto max-w-[1240px] px-5 py-5">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-stone-600">{subtitle}</p>}
        </div>
        {actions && <div className="flex gap-2">{actions}</div>}
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

export function Card({ title, children, actions, sim, className = "" }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; sim?: string; className?: string }) {
  return (
    <section className={`rounded-lg border border-stone-200 bg-white ${className}`}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-stone-100 px-4 py-2.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            {title}
            {sim && <Sim what={sim} />}
          </h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Grid({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  const c = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" }[cols];
  return <div className={`grid grid-cols-1 gap-4 ${c}`}>{children}</div>;
}

/** The "Simulated" badge for adapter-driven elements (PRD: Labels). */
export function Sim({ what }: { what?: string }) {
  return (
    <span title={what ? `Simulated: ${what}` : "Simulated"} className="inline-flex items-center rounded border border-dashed border-violet-400 bg-violet-50 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-violet-700">
      Simulated
    </span>
  );
}

const TONES: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/25",
  red: "bg-rose-50 text-rose-800 ring-rose-600/20",
  blue: "bg-sky-50 text-sky-800 ring-sky-600/20",
  grey: "bg-stone-100 text-stone-700 ring-stone-500/20",
  violet: "bg-violet-50 text-violet-800 ring-violet-600/20",
};

const STATUS_TONE: Record<string, keyof typeof TONES> = {
  sold: "green", not_sold: "grey", awaiting_seller: "amber",
  pledged: "violet", requested: "amber", active: "green", alert: "red", declined: "grey",
  approved: "green", available: "green", issued: "green", published: "green", open: "green", settled: "green", filled: "blue", transferred: "blue", released: "blue", traded: "blue", confirmed: "green", pass: "green", closed: "grey",
  pending: "amber", pending_approval: "amber", in_certification: "amber", info_requested: "amber", submitted: "amber", processing: "amber", reserved: "violet", encumbered: "violet", received: "amber", partially_filled: "amber", refer: "amber", draft: "grey",
  rejected: "red", suspended: "red", expired: "red", failed: "red", disputed: "red", halted: "red", cancelled: "grey", withdrawn: "grey", superseded: "grey", fail: "red", high: "red", medium: "amber", low: "grey",
};

export function Status({ s, tone }: { s: string | undefined; tone?: keyof typeof TONES }) {
  const t = TONES[tone ?? STATUS_TONE[s ?? ""] ?? "grey"];
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${t}`}>{label(s)}</span>;
}

export function Stat({ label: l, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
      <div className="text-xs font-medium text-stone-500">{l}</div>
      <div className="num mt-1 text-xl font-semibold">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-stone-500">{hint}</div>}
    </div>
  );
}

export function Table({ head, rows, empty = "Nothing here yet.", keys }: { head: ReactNode[]; rows: ReactNode[][]; empty?: string; keys?: string[] }) {
  if (rows.length === 0) return <p className="text-sm text-stone-500">{empty}</p>;
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-stone-200 text-left text-xs text-stone-500">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-4 py-1.5 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="num">
          {rows.map((r, i) => (
            <tr key={keys?.[i] ?? i} className="border-b border-stone-100 last:border-0 align-top">
              {r.map((c, j) => (
                <td key={j} className={`px-4 py-2 ${(typeof c === "string" && c.length <= 24) || typeof c === "number" ? "whitespace-nowrap" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function KV({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-stone-500">{k}</dt>
          <dd className="num">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LotLink({ id }: { id: string }) {
  return (
    <Link href={`/lots/${id}`} className="whitespace-nowrap font-medium text-emerald-800 underline decoration-emerald-800/30 underline-offset-2 hover:decoration-emerald-800">
      {id}
    </Link>
  );
}

export function Note({ children, tone = "grey" }: { children: ReactNode; tone?: "grey" | "amber" | "red" | "green" }) {
  const t = { grey: "bg-stone-50 border-stone-200 text-stone-700", amber: "bg-amber-50 border-amber-200 text-amber-900", red: "bg-rose-50 border-rose-200 text-rose-900", green: "bg-emerald-50 border-emerald-200 text-emerald-900" }[tone];
  return <div className={`rounded-md border px-3 py-2 text-sm ${t}`}>{children}</div>;
}

export function ViewingNote({ isSelf, viewingName, orgName, roleLabel }: { isSelf: boolean; viewingName: string; orgName: string; roleLabel: string }) {
  if (isSelf) return null;
  return (
    <Note tone="amber">
      You are looking at the {roleLabel.toLowerCase()} workspace of <b>{orgName}</b> ({viewingName}), read-only. You have not chosen a demo user with this role, so the
      server will refuse any action here. Pick a {roleLabel.toLowerCase()} user in the top bar to act.
    </Note>
  );
}

export function Tabs({ items, active }: { items: [string, string][]; active: string }) {
  return (
    <div className="flex gap-1 border-b border-stone-200">
      {items.map(([href, text]) => (
        <Link key={href} href={href} className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${href === active ? "border-emerald-800 font-semibold text-emerald-900" : "border-transparent text-stone-600 hover:text-stone-900"}`}>
          {text}
        </Link>
      ))}
    </div>
  );
}
