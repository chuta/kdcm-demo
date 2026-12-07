// Market board (D42): one contract symbol per category × grade × delivery centre, with the last
// price, change, recent prices and today's limits. Also the market status. Read-only queries.
import { Ctx } from "./context";
import { priceBand } from "./commands/trading";
import type { Store } from "./store";
import type { ISODate, Trade } from "./types";

export interface BoardRow {
  symbol: string;
  contractId: string;
  commodity: string;
  category: string;
  grade: string;
  centre: string;
  centreCode: string;
  last?: number;
  previous?: number;
  change?: number; // last − previous
  changePct?: number;
  recent: number[]; // up to 8 prices, oldest first
  lastTradeAt?: ISODate;
  trades: number;
  openListings: number;
  band?: { lower: number; upper: number; reference: number };
}

/** "Screen 15" → "S15"; "Grade 1" → "G1"; "AA" → "AA". */
function gradeCode(grade: string): string {
  return grade.replace(/^Screen\s*/i, "S").replace(/^Grade\s*/i, "G").replace(/\s+/g, "").toUpperCase();
}

export function symbolFor(categoryCode: string, grade: string, centreCode: string): string {
  return `${categoryCode}-${gradeCode(grade)}-${centreCode}`;
}

export function marketBoard(store: Store): BoardRow[] {
  const ctx = Ctx.system(store);
  const failed = new Set(store.list("settlements").filter((s) => s.status === "failed").map((s) => s.tradeId));
  const trades = store.list("trades").filter((t) => !failed.has(t.id));
  const lot = (id: string) => store.get("lots", id)!;
  const rows: BoardRow[] = [];
  const contracts = store.list("contracts").filter((c) => c.status === "approved").sort((a, b) => a.contractId.localeCompare(b.contractId));
  const centres = store.list("warehouses").filter((w) => w.licenseStatus === "licensed");
  for (const c of contracts) {
    const cat = store.get("categories", c.categoryId)!;
    const commodity = store.get("commodities", cat.commodityId)?.name ?? "";
    const catCode = cat.code ?? cat.name.slice(0, 3).toUpperCase();
    for (const grade of c.permittedGrades) {
      for (const wh of centres) {
        const mine = trades
          .filter((t: Trade) => { const l = lot(t.lotId); return l.categoryId === c.categoryId && l.grade === grade && l.warehouseId === wh.id; })
          .sort((a, b) => a.executedAt.localeCompare(b.executedAt) || a.ref.localeCompare(b.ref));
        const last = mine.at(-1)?.price;
        const previous = mine.at(-2)?.price;
        const band = priceBand(ctx, c, grade);
        rows.push({
          symbol: symbolFor(catCode, grade, wh.centreCode),
          contractId: c.contractId,
          commodity,
          category: cat.name,
          grade,
          centre: wh.location,
          centreCode: wh.centreCode,
          last,
          previous,
          change: last !== undefined && previous !== undefined ? Math.round((last - previous) * 100) / 100 : undefined,
          changePct: last !== undefined && previous ? (last - previous) / previous : undefined,
          recent: mine.slice(-8).map((t) => t.price),
          lastTradeAt: mine.at(-1)?.executedAt,
          trades: mine.length,
          openListings: store.list("listings").filter((l) => l.status === "published" && l.contractId === c.contractId && lot(l.lotId).grade === grade && lot(l.lotId).warehouseId === wh.id).length,
          band: band && { lower: band.lower, upper: band.upper, reference: band.reference },
        });
      }
    }
  }
  return rows;
}

export type MarketState = "open" | "halted" | "closed";

export interface MarketStatus {
  state: MarketState;
  label: string; // OPEN, HALTED, CLOSED
  detail: string;
  killSwitch: boolean;
}

export const TRADING_HOURS = "Working days, 09:00–15:00 EAT. Arabica: weekly call auction; Robusta: continuous.";

export function marketStatus(store: Store): MarketStatus {
  const cfg = store.getConfig();
  const sessions = store.list("sessions").filter((s) => s.status !== "closed");
  const name = (cid: string) => store.list("contracts").find((c) => c.contractId === cid)?.name.replace(/^Kenyan\s+/, "") ?? cid;
  if (cfg.sandbox.killSwitch) return { state: "halted", label: "HALTED", detail: "Kill switch on: all trading stopped", killSwitch: true };
  const open = sessions.filter((s) => s.status === "open");
  const halted = sessions.filter((s) => s.status === "halted");
  if (open.length) return { state: "open", label: "OPEN", detail: open.map((s) => `${s.name}: ${name(s.contractId)}`).join(" · "), killSwitch: false };
  if (halted.length) return { state: "halted", label: "HALTED", detail: halted.map((s) => `${s.name} halted`).join(" · "), killSwitch: false };
  return { state: "closed", label: "CLOSED", detail: "No session open", killSwitch: false };
}
