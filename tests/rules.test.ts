// One test (or more) per business rule in the PRD, plus module acceptance checks.
import { describe, expect, it } from "vitest";
import { addDays, eatTime } from "../src/domain/clock";
import * as cert from "../src/domain/commands/certify";
import * as comp from "../src/domain/commands/compliance";
import * as contracts from "../src/domain/commands/contracts";
import * as listings from "../src/domain/commands/listings";
import * as parts from "../src/domain/commands/participants";
import * as st from "../src/domain/commands/settlement";
import * as trading from "../src/domain/commands/trading";
import * as wh from "../src/domain/commands/warehouse";
import { computeFees } from "../src/domain/fees";
import { marketData, reconcile } from "../src/domain/queries";
import { memberRegister, publicNotices } from "../src/domain/register";
import { marketBoard, marketStatus } from "../src/domain/board";
import { fresh, IDS, prepareHero, USERS } from "./helpers";

const ARA = "KDCM-COF-ARA-SPOT";
const sale49 = (f: ReturnType<typeof fresh>) => f.store.list("sessions").find((s) => s.name === "Sale 49")!;

describe("Rule 1: only approved participants act; suspended participants only view", () => {
  it("refuses a pending participant", () => {
    const f = fresh();
    expect(() => listings.createListing(f.as(USERS.grace), { lotId: "KD-0412", contractId: ARA, bags: 40, reservePrice: 320, validUntil: addDays(f.store.getConfig().clock, 5) }))
      .toThrow("Nyeri Highlands Coffee Cooperative is not approved yet (status: pending).");
  });
  it("refuses a suspended participant with the reason, and reinstatement restores it", () => {
    const f = fresh();
    parts.suspendParticipant(f.as(USERS.comp), IDS.easb, "Investigation into bidding pattern");
    expect(() => trading.placeOrder(f.as(USERS.daniel), { listingId: f.listing("KD-0413").id, price: 295, bags: 10 }))
      .toThrow("East Africa Specialty Buyers Ltd is suspended and can only view. Reason: Investigation into bidding pattern");
    parts.reinstateParticipant(f.as(USERS.comp), IDS.easb);
    expect(trading.placeOrder(f.as(USERS.daniel), { listingId: f.listing("KD-0413").id, price: 295, bags: 10 }).ok).toBe(true);
  });
  it("refuses an action the role does not have", () => {
    const f = fresh();
    expect(() => parts.approveParticipant(f.as(USERS.daniel), IDS.nyeri)).toThrow(/role cannot do this/);
  });
  it("lets the admin approve and reject, with a reason required for rejection", () => {
    const f = fresh();
    expect(() => parts.rejectParticipant(f.as(USERS.ops), IDS.sunrise, " ")).toThrow("A reason is required");
    parts.rejectParticipant(f.as(USERS.ops), IDS.sunrise, "Directors not verified");
    expect(() => parts.approveParticipant(f.as(USERS.ops), IDS.sunrise)).toThrow(/cannot move from "rejected" to "approved"/);
  });
});

describe("Rule 2: only licensed warehouses take intake or issue receipts", () => {
  it("refuses intake at a suspended warehouse", () => {
    const f = fresh();
    wh.deliverLot(f.as(USERS.peter), { lotId: "KD-0499", categoryId: "cat-arabica", grade: "AB", bags: 20, region: "Kirinyaga", factory: "Kiriti factory", warehouseId: "wh-thika" });
    expect(() => wh.recordIntake(f.as(USERS.joseph), { lotId: "KD-0499", bags: 20, netKg: 1000, grade: "AB", moisturePct: 11, location: "T-1" }))
      .toThrow("Thika Bulk Stores is not licensed (suspended).");
  });
  it("refuses a warehouse operator acting on another operator's warehouse", () => {
    const f = fresh();
    parts.approveParticipant(f.as(USERS.ops), IDS.nyeri);
    expect(() => wh.recordIntake(f.as(USERS.joseph), { lotId: "KD-0412", bags: 40, netKg: 2004, grade: "AA", moisturePct: 10.8, location: "x" }))
      .toThrow("operated by another participant");
  });
});

describe("Rule 3: a lot lists only with every required certification approved and unexpired", () => {
  it("refuses KD-0427, whose inspection expired on Nov 30", () => {
    const f = fresh();
    expect(() => listings.createListing(f.as(USERS.david), { lotId: "KD-0427", contractId: ARA, bags: 30, reservePrice: 250, validUntil: addDays(f.store.getConfig().clock, 5) }))
      .toThrow("KDCM quality inspection certification expired on Nov 30, 2026.");
  });
  it("refuses a lot whose required certification is still pending", () => {
    const f = fresh();
    parts.approveParticipant(f.as(USERS.ops), IDS.nyeri);
    wh.recordIntake(f.as(USERS.samuel), { lotId: "KD-0412", bags: 40, netKg: 2004, grade: "AA", moisturePct: 10.8, location: "B-07" });
    wh.sendForCertification(f.as(USERS.samuel), "KD-0412");
    expect(() => wh.issueReceipt(f.as(USERS.samuel), "KD-0412", { ref: "WR-KE-2026-000412", registryRef: "R" })).toThrow(/must be certified and available/);
  });
  it("withdraws a published listing at once when its certification expires, releasing bids", () => {
    const f = fresh();
    const l = f.listing("KD-0413");
    trading.placeOrder(f.as(USERS.amina), { listingId: l.id, price: 295, bags: 64 });
    expect(f.store.list("accounts").find((a) => a.participantId === IDS.mombasa)!.held).toBeGreaterThan(0);
    const q = f.store.list("certifications").find((c) => c.lotId === "KD-0413" && c.schemeId === "sch-kdcm-quality")!;
    f.store.put("certifications", { ...q, expiresAt: eatTime("2026-12-08", "12:00:00") });
    comp.advanceClock(f.as(USERS.ops));
    const after = f.store.get("listings", l.id)!;
    expect(after.status).toBe("withdrawn");
    expect(after.statusReason).toBe("KDCM quality inspection certification expired on Dec 8, 2026.");
    expect(f.store.list("accounts").find((a) => a.participantId === IDS.mombasa)!.held).toBe(0);
    expect(f.store.get("receipts", l.receiptId)!.status).toBe("issued");
    expect(f.store.get("inventory", l.inventoryId)!.state).toBe("available");
  });
  it("withdraws a listing when a required certification is rejected on re-inspection", () => {
    const f = fresh();
    // A rejected re-inspection becomes the latest record for the scheme.
    const r = cert.recordCertification(f.as(USERS.joyce), { lotId: "KD-0413", schemeId: "sch-kdcm-quality", inspector: "Joyce M.", results: { moisture_pct: 12.4 } });
    cert.rejectCertification(f.as(USERS.joyce), r.id, "Moisture too high on re-inspection");
    expect(f.store.get("listings", f.store.list("listings").find((l) => l.lotId === "KD-0413")!.id)!.status).toBe("withdrawn");
  });
  it("two schemes show different mandatory fields", () => {
    const f = fresh();
    const req = (id: string) => f.store.get("schemes", id)!.fields.filter((x) => x.required).map((x) => x.key);
    expect(req("sch-kdcm-quality")).not.toEqual(req("sch-rainforest-alliance"));
    const r = cert.recordCertification(f.as(USERS.joyce), { lotId: "KD-0413", schemeId: "sch-fairtrade", inspector: "Joyce M.", results: { fairtrade_id: "FLO-1" } });
    expect(() => cert.approveCertification(f.as(USERS.joyce), r.id)).toThrow("Producer organization is required by Fairtrade.");
  });
  it("validates results against configured quality parameter ranges", () => {
    const f = fresh();
    expect(() => cert.recordCertification(f.as(USERS.joyce), { lotId: "KD-0413", schemeId: "sch-kdcm-quality", inspector: "J", results: { moisture_pct: 14 } }))
      .toThrow("Moisture % 14 % is outside the allowed range 9 to 12.5.");
  });
});

describe("Rule 4: a listing references the current approved contract and fits the available quantity", () => {
  it("refuses a listing larger than the inventory", () => {
    const f = fresh();
    prepareHero(f);
    expect(() => listings.createListing(f.as(USERS.grace), { lotId: "KD-0412", contractId: ARA, bags: 41, reservePrice: 320, validUntil: addDays(f.store.getConfig().clock, 5) }))
      .toThrow("Only 40 bags are available; the listing asks for 41.");
  });
  it("uses the current version for new listings while old listings keep theirs", () => {
    const f = fresh();
    prepareHero(f);
    const v2 = contracts.editContract(f.as(USERS.ops), ARA, { priceStep: 1, changeNote: "No-op edit" });
    contracts.submitContract(f.as(USERS.ops), v2.id, "CMA-1");
    contracts.approveContract(f.as(USERS.ops), v2.id);
    const l = listings.createListing(f.as(USERS.grace), { lotId: "KD-0412", contractId: ARA, bags: 40, reservePrice: 320, validUntil: addDays(f.store.getConfig().clock, 5) });
    expect(l.contractSpecId).toBe(v2.id);
    expect(f.listing("KD-0413").contractSpecId).toBe(`${ARA}-v1`);
  });
});

describe("Rule 5: one receipt backs at most one open listing or pledge", () => {
  it("refuses a second listing on the same receipt", () => {
    const f = fresh();
    try {
      listings.createListing(f.as(USERS.peter), { lotId: "KD-0413", contractId: ARA, bags: 10, reservePrice: 290, validUntil: addDays(f.store.getConfig().clock, 5) });
      expect.unreachable();
    } catch (e) {
      const problems = (e as { details: { problems: string[] } }).details.problems;
      expect(problems).toContain("Receipt WR-KE-2026-000413 already backs an open listing.");
      expect(problems.some((p) => p.startsWith("Lot KD-0413 already has an open listing"))).toBe(true);
    }
  });
  it("refuses a duplicate receipt reference", () => {
    const f = fresh();
    parts.approveParticipant(f.as(USERS.ops), IDS.nyeri);
    wh.recordIntake(f.as(USERS.samuel), { lotId: "KD-0412", bags: 40, netKg: 2004, grade: "AA", moisturePct: 10.8, location: "B-07" });
    wh.sendForCertification(f.as(USERS.samuel), "KD-0412");
    const q = cert.recordCertification(f.as(USERS.joyce), { lotId: "KD-0412", schemeId: "sch-kdcm-quality", inspector: "J", results: { moisture_pct: 10.8, screen_size: 18, defect_count: 4, cup_score: 87, liquorer: "J" } });
    cert.approveCertification(f.as(USERS.joyce), q.id);
    expect(() => wh.issueReceipt(f.as(USERS.samuel), "KD-0412", { ref: "WR-KE-2026-000413", registryRef: "R" })).toThrow("already in use");
  });
});

describe("Rule 6: pre-trade checks", () => {
  it("refuses when no session is open", () => {
    const f = fresh();
    trading.closeSession(f.as(USERS.ops), sale49(f).id);
    expect(trading.placeOrder(f.as(USERS.amina), { listingId: f.listing("KD-0413").id, price: 295, bags: 10 }))
      .toMatchObject({ ok: false, reason: `No trading session is open for ${ARA}.` });
  });
  it("refuses when funds do not cover price × quantity plus fees", () => {
    const f = fresh();
    const acc = f.store.list("accounts").find((a) => a.participantId === IDS.mombasa)!;
    f.store.put("accounts", { ...acc, balance: 2000 });
    const r = trading.placeOrder(f.as(USERS.amina), { listingId: f.listing("KD-0413").id, price: 295, bags: 10 });
    expect(r).toMatchObject({ ok: false, reason: "Insufficient funds: this order needs US$2,968 including fees; US$2,000 is available." });
  });
  it("counts funds already held by open bids", () => {
    const f = fresh();
    const acc = f.store.list("accounts").find((a) => a.participantId === IDS.mombasa)!;
    f.store.put("accounts", { ...acc, balance: 25000 });
    expect(trading.placeOrder(f.as(USERS.amina), { listingId: f.listing("KD-0413").id, price: 335, bags: 60 }).ok).toBe(true); // ~US$20,160 held
    const r = trading.placeOrder(f.as(USERS.amina), { listingId: f.listing("KD-0418").id, price: 340, bags: 18 });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.reason).toMatch(/^Insufficient funds/);
  });
  it("refuses over a position limit", () => {
    const f = fresh();
    comp.setLimit(f.as(USERS.comp), IDS.mombasa, "position_bags", 100);
    // Mombasa already holds receipts from history.
    const r = trading.placeOrder(f.as(USERS.amina), { listingId: f.listing("KD-0413").id, price: 295, bags: 64 });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.reason).toMatch(/over your limit of 100/);
  });
  it("refuses over the sandbox per-transaction cap", () => {
    const f = fresh();
    comp.updateSandbox(f.as(USERS.ops), { maxTransactionUsd: 5000 });
    expect(trading.placeOrder(f.as(USERS.amina), { listingId: f.listing("KD-0413").id, price: 295, bags: 20 }))
      .toMatchObject({ ok: false, reason: "Order value US$5,900 exceeds the sandbox cap of US$5,000 per transaction." });
  });
  it("refuses a broker for a client it is not authorized for", () => {
    const f = fresh();
    expect(trading.placeOrder(f.as(USERS.brian), { listingId: f.listing("KD-0413").id, price: 295, bags: 10, clientId: IDS.easb }))
      .toMatchObject({ ok: false, reason: "Rift Valley Commodity Brokers is not authorized to trade for East Africa Specialty Buyers Ltd." });
  });
  it("keeps refused orders in the order history and audit trail", () => {
    const f = fresh();
    const r = trading.placeOrder(f.as(USERS.amina), { listingId: f.listing("KD-0413").id, price: 295.5, bags: 10 });
    expect(f.store.get("orders", r.order.id)!.status).toBe("rejected");
    expect(f.store.listAudit().some((e) => e.action === "order.rejected" && e.entityId === r.order.id)).toBe(true);
  });
});

describe("Rule 7: a participant cannot trade with itself", () => {
  it("refuses a self-trade and raises an alert", () => {
    const f = fresh();
    const before = f.store.list("alerts").length;
    const r = trading.placeOrder(f.as(USERS.brian), { listingId: f.listing("KD-0413").id, price: 295, bags: 10, clientId: IDS.kiriti });
    expect(r).toMatchObject({ ok: false, reason: "Kiriti Farmers' Cooperative cannot buy its own lot (self-trade). A surveillance alert has been raised." });
    expect(f.store.list("alerts").length).toBe(before + 1);
    expect(f.store.list("alerts").at(-1)!.rule).toBe("self_trade");
  });
  it("ships with one seeded self-trade alert", () => {
    expect(fresh().store.list("alerts").filter((a) => a.rule === "self_trade")).toHaveLength(1);
  });
});

describe("Rule 8: price is a multiple of the contract's step", () => {
  it("refuses an off-step bid and an off-step reserve", () => {
    const f = fresh();
    expect(trading.placeOrder(f.as(USERS.amina), { listingId: f.listing("KD-0413").id, price: 295.5, bags: 10 })).toMatchObject({ ok: false, reason: "Price must be a multiple of US$1." });
    prepareHero(f);
    expect(() => listings.createListing(f.as(USERS.grace), { lotId: "KD-0412", contractId: ARA, bags: 40, reservePrice: 320.25, validUntil: addDays(f.store.getConfig().clock, 5) }))
      .toThrow("Reserve price must be a multiple of US$1.");
  });
});

describe("Daily price limits (D41): bids stay within ±10% of the grade's last price before today", () => {
  it("computes the band from the last AA trade before today, rounded inward to the step", () => {
    const f = fresh();
    const band = trading.priceBand(f.sys(), f.store.get("contracts", `${ARA}-v1`)!, "AA")!;
    expect(band).toMatchObject({ reference: 338, lower: 305, upper: 371 });
  });
  it("refuses a bid above the band with the reason and code, and accepts one inside it", () => {
    const f = fresh();
    const { listing } = prepareHero(f, { publish: true });
    const r = trading.placeOrder(f.as(USERS.daniel), { listingId: listing!.id, price: 400, bags: 40 });
    expect(r).toMatchObject({ ok: false, order: { status: "rejected", rejectCode: "price_limit" } });
    expect(!r.ok && r.reason).toBe("US$400 is outside today's price limits of US$305 to US$371 (±10% of US$338, the last AA price before today).");
    expect(trading.placeOrder(f.as(USERS.daniel), { listingId: listing!.id, price: 371, bags: 40 }).ok).toBe(true);
  });
  it("can be changed only through a new contract version", () => {
    const f = fresh();
    expect(() => contracts.editContract(f.as(USERS.ops), ARA, { priceLimitPct: 0.8 })).toThrow("between 0% (no limit) and 50%");
    const v2 = contracts.editContract(f.as(USERS.ops), ARA, { priceLimitPct: 0 });
    expect(v2).toMatchObject({ version: 2, priceLimitPct: 0 });
    expect(trading.priceBand(f.sys(), v2, "AA")).toBeUndefined();
  });
});

describe("Rule 9: settlement needs payment and release within T+5 working days", () => {
  function heroTrade() {
    const f = fresh();
    const { listing } = prepareHero(f, { publish: true });
    trading.placeOrder(f.as(USERS.daniel), { listingId: listing!.id, price: 335, bags: 40 });
    const { trades } = trading.closeSession(f.as(USERS.ops), sale49(f).id);
    return { f, trade: trades[0] };
  }
  it("release alone does not settle; payment alone does not either", () => {
    const { f, trade } = heroTrade();
    expect(st.confirmRelease(f.as(USERS.samuel), trade.id, "REL-1").status).toBe("processing");
    const g = heroTrade();
    expect(st.confirmPayment(g.f.as(USERS.esther), g.trade.id, "HSB-1").status).toBe("processing");
  });
  it("fails after the deadline, returns stock and funds, and raises an alert", () => {
    const { f, trade } = heroTrade();
    st.confirmPayment(f.as(USERS.esther), trade.id, "HSB-1");
    const easb = () => f.store.list("accounts").find((a) => a.participantId === IDS.easb)!;
    expect(easb().balance).toBe(46518.26);
    for (let i = 0; i < 6; i++) comp.advanceClock(f.as(USERS.ops)); // Dec 9 .. Dec 16
    const s = f.store.list("settlements").find((x) => x.tradeId === trade.id)!;
    expect(s.status).toBe("failed");
    expect(easb().balance).toBe(60000);
    expect(f.store.get("inventory", trade.inventoryId)!.state).toBe("available");
    const receipt = f.store.list("receipts").find((r) => r.lotId === "KD-0412")!;
    expect(receipt).toMatchObject({ status: "issued", holderId: IDS.nyeri });
    expect(f.store.list("alerts").some((a) => a.rule === "settlement_failed")).toBe(true);
    expect(() => st.confirmRelease(f.as(USERS.samuel), trade.id, "REL-late")).toThrow(/is failed/);
  });
  it("declares an unpaid buyer in default on the day after the prompt date (D43)", () => {
    const f = fresh();
    const tana = () => f.store.get("participants", IDS.tana)!;
    const trade = f.store.list("trades").find((t) => t.buyerId === IDS.tana)!;
    expect(tana().status).toBe("approved");
    comp.advanceClock(f.as(USERS.ops)); // Wed Dec 9: Sale 48's prompt date (Tue Dec 8) has passed
    expect(f.store.list("settlements").find((s) => s.tradeId === trade.id)!.status).toBe("failed");
    expect(tana()).toMatchObject({ status: "suspended", statusReason: `Declared in default: did not pay for ${trade.ref} by the prompt date, Dec 8, 2026` });
    expect(f.store.listAudit().some((e) => e.action === "participant.defaulted" && e.entityId === IDS.tana)).toBe(true);
    expect(f.store.get("inventory", trade.inventoryId)!.state).toBe("available");
    expect(() => trading.placeOrder(f.as(USERS.hassan), { listingId: f.listing("KD-0413").id, price: 300, bags: 10 })).toThrow(/is suspended and can only view/);
  });
  it("does not declare a buyer in default when it paid and delivery failed", () => {
    const { f, trade } = heroTrade();
    st.confirmPayment(f.as(USERS.esther), trade.id, "HSB-1");
    for (let i = 0; i < 6; i++) comp.advanceClock(f.as(USERS.ops));
    expect(f.store.get("participants", IDS.easb)!.status).toBe("approved");
  });
  it("is still open on the deadline day", () => {
    const { f, trade } = heroTrade();
    for (let i = 0; i < 5; i++) comp.advanceClock(f.as(USERS.ops)); // Dec 15, 09:00
    expect(st.confirmPayment(f.as(USERS.esther), trade.id, "HSB-1").status).toBe("processing");
  });
  it("handles disputes through compliance", () => {
    const { f, trade } = heroTrade();
    st.raiseDispute(f.as(USERS.daniel), trade.id, "Bag count mismatch");
    expect(() => st.confirmPayment(f.as(USERS.esther), trade.id, "HSB-1")).toThrow("This settlement is disputed.");
    st.resolveDispute(f.as(USERS.comp), trade.id, "processing", "Recount matched 40 bags");
    st.confirmPayment(f.as(USERS.esther), trade.id, "HSB-1");
    expect(st.confirmRelease(f.as(USERS.samuel), trade.id, "REL-1").status).toBe("settled");
  });
});

describe("Rule 10: approved contracts are never edited in place", () => {
  it("creates a new version and keeps v1 unchanged", () => {
    const f = fresh();
    const v1Before = f.store.get("contracts", `${ARA}-v1`)!;
    const v2 = contracts.editContract(f.as(USERS.ops), ARA, { priceStep: 5 });
    expect(v2).toMatchObject({ version: 2, status: "draft", priceStep: 5 });
    expect(f.store.get("contracts", `${ARA}-v1`)).toEqual(v1Before);
    expect(() => contracts.approveContract(f.as(USERS.ops), v2.id)).toThrow("must be submitted to the CMA before approval");
  });
  it("trades on v1 still show v1 after v2 is approved", () => {
    const f = fresh();
    const v2 = contracts.editContract(f.as(USERS.ops), ARA, { deliveryCenters: ["Mombasa"] });
    contracts.submitContract(f.as(USERS.ops), v2.id, "CMA-2");
    contracts.approveContract(f.as(USERS.ops), v2.id);
    expect(f.store.list("trades").every((t) => t.contractSpecId === `${ARA}-v1`)).toBe(true);
    expect(f.store.get("contracts", `${ARA}-v1`)!.status).toBe("superseded");
  });
});

describe("Rule 11: fees and levies come from configuration", () => {
  it("uses the configured rates", () => {
    const f = fresh();
    const cfg = f.store.getConfig();
    f.store.putConfig({ ...cfg, fees: cfg.fees.map((x) => (x.code === "exchange" ? { ...x, rate: 0.005 } : x)) });
    const { listing } = prepareHero(f, { publish: true });
    trading.placeOrder(f.as(USERS.daniel), { listingId: listing!.id, price: 335, bags: 40 });
    const [t] = trading.closeSession(f.as(USERS.ops), sale49(f).id).trades;
    expect(t.fees.find((x) => x.code === "exchange" && x.payer === "buyer")!.amount).toBe(67);
    expect(t).toMatchObject(computeFees(335, 40, f.store.getConfig().fees, false) && { buyerTotal: 13508.54 });
  });
});

describe("Rule 12: every state change writes an append-only audit event", () => {
  it("records before and after for each change", () => {
    const f = fresh();
    const n = f.store.listAudit().length;
    parts.approveParticipant(f.as(USERS.ops), IDS.nyeri);
    const ev = f.store.listAudit().slice(n).find((e) => e.action === "participant.approved")!;
    expect(ev).toMatchObject({ actorId: USERS.ops, role: "admin", entityId: IDS.nyeri });
    expect((ev.before as { status: string }).status).toBe("pending");
    expect((ev.after as { status: string }).status).toBe("approved");
  });
  it("has no way to update or delete audit events", () => {
    const f = fresh();
    const s = f.store as unknown as Record<string, unknown>;
    expect(Object.keys(Object.getPrototypeOf(s)).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(s))).filter((k) => /audit/i.test(k)).sort()).toEqual(["appendAudit", "listAudit"]);
    const copy = f.store.listAudit();
    copy[0].action = "tampered";
    expect(f.store.listAudit()[0].action).not.toBe("tampered");
  });
});

describe("Rule 13: halt and kill switch refuse new orders; open orders stay", () => {
  it("keeps open bids in the book through a halt", () => {
    const f = fresh();
    const r = trading.placeOrder(f.as(USERS.amina), { listingId: f.listing("KD-0413").id, price: 295, bags: 10 });
    trading.setKillSwitch(f.as(USERS.ops), true);
    expect(sale49(f).status).toBe("halted");
    expect(trading.placeOrder(f.as(USERS.daniel), { listingId: f.listing("KD-0413").id, price: 296, bags: 10 })).toMatchObject({ ok: false, reason: "Trading is stopped: the kill switch is on." });
    expect(f.store.get("orders", r.order.id)!.status).toBe("open");
    expect(() => trading.resumeSession(f.as(USERS.ops), sale49(f).id)).toThrow("kill switch is on");
    trading.setKillSwitch(f.as(USERS.ops), false);
    trading.resumeSession(f.as(USERS.ops), sale49(f).id);
    expect(trading.placeOrder(f.as(USERS.daniel), { listingId: f.listing("KD-0413").id, price: 296, bags: 10 }).ok).toBe(true);
  });
});

describe("Continuous matching, partial fills and receipt split (Robusta, KD-0430)", () => {
  it("D50: fills at the bid price, splits inventory at trade and the receipt at settlement", () => {
    const f = fresh();
    const { as, store } = f;
    const rec = store.list("certifications").find((c) => c.lotId === "KD-0430")!;
    cert.requestMoreInformation(as(USERS.joyce), rec.id, "Cup score and liquorer needed");
    cert.resubmitCertification(as(USERS.joyce), rec.id, { cup_score: 80, liquorer: "J. Mwangi" });
    cert.approveCertification(as(USERS.joyce), rec.id);
    wh.issueReceipt(as(USERS.samuel), "KD-0430", { ref: "WR-KE-2026-000430", registryRef: "REG-0430" });
    const l = listings.createListing(as(USERS.achieng), { lotId: "KD-0430", contractId: "KDCM-COF-ROB-SPOT", bags: 25, reservePrice: 140, validUntil: addDays(store.getConfig().clock, 7) });
    listings.publishListing(as(USERS.ops), l.id);
    trading.openSession(as(USERS.ops), "KDCM-COF-ROB-SPOT");
    const below = trading.placeOrder(as(USERS.amina), { listingId: l.id, price: 138, bags: 10 });
    expect(below.ok && below.trades).toEqual([]);
    const r = trading.placeOrder(as(USERS.daniel), { listingId: l.id, price: 145, bags: 10 });
    expect(r.ok).toBe(true);
    const t = r.ok ? r.trades[0] : undefined!;
    expect(t).toMatchObject({ price: 145, bags: 10, buyerId: IDS.easb });
    expect(store.get("listings", l.id)!.remainingBags).toBe(15);
    expect(store.get("inventory", t.inventoryId)).toMatchObject({ bags: 10, state: "traded" });
    st.confirmPayment(as(USERS.esther), t.id, "HSB-430");
    st.confirmRelease(as(USERS.samuel), t.id, "REL-430");
    const receipts = store.list("receipts").filter((x) => x.lotId === "KD-0430");
    expect(receipts.map((x) => [x.holderId, x.bags, x.status]).sort()).toEqual([
      [IDS.easb, 10, "transferred"],
      [IDS.lakeBasin, 15, "encumbered"],
    ].sort());
  });
});

describe("Call auction", () => {
  it("clears at one uniform price with partial fills, and releases losing holds", () => {
    const f = fresh();
    const l = f.listing("KD-0413"); // 64 bags, reserve 290
    trading.placeOrder(f.as(USERS.daniel), { listingId: l.id, price: 300, bags: 40 });
    trading.placeOrder(f.as(USERS.amina), { listingId: l.id, price: 295, bags: 40 });
    const { trades } = trading.closeSession(f.as(USERS.ops), sale49(f).id);
    expect(trades.map((t) => [t.buyerId, t.bags, t.price])).toEqual([[IDS.easb, 40, 295], [IDS.mombasa, 24, 295]]);
    expect(f.store.list("accounts").find((a) => a.participantId === IDS.easb)!.held).toBe(computeFees(295, 40, f.store.getConfig().fees, false).buyerTotal);
    expect(f.store.get("listings", l.id)!.status).toBe("filled");
  });
});

describe("Module acceptance checks", () => {
  it("M1: at least six participant types in seed data", () => {
    expect(new Set(fresh().store.list("participants").map((p) => p.role)).size).toBeGreaterThanOrEqual(6);
  });
  it("M2: coffee with Arabica and Robusta; Kenyan grades as data; parameters separate from schemes", () => {
    const f = fresh();
    expect(f.store.list("categories").map((c) => c.name)).toEqual(["Arabica", "Robusta"]);
    expect(f.store.get("categories", "cat-arabica")!.grades.map((g) => g.code)).toEqual(["AA", "AB", "PB", "C", "E", "TT"]);
    expect(f.store.list("qualityParameters").length).toBeGreaterThan(0);
  });
  it("M10: dashboard figures match the trades", () => {
    const f = fresh();
    const m = marketData(f.store);
    expect(m.totalBags).toBe(f.store.list("trades").reduce((s, t) => s + t.bags, 0));
    expect(m.grades.reduce((s, g) => s + g.trades, 0)).toBe(21);
  });
  it("M8: reconciliation matches the ledger and lists an unmatched bank line", () => {
    const f = fresh();
    const lines = f.store.list("accountEntries").filter((e) => e.type !== "opening").map((e) => ({ accountId: e.accountId, amount: e.amount, ref: e.ref, at: e.at }));
    const ok = reconcile(f.store, lines, "2026-12-08");
    expect(ok.exceptions).toEqual([]);
    const bad = reconcile(f.store, [...lines, { accountId: "acc-easb", amount: 500, ref: "UNKNOWN-1", at: "" }], "2026-12-08");
    expect(bad.exceptions).toMatchObject([{ kind: "unmatched_bank_line", ref: "UNKNOWN-1" }]);
  });
});

describe("Market board, notices and register (D42, D43)", () => {
  it("gives every grade a symbol, with last price and change", () => {
    const f = fresh();
    const aa = marketBoard(f.store).find((r) => r.symbol === "ARA-AA-NBO")!;
    expect(aa).toMatchObject({ last: 338, previous: 339, change: -1, band: { lower: 305, upper: 371 } });
    expect(marketStatus(f.store)).toMatchObject({ state: "open", label: "OPEN" });
    trading.setKillSwitch(f.as(USERS.ops), true);
    expect(marketStatus(f.store)).toMatchObject({ state: "halted", killSwitch: true });
  });
  it("lists members with stable IDs and publishes a default notice", () => {
    const f = fresh();
    const reg = memberRegister(f.store);
    expect(reg.find((m) => m.participantId === IDS.nyeri)).toMatchObject({ memberId: "KDCM-PM-001", status: "under_review" });
    expect(reg.some((m) => m.participantId === IDS.admin)).toBe(false);
    const tana = reg.find((m) => m.participantId === IDS.tana)!.memberId;
    comp.advanceClock(f.as(USERS.ops));
    const n = publicNotices(f.store)[0];
    expect(n).toMatchObject({ kind: "default", subject: IDS.tana });
    expect(n.body).toContain(tana);
    expect(memberRegister(f.store).find((m) => m.participantId === IDS.tana)).toMatchObject({ status: "suspended" });
  });
});
