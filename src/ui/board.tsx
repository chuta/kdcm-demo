// Market board pieces (D42): status pill, ticker strip, sparkline. Server components.
import type { BoardRow, MarketStatus } from "@/domain/board";
import { formatDate } from "@/domain/clock";
import { money } from "./format";

const PILL: Record<MarketStatus["state"], string> = {
  open: "bg-emerald-500/15 text-emerald-700 ring-emerald-600/30",
  halted: "bg-amber-400/20 text-amber-800 ring-amber-600/40",
  closed: "bg-stone-400/15 text-stone-700 ring-stone-500/30",
};
const PILL_DARK: Record<MarketStatus["state"], string> = {
  open: "bg-emerald-400/15 text-emerald-200 ring-emerald-300/40",
  halted: "bg-amber-300/20 text-amber-100 ring-amber-300/50",
  closed: "bg-white/10 text-stone-200 ring-white/25",
};

export function StatusPill({ status, dark, showDetail }: { status: MarketStatus; dark?: boolean; showDetail?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" data-testid="market-status" data-state={status.state}>
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold tracking-wide ring-1 ring-inset ${(dark ? PILL_DARK : PILL)[status.state]}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${status.state === "open" ? "bg-emerald-500 motion-safe:animate-pulse" : status.state === "halted" ? "bg-amber-500" : "bg-stone-400"}`} />
        Market {status.label}
      </span>
      {showDetail && <span className={`text-xs ${dark ? "text-stone-300" : "text-stone-600"}`}>{status.detail}</span>}
    </span>
  );
}

/** Change with a glyph and a sign, so direction never relies on color alone. */
export function Change({ row, dark }: { row: Pick<BoardRow, "change" | "changePct">; dark?: boolean }) {
  if (row.change === undefined || row.changePct === undefined) return <span className="text-stone-400">—</span>;
  const up = row.change > 0, down = row.change < 0;
  const tone = up ? (dark ? "text-emerald-300" : "text-emerald-700") : down ? (dark ? "text-rose-300" : "text-rose-700") : dark ? "text-stone-300" : "text-stone-500";
  const pct = `${row.changePct > 0 ? "+" : ""}${(row.changePct * 100).toFixed(1)}%`;
  return (
    <span className={`num whitespace-nowrap ${tone}`}>
      <span aria-hidden>{up ? "▲" : down ? "▼" : "■"}</span> {row.change > 0 ? "+" : ""}{row.change} ({pct})
    </span>
  );
}

export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const W = 72, H = 22, p = 3;
  if (values.length < 2) return <span className="text-xs text-stone-400">{values.length ? "1 trade" : "No trades"}</span>;
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => [p + (i * (W - 2 * p)) / (values.length - 1), H - p - ((v - lo) / span) * (H - 2 * p)]);
  const [lx, ly] = pts.at(-1)!;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <title>{label}</title>
      <polyline points={pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke="#047857" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="2.5" fill="#047857" stroke="white" strokeWidth="1.5" />
    </svg>
  );
}

/** A scrolling strip of last prices. */
export function Ticker({ rows, dark }: { rows: BoardRow[]; dark?: boolean }) {
  const items = rows.filter((r) => r.last !== undefined);
  if (!items.length) return null;
  const Item = ({ r }: { r: BoardRow }) => (
    <span className="inline-flex items-center gap-2 px-5">
      <span className={`font-semibold ${dark ? "text-white" : "text-stone-900"}`}>{r.symbol}</span>
      <span className={`num ${dark ? "text-stone-100" : "text-stone-800"}`}>{money(r.last)}</span>
      <Change row={r} dark={dark} />
      <span className="text-stone-400">as at {r.lastTradeAt ? formatDate(r.lastTradeAt) : "—"}</span>
    </span>
  );
  return (
    <div className="ticker relative overflow-hidden whitespace-nowrap text-xs" data-testid="ticker" aria-label="Last prices, US$ per 50 kg bag" role="region" tabIndex={0}>
      <div className="ticker-track inline-flex w-max py-1.5">
        <span className="inline-flex">{items.map((r) => <Item key={r.symbol} r={r} />)}</span>
        <span className="inline-flex" aria-hidden>{items.map((r) => <Item key={r.symbol} r={r} />)}</span>
      </div>
    </div>
  );
}
