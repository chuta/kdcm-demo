import { dateTime, money } from "@/ui/format";
import { Card, LotLink, Page, Stat, Status, Table } from "@/ui/kit";
import { marketData, publicSaleResults } from "@/domain/queries";
import { marketBoard, marketStatus, TRADING_HOURS } from "@/domain/board";
import { Change, Sparkline, StatusPill } from "@/ui/board";
import { formatDate } from "@/domain/clock";
import { store } from "@/server/market";

// M10: public market data. Computed from trades, never hard-coded.
export default async function Market() {
  const s = store();
  const m = marketData(s);
  const results = publicSaleResults(s);
  const board = marketBoard(s);
  const status = marketStatus(s);
  const units = s.list("commodities").map((c) => `${c.name.toLowerCase()}: ${c.unit}`).join("; ");
  const max = Math.max(1, ...m.weekly.map((w) => w.bags));
  const W = 560, H = 180, pad = 28, bw = Math.min(64, (W - pad * 2) / Math.max(1, m.weekly.length) - 2);
  return (
    <Page title="Public market data" subtitle={`Prices in US$ per trading unit (${units}). Open to anyone. Test environment: illustrative data.`} actions={<StatusPill status={status} />}>
      <Card
        title="Market board"
        actions={<span className="text-xs text-stone-500">{status.detail} · {TRADING_HOURS}</span>}
      >
        <div data-testid="market-board">
          <Table
            head={["Symbol", "Commodity", "Grade", "Delivery centre", "Last (US$/unit)", "Change", "Trend", "Last trade", "Today's limits", "Open listings"]}
            rows={board.map((r) => [
              <b key="s" className="whitespace-nowrap font-mono text-[13px]" data-testid={`symbol-${r.symbol}`}>{r.symbol}</b>,
              `${r.commodity} · ${r.category}`,
              r.grade,
              `${r.centre} (${r.centreCode})`,
              r.last !== undefined ? <b key="l" className="num">{money(r.last)}</b> : "—",
              <Change key="c" row={r} />,
              <Sparkline key="t" values={r.recent} label={`${r.symbol}: last ${r.recent.length} prices ${r.recent.join(", ")}`} />,
              r.lastTradeAt ? formatDate(r.lastTradeAt) : "—",
              r.band ? `${money(r.band.lower)} – ${money(r.band.upper)}` : "No reference yet",
              r.openListings || "—",
            ])}
          />
        </div>
        <p className="mt-2 text-xs text-stone-500">
          Symbols read category, grade and delivery centre: ARA-AA-NBO is Arabica AA delivered at Nairobi. Change is against the symbol&apos;s previous trade.
          Today&apos;s limits come from the contract (±10% in v1) around the grade&apos;s last price before today, never from a seller&apos;s reserve; bids outside them are refused.
        </p>
      </Card>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Trades" value={m.recent.length ? m.grades.reduce((a, g) => a + g.trades, 0) : 0} />
        <Stat label="Volume" value={`${m.totalBags.toLocaleString()} bags`} hint={`${(m.totalBags * 50 / 1000).toLocaleString()} tonnes`} />
        <Stat label="Value traded" value={money(m.totalValue)} />
        <Stat label="Last AA price" value={money(m.grades.find((g) => g.grade === "AA")?.last)} />
      </div>
      <Card title="Prices by grade">
        <Table
          head={["Grade", "Trades", "Bags", "Low", "High", "Average (volume-weighted)", "Last"]}
          rows={m.grades.map((g) => [<b key="g">{g.grade}</b>, g.trades, g.bags, money(g.low), money(g.high), money(g.average), <b key="l">{money(g.last)}</b>])}
        />
      </Card>
      <Card title="Weekly volume, bags">
        <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full max-w-[640px]" role="img" aria-label="Weekly traded volume in bags">
          <line x1={pad} x2={W - pad} y1={H} y2={H} stroke="#d6d3d1" strokeWidth="1" />
          {m.weekly.map((w, i) => {
            const h = Math.max(2, (w.bags / max) * (H - 24));
            const x = pad + i * ((W - pad * 2) / m.weekly.length) + 2;
            const y = H - h;
            return (
              <g key={w.week}>
                <title>{`Week of ${w.week}: ${w.bags} bags, ${money(w.value)}`}</title>
                <rect x={x - 2} y={0} width={bw + 4} height={H} fill="transparent" />
                <path d={`M${x},${H} V${y + 4} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${H} Z`} fill="#047857" />
                <text x={x + bw / 2} y={y - 5} textAnchor="middle" fontSize="11" fill="#44403c">{w.bags}</text>
                <text x={x + bw / 2} y={H + 15} textAnchor="middle" fontSize="11" fill="#78716c">{w.week.slice(5)}</text>
              </g>
            );
          })}
        </svg>
        <p className="mt-1 text-xs text-stone-500">Weeks start on Monday. Hover a bar for bags and value.</p>
      </Card>
      <Card title="Sale results" actions={<span className="text-xs text-stone-500">Clearing prices only. Reserve prices are sealed and never published.</span>}>
        <div data-testid="public-sale-results">
          <Table
            empty="No sale has closed yet."
            head={["Sale", "Lot", "Grade", "Outcome", "Bags sold", "Price (US$/unit)"]}
            rows={results.map((r) => [r.sale, <LotLink key="l" id={r.lotId} />, r.grade, r.outcome === "Sold" ? <b key="o">Sold</b> : <span key="o" className="text-stone-500">{r.outcome}</span>, r.bags ?? "—", r.price !== undefined ? money(r.price) : "—"])}
          />
        </div>
      </Card>
      <Card title="Recent trades">
        <Table
          head={["Trade", "When", "Lot", "Grade", "Bags", "Price", "Settlement"]}
          rows={m.recent.map((t) => [t.ref, dateTime(t.at), <LotLink key="l" id={t.lotId} />, t.grade, t.bags, money(t.price), <Status key="s" s={t.status} />])}
        />
      </Card>
    </Page>
  );
}
