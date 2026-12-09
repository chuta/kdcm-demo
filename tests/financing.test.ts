// D53: warehouse receipt financing, March phase (PRD v2, change 4).
import { describe, expect, it } from "vitest";
import { addDays } from "../src/domain/clock";
import * as fin from "../src/domain/commands/financing";
import * as listings from "../src/domain/commands/listings";
import * as st from "../src/domain/commands/settlement";
import * as trading from "../src/domain/commands/trading";
import * as wh from "../src/domain/commands/warehouse";
import { fresh, IDS, USERS } from "./helpers";

type F = ReturnType<typeof fresh>;
const receipt = (f: F, lotId: string) => f.store.list("receipts").find((r) => r.lotId === lotId && r.status !== "transferred")!;
const seeded = (f: F) => f.store.list("pledges").find((p) => p.lotId === "KD-0431")!;
const acct = (f: F, pid: string) => f.store.list("accounts").find((a) => a.participantId === pid)!;
const sale49 = (f: F) => f.store.list("sessions").find((s) => s.name === "Sale 49")!;
const request = (f: F, principal = 7000) =>
  fin.requestPledge(f.as(USERS.david), { receiptId: receipt(f, "KD-0432").id, lenderId: IDS.kilele, principal, maturity: "2027-03-31", consent: true });
const validUntil = (f: F) => addDays(f.store.getConfig().clock, 14);

describe("D53: pledge request and approval", () => {
  it("records the lien on approval: receipt and stock become pledged", () => {
    const f = fresh();
    const p = request(f);
    expect(p).toMatchObject({ status: "requested", consentRef: expect.stringMatching(/^CN-/) });
    const out = fin.approvePledge(f.as(USERS.wanjiru), p.id, { termsRef: "KAF/WRF/2026/0200" });
    expect(out).toMatchObject({ status: "active", principal: 7000, amountDue: 7000, termsRef: "KAF/WRF/2026/0200" });
    expect(receipt(f, "KD-0432")).toMatchObject({ status: "pledged", pledgeId: p.id, encumbrance: { type: "pledge", id: p.id } });
    expect(f.store.list("inventory").find((i) => i.lotId === "KD-0432")!.state).toBe("pledged");
    expect(f.store.list("pledgeValuations").some((v) => v.pledgeId === p.id)).toBe(true);
  });

  it("needs consent, an eligible receipt, and a loan within the loan-to-value limit", () => {
    const f = fresh();
    const r = receipt(f, "KD-0432");
    expect(() => fin.requestPledge(f.as(USERS.david), { receiptId: r.id, lenderId: IDS.kilele, principal: 5000, maturity: "2027-03-31", consent: false })).toThrow(/consent/);
    // 40 AA bags at US$338 less a 10% haircut = US$12,168; 60% is US$7,300.80.
    expect(() => request(f, 7400)).toThrow(/At most US\$7,300.8/);
    // Ziwa lends at most 50%.
    expect(() => fin.requestPledge(f.as(USERS.david), { receiptId: r.id, lenderId: IDS.ziwa, principal: 7000, maturity: "2027-03-31", consent: true })).toThrow(/50%/);
    // KD-0427's inspection expired on Nov 30.
    expect(() => fin.requestPledge(f.as(USERS.david), { receiptId: receipt(f, "KD-0427").id, lenderId: IDS.kilele, principal: 1000, maturity: "2027-03-31", consent: true })).toThrow(/not current/);
    // Only the holder can pledge.
    expect(() => fin.requestPledge(f.as(USERS.faith), { receiptId: r.id, lenderId: IDS.kilele, principal: 1000, maturity: "2027-03-31", consent: true })).toThrow(/held by another/);
  });

  it("acceptance: a pledged receipt cannot be listed, cancelled or pledged again", () => {
    const f = fresh();
    const r = receipt(f, "KD-0431");
    expect(() => listings.createListing(f.as(USERS.faith), { lotId: "KD-0431", contractId: "KDCM-COF-ARA-SPOT", bags: 60, reservePrice: 300, validUntil: validUntil(f) })).toThrow(/pledged to Kilele Agri Finance Ltd/);
    expect(() => wh.cancelReceipt(f.as(USERS.ops), r.id, "test")).toThrow(/pledge/);
    expect(() => fin.requestPledge(f.as(USERS.faith), { receiptId: r.id, lenderId: IDS.ziwa, principal: 1000, maturity: "2027-03-31", consent: true })).toThrow(/already pledged/);
    // Offered for pledge also blocks a listing.
    request(f);
    expect(() => listings.createListing(f.as(USERS.david), { lotId: "KD-0432", contractId: "KDCM-COF-ARA-SPOT", bags: 40, reservePrice: 330, validUntil: validUntil(f) })).toThrow(/offered for pledge/);
  });

  it("acceptance: the sandbox cap on total pledged value blocks a pledge that would exceed it", () => {
    const f = fresh();
    const p = request(f, 7000);
    fin.configureFinancing(f.as(USERS.ops), { totalCapUsd: 15000, perBorrowerCapUsd: 15000 });
    // US$9,000 is already pledged on KD-0431.
    expect(() => fin.approvePledge(f.as(USERS.wanjiru), p.id, { termsRef: "T-1" })).toThrow(/sandbox cap on total pledged value is US\$15,000/);
    expect(fin.approvePledge(f.as(USERS.wanjiru), p.id, { termsRef: "T-1", principal: 6000 }).status).toBe("active");
    fin.configureFinancing(f.as(USERS.ops), { perBorrowerCapUsd: 5000 });
    expect(() => fin.configureFinancing(f.as(USERS.ops), { alertLtvPct: 50 })).toThrow(/above the maximum/);
  });
});

describe("D53: lenders see only their own", () => {
  it("acceptance: a lender cannot see or act on receipts not pledged or offered to it", () => {
    const f = fresh();
    const p = request(f);
    expect(() => fin.approvePledge(f.as(USERS.otieno), p.id, { termsRef: "x" })).toThrow(/not found/);
    expect(() => fin.consentSale(f.as(USERS.otieno), seeded(f).id)).toThrow(/not found/);
    expect(() => fin.approvePledge(f.as(USERS.david), p.id, { termsRef: "x" })).toThrow();
    // The receipt check confirms existence, quantity, grade and pledge status, but not the holder or lender.
    const check = fin.checkReceipt(f.as(USERS.otieno), "wr-ke-2026-000431");
    expect(check).toEqual({ ref: "WR-KE-2026-000431", exists: true, lotId: "KD-0431", grade: "AB", bags: 60, warehouse: expect.any(String), status: "valid", pledged: true, offered: false });
    expect(fin.checkReceipt(f.as(USERS.otieno), "WR-KE-2026-000432").offered).toBe(true);
    expect(fin.checkReceipt(f.as(USERS.otieno), "WR-NOPE").exists).toBe(false);
    expect(() => fin.checkReceipt(f.as(USERS.daniel), "WR-KE-2026-000431")).toThrow();
  });
});

describe("D53: endings", () => {
  it("acceptance: selling a pledged lot pays the lender first, the balance to the borrower, and releases the lien", () => {
    const f = fresh();
    const p = seeded(f);
    fin.consentSale(f.as(USERS.wanjiru), p.id);
    const l = listings.createListing(f.as(USERS.faith), { lotId: "KD-0431", contractId: "KDCM-COF-ARA-SPOT", bags: 60, reservePrice: 290, validUntil: validUntil(f) });
    listings.publishListing(f.as(USERS.ops), l.id);
    expect(receipt(f, "KD-0431")).toMatchObject({ status: "encumbered", pledgeId: p.id });
    trading.placeOrder(f.as(USERS.daniel), { listingId: l.id, price: 300, bags: 60 });
    const { trades } = trading.closeSession(f.as(USERS.ops), sale49(f).id);
    const t = trades.find((x) => x.lotId === "KD-0431")!;
    const lender0 = acct(f, IDS.kilele).balance;
    const seller0 = acct(f, IDS.ngare).balance;
    st.confirmPayment(f.as(USERS.esther), t.id, "HSB-431");
    const s = st.confirmRelease(f.as(USERS.samuel), t.id, "REL-431");
    expect(s.status).toBe("settled");
    expect(s.lender).toEqual({ id: IDS.kilele, pledgeRef: p.ref, paidUsd: 9060 });
    expect(acct(f, IDS.kilele).balance).toBe(lender0 + 9060);
    expect(acct(f, IDS.ngare).balance).toBeCloseTo(seller0 + t.sellerNet - 9060, 2);
    expect(f.store.get("pledges", p.id)).toMatchObject({ status: "released", ending: "sale", amountDue: 0, paidToLender: 9060 });
    expect(f.store.list("receipts").find((r) => r.lotId === "KD-0431" && r.holderId === IDS.easb)!.pledgeId).toBeUndefined();
  });

  it("a consented listing that ends unsold returns the lot to pledged", () => {
    const f = fresh();
    const p = seeded(f);
    fin.consentSale(f.as(USERS.wanjiru), p.id);
    const l = listings.createListing(f.as(USERS.faith), { lotId: "KD-0431", contractId: "KDCM-COF-ARA-SPOT", bags: 60, reservePrice: 290, validUntil: validUntil(f) });
    listings.publishListing(f.as(USERS.ops), l.id);
    listings.withdrawListing(f.as(USERS.faith), l.id);
    expect(receipt(f, "KD-0431")).toMatchObject({ status: "pledged", encumbrance: { type: "pledge", id: p.id } });
    expect(f.store.list("inventory").find((i) => i.lotId === "KD-0431")!.state).toBe("pledged");
  });

  it("cash repayment: the lender confirms and the lien is released", () => {
    const f = fresh();
    const p = seeded(f);
    expect(fin.confirmRepayment(f.as(USERS.wanjiru), p.id)).toMatchObject({ status: "released", ending: "repaid" });
    expect(receipt(f, "KD-0431")).toMatchObject({ status: "issued", encumbrance: null });
    expect(receipt(f, "KD-0431").pledgeId).toBeUndefined();
    expect(f.store.list("inventory").find((i) => i.lotId === "KD-0431")!.state).toBe("available");
    expect(listings.createListing(f.as(USERS.faith), { lotId: "KD-0431", contractId: "KDCM-COF-ARA-SPOT", bags: 60, reservePrice: 300, validUntil: validUntil(f) }).status).toBe("pending_approval");
  });
});

describe("D53: monitoring", () => {
  it("acceptance: a fall in the grade's reference price below the trigger alerts borrower and lender", () => {
    const f = fresh();
    const p = seeded(f);
    // US$9,060 due; at US$200 a bag less 10%, 60 bags are worth US$10,800: 83.9%, above the 75% trigger.
    fin.setCollateralPrice(f.as(USERS.ops), "AB", 200);
    fin.revalueNow(f.as(USERS.ops));
    const out = f.store.get("pledges", p.id)!;
    expect(out.status).toBe("alert");
    expect(out.cureBy).toBeDefined();
    const v = f.store.list("pledgeValuations").filter((x) => x.pledgeId === p.id).at(-1)!;
    expect(v).toMatchObject({ referencePrice: 200, collateralValue: 10800, ltvNowPct: 83.9, alertRaised: true });
    const sent = f.store.list("notifications").filter((n) => n.event === "pledge.alert");
    expect(new Set(sent.map((n) => n.participantId))).toEqual(new Set([IDS.ngare, IDS.kilele]));
    expect(f.store.list("deliveries").some((d) => d.channel === "sms")).toBe(true);
    // The price recovers: the alert clears.
    fin.setCollateralPrice(f.as(USERS.ops), "AB", "");
    fin.revalueNow(f.as(USERS.ops));
    expect(f.store.get("pledges", p.id)!.status).toBe("active");
  });

  it("revalues daily when the demo clock moves, and reminds before maturity", () => {
    const f = fresh();
    const n0 = f.store.list("pledgeValuations").length;
    f.setClock("2027-03-26T06:00:00.000Z");
    expect(fin.revaluePledges(f.sys())).toBe(1);
    expect(f.store.list("pledgeValuations").length).toBe(n0 + 1);
    expect(fin.revaluePledges(f.sys())).toBe(0); // once a day
    expect(f.store.get("pledges", seeded(f).id)!.maturityNoticeSent).toBe(true);
    expect(f.store.list("notifications").some((n) => n.event === "pledge.alert" && /matures soon/.test(n.title))).toBe(true);
  });
});
