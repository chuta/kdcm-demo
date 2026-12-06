import { dateTime, money } from "@/ui/format";
import { Card, LotLink, Page, Stat, Status, Table } from "@/ui/kit";
import { marketData } from "@/domain/queries";
import { store } from "@/server/market";

// M10: public market data. Computed from trades, never hard-coded.
export default async function Market() {
  const s = store();
  const m = marketData(s);
  const max = Math.max(1, ...m.weekly.map((w) => w.bags));
  const W = 560, H = 180, pad = 28, bw = Math.min(64, (W - pad * 2) / Math.max(1, m.weekly.length) - 2);
  return (
    <Page title="Public market data" subtitle="Prices in US$ per 50 kg bag. Open to anyone. Test environment: illustrative data.">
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
      <Card title="Recent trades">
        <Table
          head={["Trade", "When", "Lot", "Grade", "Bags", "Price", "Settlement"]}
          rows={m.recent.map((t) => [t.ref, dateTime(t.at), <LotLink key="l" id={t.lotId} />, t.grade, t.bags, money(t.price), <Status key="s" s={t.status} />])}
        />
      </Card>
    </Page>
  );
}
