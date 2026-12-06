// The hero-lot story (run of show), from reset to settled, with the figures in DECISIONS.md section D.
import { describe, expect, it } from "vitest";
import { addDays, eatTime } from "../src/domain/clock";
import * as cat from "../src/domain/commands/catalogue";
import * as cert from "../src/domain/commands/certify";
import * as comp from "../src/domain/commands/compliance";
import * as contracts from "../src/domain/commands/contracts";
import * as listings from "../src/domain/commands/listings";
import * as parts from "../src/domain/commands/participants";
import * as st from "../src/domain/commands/settlement";
import * as trading from "../src/domain/commands/trading";
import * as wh from "../src/domain/commands/warehouse";
import { contractNote, lotContractMap, lotTimeline, marketData } from "../src/domain/queries";
import { fresh, IDS, USERS } from "./helpers";

describe("hero lot KD-0412", () => {
  it("runs the whole story from reset to a paid cooperative", () => {
    const { store, as, listing } = fresh();
    const acc = (pid: string) => store.list("accounts").find((a) => a.participantId === pid)!;

    // 2. Admin approves Nyeri, rejects Sunrise with a reason.
    parts.approveParticipant(as(USERS.ops), IDS.nyeri);
    parts.rejectParticipant(as(USERS.ops), IDS.sunrise, "Identity check referred: directors not verified");
    expect(store.get("participants", IDS.nyeri)!.status).toBe("approved");
    expect(store.get("participants", IDS.sunrise)!.status).toBe("rejected");

    // 3. Warehouse receives KD-0412 and sends it for certification.
    const inv = wh.recordIntake(as(USERS.samuel), { lotId: "KD-0412", bags: 40, netKg: 2004, grade: "AA", moisturePct: 10.8, location: "Bay B-07" });
    expect(inv.state).toBe("received");
    expect(inv.bags).toBe(40);
    wh.sendForCertification(as(USERS.samuel), "KD-0412");

    // 4. Certifier: KDCM inspection and Rainforest Alliance; approve. Then a new scheme, no code.
    const joyce = as(USERS.joyce);
    const q = cert.recordCertification(joyce, {
      lotId: "KD-0412", schemeId: "sch-kdcm-quality", inspector: "Joyce M.",
      results: { moisture_pct: 10.8, screen_size: 18, defect_count: 4, cup_score: 87, liquorer: "J. Mwangi", tasting_notes: "Blackcurrant, grapefruit, winey" },
      evidence: [{ name: "Cupping sheet", ref: "evidence/KD-0412/cupping.pdf", kind: "document" }],
    });
    const ra = cert.recordCertification(joyce, {
      lotId: "KD-0412", schemeId: "sch-rainforest-alliance", inspector: "Joyce M.",
      results: { certificate_number: "RA-KE-0457-26", certificate_holder: "Nyeri Highlands Coffee Cooperative", expiry_date: "2027-06-30" },
    });
    cert.approveCertification(joyce, ra.id);
    expect(store.list("inventory").find((i) => i.lotId === "KD-0412")!.state).toBe("in_certification"); // required scheme not yet approved
    cert.approveCertification(joyce, q.id);
    expect(store.list("inventory").find((i) => i.lotId === "KD-0412")!.state).toBe("available");
    expect(store.get("certifications", q.id)!.expiresAt!.slice(0, 10)).toBe("2027-03-08");
    const map = lotContractMap(store, "KD-0412");
    const ara = map.find((m) => m.contract.contractId === "KDCM-COF-ARA-SPOT")!;
    expect(ara.reasons).toEqual([]);
    expect(ara.eligible).toBe(true);
    expect(ara.optionalCarried).toEqual(["sch-rainforest-alliance"]);
    expect(map.find((m) => m.contract.contractId === "KDCM-COF-ROB-SPOT")!.eligible).toBe(false);

    const ug = cat.createScheme(joyce, {
      name: "UTZ legacy (demo)", body: "Demo body", appliesToCategoryIds: ["cat-arabica"], validityDays: 365,
      fields: [{ key: "member_id", label: "Member ID", type: "text", required: true }],
    });
    expect(store.get("schemes", ug.id)!.fields[0].label).toBe("Member ID");

    // 5. Warehouse issues the receipt.
    const receipt = wh.issueReceipt(as(USERS.samuel), "KD-0412", { ref: "WR-KE-2026-000412", registryRef: "REG-0412-12" });
    expect(receipt.status).toBe("issued");
    expect(receipt.holderId).toBe(IDS.nyeri);

    // 6. Admin edits the Arabica contract: v2 created, submitted, approved; v1 superseded.
    const v2 = contracts.editContract(as(USERS.ops), "KDCM-COF-ARA-SPOT", {
      deliveryCenters: ["Karibu Warehousing and Dry Mill, Nairobi", "Mombasa"], changeNote: "Add Mombasa delivery center",
    });
    expect(v2.version).toBe(2);
    contracts.submitContract(as(USERS.ops), v2.id, "CMA-SBX-2026-0199");
    contracts.approveContract(as(USERS.ops), v2.id);
    expect(store.get("contracts", "KDCM-COF-ARA-SPOT-v1")!.status).toBe("superseded");
    expect(listing("KD-0413").contractSpecId).toBe("KDCM-COF-ARA-SPOT-v1");

    // 7. Cooperative lists KD-0412 at US$320; admin publishes.
    const l = listings.createListing(as(USERS.grace), { lotId: "KD-0412", contractId: "KDCM-COF-ARA-SPOT", bags: 40, reservePrice: 320, validUntil: addDays(store.getConfig().clock, 14) });
    expect(l.contractSpecId).toBe(v2.id);
    listings.publishListing(as(USERS.ops), l.id);
    expect(store.get("receipts", receipt.id)!.status).toBe("encumbered");
    expect(store.list("inventory").find((i) => i.lotId === "KD-0412")!.state).toBe("reserved");

    // 8. Broker: disclosure, refused bid (price step), then the bids. Admin closes Sale 49.
    const refusedNoAck = trading.placeOrder(as(USERS.brian), { listingId: l.id, price: 330, bags: 40, clientId: IDS.mombasa });
    expect(refusedNoAck.ok).toBe(false);
    trading.acknowledgeRiskDisclosure(as(USERS.brian), IDS.riftValley, IDS.mombasa);
    const refused = trading.placeOrder(as(USERS.brian), { listingId: l.id, price: 330.5, bags: 40, clientId: IDS.mombasa });
    expect(refused).toMatchObject({ ok: false, reason: "Price must be a multiple of US$1." });
    const mombasa = trading.placeOrder(as(USERS.brian), { listingId: l.id, price: 330, bags: 40, clientId: IDS.mombasa });
    expect(mombasa.ok).toBe(true);
    expect(acc(IDS.mombasa).held).toBe(13412.52);
    const easb = trading.placeOrder(as(USERS.daniel), { listingId: l.id, price: 335, bags: 40 });
    expect(easb.ok).toBe(true);
    expect(acc(IDS.easb).held).toBe(13481.74);

    const sale49 = store.list("sessions").find((s) => s.name === "Sale 49")!;
    const { trades } = trading.closeSession(as(USERS.ops), sale49.id);
    const trade = trades.find((t) => t.lotId === "KD-0412")!;
    expect(trades).toHaveLength(1);
    expect(trade).toMatchObject({ buyerId: IDS.easb, price: 335, bags: 40, value: 13400, buyerTotal: 13481.74, sellerNet: 13358.46 });
    expect(trade.ref).toMatch(/^TR-2026-\d{6}$/);
    expect(acc(IDS.mombasa).held).toBe(0);
    const note = contractNote(store, trade.id)!;
    expect(note.buyerLines.map((x) => [x.label, x.amount])).toEqual([["Exchange fee", 40.2], ["Investor compensation levy", 1.34], ["Settlement provider fee", 40.2]]);

    // 9. Settlement: payment alone does not settle; release completes it within T+5.
    const s0 = store.list("settlements").find((s) => s.tradeId === trade.id)!;
    expect(s0.deadline).toBe(eatTime("2026-12-15", "23:59:59"));
    expect(s0.payoutKes).toBe(1723241.34);
    const s1 = st.confirmPayment(as(USERS.esther), trade.id, "HSB-000412");
    expect(s1.status).toBe("processing");
    const s2 = st.confirmRelease(as(USERS.samuel), trade.id, "REL-000412");
    expect(s2.status).toBe("settled");
    expect(acc(IDS.easb).balance).toBe(46518.26);
    expect(acc(IDS.nyeri).balance).toBe(13358.46);
    const r2 = store.get("receipts", receipt.id)!;
    expect(r2).toMatchObject({ status: "transferred", holderId: IDS.easb });
    expect(store.list("inventory").find((i) => i.lotId === "KD-0412")!).toMatchObject({ state: "released", ownerId: IDS.easb });

    // 10. Compliance: limit, refused order, halt and resume.
    const sale50 = trading.openSession(as(USERS.ops), "KDCM-COF-ARA-SPOT");
    expect(sale50.name).toBe("Sale 50");
    comp.setLimit(as(USERS.comp), IDS.easb, "max_order_value", 10000);
    const overLimit = trading.placeOrder(as(USERS.daniel), { listingId: listing("KD-0413").id, price: 295, bags: 64 });
    expect(overLimit).toMatchObject({ ok: false, reason: "Order value US$18,880 exceeds your limit of US$10,000." });
    trading.haltSession(as(USERS.comp), sale50.id);
    const halted = trading.placeOrder(as(USERS.amina), { listingId: listing("KD-0418").id, price: 305, bags: 18 });
    expect(halted).toMatchObject({ ok: false, reason: "Trading in Sale 50 is halted." });
    trading.resumeSession(as(USERS.ops), sale50.id);
    expect(trading.placeOrder(as(USERS.amina), { listingId: listing("KD-0418").id, price: 305, bags: 18 }).ok).toBe(true);

    // 11. Market data and traceability.
    const aa = marketData(store).grades.find((g) => g.grade === "AA")!;
    expect(aa.last).toBe(335);
    const steps = lotTimeline(store, "KD-0412").map((s) => s.action);
    const order = ["inventory.received", "inventory.in_certification", "certification.approved", "inventory.available", "receipt.issued", "listing.created", "listing.published", "trade.executed", "settlement.payment_confirmed", "settlement.release_confirmed", "receipt.transferred", "account.credited", "settlement.settled"];
    let at = -1;
    for (const a of order) {
      const i = steps.indexOf(a, at + 1);
      expect(i, `${a} after index ${at}`).toBeGreaterThan(at);
      at = i;
    }
    expect(steps[0]).toBe("lot.delivered");

    // 12. Kill switch refuses new orders.
    trading.setKillSwitch(as(USERS.ops), true);
    expect(trading.placeOrder(as(USERS.amina), { listingId: listing("KD-0413").id, price: 295, bags: 10 })).toMatchObject({ ok: false, reason: "Trading is stopped: the kill switch is on." });
  });
});
