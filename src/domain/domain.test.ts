// Unit tests for the pure parts: clock, fees, matching, state machines.
import { describe, expect, it } from "vitest";
import { eatTime, formatDate, settlementDeadline } from "./clock";
import { computeFees } from "./fees";
import { clearCallAuction, isOnStep, matchContinuous } from "./matching";
import { assertTransition, canTransition, MACHINES } from "./stateMachines";
import type { FeeRule } from "./types";

const HOLIDAYS = ["2026-12-12", "2026-12-25", "2026-12-26", "2027-01-01"];
const FEES: FeeRule[] = [
  { code: "exchange", label: "Exchange fee", rate: 0.003, payer: "both" },
  { code: "icl", label: "Investor compensation levy", rate: 0.0001, payer: "both", toConfirm: true },
  { code: "settlement", label: "Settlement provider fee", rate: 0.003, payer: "buyer" },
  { code: "broker", label: "Broker fee", rate: 0.01, payer: "buyer", brokeredOnly: true },
];

describe("clock", () => {
  it("T+5 from Tue Dec 8 is Tue Dec 15", () => {
    expect(settlementDeadline(eatTime("2026-12-08", "11:00:00"), 5, HOLIDAYS)).toBe(eatTime("2026-12-15", "23:59:59"));
  });
  it("skips Christmas, Boxing Day and the weekend", () => {
    // Dec 23, 24, (25, 26 holidays, 27 Sunday), 28, 29, 30
    expect(settlementDeadline(eatTime("2026-12-22", "11:00:00"), 5, HOLIDAYS)).toBe(eatTime("2026-12-30", "23:59:59"));
  });
  it("formats dates in EAT", () => {
    expect(formatDate("2026-11-29T22:00:00.000Z")).toBe("Nov 30, 2026");
  });
});

describe("fees", () => {
  it("matches the hero trade", () => {
    const f = computeFees(335, 40, FEES, false);
    expect(f).toMatchObject({ value: 13400, buyerFees: 81.74, sellerFees: 41.54, buyerTotal: 13481.74, sellerNet: 13358.46 });
  });
  it("adds the broker fee only on brokered orders", () => {
    expect(computeFees(330, 40, FEES, true).buyerTotal).toBe(13412.52);
    expect(computeFees(330, 40, FEES, false).lines.some((l) => l.code === "broker")).toBe(false);
  });
});

describe("matching", () => {
  it("call auction: highest bid wins at a uniform price", () => {
    expect(clearCallAuction(40, 320, [{ id: "m", price: 330, bags: 40, seq: 1 }, { id: "e", price: 335, bags: 40, seq: 2 }]))
      .toEqual({ price: 335, fills: [{ orderId: "e", bags: 40, price: 335 }] });
  });
  it("call auction: partial fills; price is the lowest accepted bid", () => {
    expect(clearCallAuction(50, 300, [{ id: "a", price: 320, bags: 30, seq: 1 }, { id: "b", price: 310, bags: 40, seq: 2 }]))
      .toEqual({ price: 310, fills: [{ orderId: "a", bags: 30, price: 310 }, { orderId: "b", bags: 20, price: 310 }] });
  });
  it("call auction: time priority breaks price ties; bids under the reserve never fill", () => {
    const r = clearCallAuction(10, 300, [{ id: "late", price: 305, bags: 10, seq: 9 }, { id: "early", price: 305, bags: 10, seq: 1 }, { id: "low", price: 299, bags: 10, seq: 0 }]);
    expect(r.fills).toEqual([{ orderId: "early", bags: 10, price: 305 }]);
    expect(clearCallAuction(10, 300, [{ id: "low", price: 299, bags: 10, seq: 0 }])).toEqual({ price: null, fills: [] });
  });
  it("continuous: D50: fills at the bid price (never revealing the reserve), up to what remains", () => {
    expect(matchContinuous({ price: 140, bags: 25 }, { price: 145, bags: 30 })).toEqual({ price: 145, bags: 25 });
    expect(matchContinuous({ price: 140, bags: 25 }, { price: 139, bags: 5 })).toBeNull();
  });
  it("price step", () => {
    expect(isOnStep(335, 1)).toBe(true);
    expect(isOnStep(330.5, 1)).toBe(false);
    expect(isOnStep(0.3, 0.1)).toBe(true);
    expect(isOnStep(0, 1)).toBe(false);
  });
});

describe("state machines", () => {
  it("allows listed transitions and refuses everything else", () => {
    for (const [name, table] of Object.entries(MACHINES)) {
      const states = Object.keys(table);
      for (const from of states) {
        for (const to of states) {
          if (from === to) continue;
          const listed = to in (table as Record<string, Record<string, string>>)[from];
          expect(canTransition(name as keyof typeof MACHINES, from, to), `${name}: ${from} -> ${to}`).toBe(listed);
        }
      }
    }
  });
  it("gives a plain refusal", () => {
    expect(() => assertTransition("settlement", "settled", "pending", "Settlement")).toThrow('Settlement cannot move from "settled" to "pending".');
  });
  it("matches the PRD's key paths", () => {
    expect(canTransition("inventory", "reserved", "traded")).toBe(true);
    expect(canTransition("inventory", "received", "available")).toBe(false);
    expect(canTransition("receipt", "transferred", "encumbered")).toBe(false);
    expect(canTransition("contract", "approved", "draft")).toBe(false);
  });
});
