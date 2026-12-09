// Builds the demo's starting state by running the real domain commands over four weeks
// of illustrative history. Output: seed/seed.json, which the reset button reloads.
import { addDays, eatTime } from "../src/domain/clock";
import { Ctx } from "../src/domain/context";
import { cents } from "../src/domain/money";
import { InMemoryStore, type Snapshot } from "../src/domain/store";
import type { Actor } from "../src/domain/types";
import * as cert from "../src/domain/commands/certify";
import * as listings from "../src/domain/commands/listings";
import * as settlement from "../src/domain/commands/settlement";
import * as trading from "../src/domain/commands/trading";
import * as wh from "../src/domain/commands/warehouse";
import { runSweeps } from "../src/domain/commands/compliance";
import * as cash from "../src/domain/commands/cash";
import { bankLine, DEFAULT_RECON } from "../src/domain/commands/recon";
import * as financing from "../src/domain/commands/financing";
import { baseSnapshot, DEMO_BALANCES, IDS, USERS, users } from "./base";

export const RESET_CLOCK = eatTime("2026-12-08", "09:00:00");

function actor(userId: string): Actor {
  const u = users.find((x) => x.id === userId)!;
  return { userId: u.id, participantId: u.participantId, role: u.role };
}

// Deterministic pseudo-random numbers so the seed is identical every build.
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function buildSeed(): Snapshot {
  const store = new InMemoryStore(baseSnapshot());
  const as = (userId: string) => new Ctx(store, actor(userId));
  const sys = () => Ctx.system(store);
  const setClock = (iso: string) => store.putConfig({ ...store.getConfig(), clock: iso });
  const deposit = (pid: string, amount: number, ref: string) => {
    const c = sys();
    const acc = c.find("accounts", (a) => a.participantId === pid)!;
    c.save("accounts", { ...acc, balance: cents(acc.balance + amount) }, "account.deposit", ref);
    c.save("accountEntries", { id: c.id("ae"), accountId: acc.id, at: c.now(), amount: cents(amount), type: "deposit", ref }, "account.entry");
  };

  /** Take a lot from delivery note to an available, receipted lot. */
  const prepareLot = (o: {
    lotId: string; depositor: string; depositorUser: string; grade: string; bags: number; region: string; factory: string;
    cup: number; notes: string; category?: string; optional?: { schemeId: string; results: Record<string, string> }[];
    at: string; moisture?: number; screen?: number; defects?: number; location: string; receipt?: boolean;
  }) => {
    setClock(o.at);
    wh.deliverLot(as(o.depositorUser), { lotId: o.lotId, categoryId: o.category ?? "cat-arabica", grade: o.grade, bags: o.bags, region: o.region, factory: o.factory, warehouseId: "wh-karibu" });
    setClock(addDays(o.at, 0.05));
    wh.recordIntake(as(USERS.samuel), { lotId: o.lotId, bags: o.bags, netKg: o.bags * 50 + Math.round(o.bags * 0.1), grade: o.grade, moisturePct: o.moisture ?? 10.9, location: o.location });
    wh.sendForCertification(as(USERS.samuel), o.lotId);
    setClock(addDays(o.at, 1));
    const certifier = as(USERS.joyce);
    for (const opt of o.optional ?? []) {
      const r = cert.recordCertification(certifier, { lotId: o.lotId, schemeId: opt.schemeId, results: opt.results, inspector: "Joyce M.", evidence: [{ name: `${opt.schemeId.replace("sch-", "")}-certificate.pdf`, ref: `evidence/${o.lotId}/${opt.schemeId}.pdf`, kind: "document" }] });
      cert.approveCertification(certifier, r.id);
    }
    const q = cert.recordCertification(certifier, {
      lotId: o.lotId,
      schemeId: "sch-kdcm-quality",
      results: { moisture_pct: o.moisture ?? 10.9, screen_size: o.screen ?? 17, defect_count: o.defects ?? 6, cup_score: o.cup, liquorer: "J. Mwangi", tasting_notes: o.notes },
      inspector: "Joyce M.",
      evidence: [{ name: "Cupping sheet", ref: `evidence/${o.lotId}/cupping-sheet.pdf`, kind: "document" }],
    });
    cert.approveCertification(certifier, q.id);
    if (o.receipt !== false) {
      setClock(addDays(o.at, 1.1));
      const n = o.lotId.replace("KD-", "");
      wh.issueReceipt(as(USERS.samuel), o.lotId, { ref: `WR-KE-2026-${n.padStart(6, "0")}`, registryRef: `REG-${n}-${o.at.slice(5, 7)}` });
    }
  };

  const list = (lotId: string, user: string, bags: number, reserve: number, at: string, validDays = 30) => {
    setClock(at);
    const l = listings.createListing(as(user), { lotId, contractId: "KDCM-COF-ARA-SPOT", bags, reservePrice: reserve, validUntil: addDays(at, validDays) });
    setClock(addDays(at, 0.02));
    return listings.publishListing(as(USERS.ops), l.id);
  };

  // ---- Fund the buyers for history (reset to demo targets at the end) ----
  setClock(eatTime("2026-08-03", "09:00:00"));
  deposit(IDS.easb, 400000, "Opening deposit");
  deposit(IDS.mombasa, 400000, "Opening deposit");
  deposit(IDS.tana, 30000, "Opening deposit");

  // ---- KD-0427: certified Sep 1, KDCM inspection expires Nov 30 ----
  prepareLot({
    lotId: "KD-0427", depositor: IDS.tumaini, depositorUser: USERS.david, grade: "C", bags: 30, region: "Kiambu", factory: "Tumaini Estate factory",
    cup: 82, notes: "Mild, nutty, low acidity", at: eatTime("2026-08-31", "09:00:00"), location: "Bay C-02",
    optional: [{ schemeId: "sch-organic", results: { certifying_body: "EcoCert East Africa (simulated)", transaction_certificate_number: "TC-ORG-55821", expiry_date: "2027-04-30" } }],
  });

  // ---- Four weekly sales of history: Tuesdays Nov 10, 17, 24 and Dec 1 ----
  const r = rng(2026);
  const BANDS: Record<string, [number, number]> = { AA: [300, 360], AB: [270, 310], PB: [290, 320], C: [240, 260] };
  const COOPS = [
    { id: IDS.kiriti, user: USERS.peter, region: "Kirinyaga", factory: "Kiriti factory" },
    { id: IDS.ngare, user: USERS.faith, region: "Meru", factory: "Ngare factory" },
    { id: IDS.tumaini, user: USERS.david, region: "Kiambu", factory: "Tumaini Estate factory" },
  ];
  const NOTES: Record<string, string> = { AA: "Blackcurrant, grapefruit, winey", AB: "Tomato, red berries, bright", PB: "Lemon, black tea, sweet", C: "Mild, nutty, low acidity" };
  const GRADES = ["AA", "AB", "AA", "PB", "AB", "C", "AA", "AB", "PB", "AA", "AB", "AA", "C", "AB", "AA", "PB", "AA", "AB", "AA"];
  const sales = ["2026-11-10", "2026-11-17", "2026-11-24", "2026-12-01"];
  let lotNo = 380;
  let g = 0;
  for (const [w, day] of sales.entries()) {
    const sale = eatTime(day, "09:00:00");
    const perSale = w === 3 ? 4 : 5; // the fifth trade of Dec 1 is KD-0421
    const lotsThisWeek: { lotId: string; grade: string; bags: number; reserve: number; cap: number }[] = [];
    for (let k = 0; k < perSale; k++) {
      const grade = GRADES[g++];
      const coop = COOPS[(lotNo + k) % COOPS.length];
      const lotId = `KD-0${lotNo++}`;
      const bags = 15 + Math.round(r() * 45);
      const [lo, hi] = BANDS[grade];
      const reserve = Math.round(lo + r() * (hi - lo) * 0.6);
      prepareLot({
        lotId, depositor: coop.id, depositorUser: coop.user, grade, bags, region: coop.region, factory: coop.factory,
        cup: 82 + Math.round(r() * 6), notes: NOTES[grade], at: addDays(sale, -7 + k * 0.01), location: `Bay A-${String(lotNo % 40).padStart(2, "0")}`,
        screen: grade === "AA" ? 18 : grade === "C" ? 14 : 16,
      });
      list(lotId, coop.user, bags, reserve, addDays(sale, -5 + k * 0.01), 20);
      lotsThisWeek.push({ lotId, grade, bags, reserve, cap: hi });
    }
    if (w === 3) {
      // KD-0421: Ngare AB, Fairtrade, traded to Mombasa Green on Dec 1.
      prepareLot({
        lotId: "KD-0421", depositor: IDS.ngare, depositorUser: USERS.faith, grade: "AB", bags: 52, region: "Meru", factory: "Ngare factory",
        cup: 84, notes: "Red currant, caramel, juicy", at: addDays(sale, -7), location: "Bay A-21", screen: 16,
        optional: [{ schemeId: "sch-fairtrade", results: { fairtrade_id: "FLO-30245", producer_organization: "Ngare Farmers' Cooperative", expiry_date: "2027-03-31" } }],
      });
      list("KD-0421", USERS.faith, 52, 280, addDays(sale, -5));
      lotsThisWeek.push({ lotId: "KD-0421", grade: "AB", bags: 52, reserve: 280, cap: 310 });
      // KD-0424: Tumaini PB bought by Tana Coffee Exporters, which never pays (D43). Its prompt
      // date is Tue Dec 8, so advancing the demo clock one working day declares Tana in default.
      prepareLot({
        lotId: "KD-0424", depositor: IDS.tumaini, depositorUser: USERS.david, grade: "PB", bags: 24, region: "Kiambu", factory: "Tumaini Estate factory",
        cup: 84, notes: "Lemon, black tea, sweet", at: addDays(sale, -7), location: "Bay A-24", screen: 15,
      });
      list("KD-0424", USERS.david, 24, 295, addDays(sale, -5));
    }

    setClock(sale);
    const session = trading.openSession(as(USERS.ops), "KDCM-COF-ARA-SPOT");
    setClock(addDays(sale, 0.04));
    for (const lot of lotsThisWeek) {
      const l = store.list("listings").find((x) => x.lotId === lot.lotId)!;
      const top = Math.min(lot.cap, lot.reserve + 4 + Math.round(r() * 22));
      const second = Math.max(lot.reserve, top - 1 - Math.round(r() * 6));
      const easbWins = lot.lotId === "KD-0421" ? false : r() > 0.5;
      trading.placeOrder(as(USERS.daniel), { listingId: l.id, price: easbWins ? top : second, bags: lot.bags });
      trading.placeOrder(as(USERS.amina), { listingId: l.id, price: easbWins ? second : top, bags: lot.bags });
    }
    if (w === 3) {
      const l = store.list("listings").find((x) => x.lotId === "KD-0424")!;
      trading.placeOrder(as(USERS.hassan), { listingId: l.id, price: 312, bags: 24 });
      trading.placeOrder(as(USERS.daniel), { listingId: l.id, price: 306, bags: 24 });
    }
    setClock(addDays(sale, 0.1));
    const { trades } = trading.closeSession(as(USERS.ops), session.id);
    setClock(addDays(sale, 1));
    for (const t of trades.filter((t) => t.buyerId !== IDS.tana)) {
      settlement.confirmPayment(as(USERS.esther), t.id, `HSB-${t.ref.slice(-6)}`);
      settlement.confirmRelease(as(USERS.samuel), t.id, `REL-${t.ref.slice(-6)}`);
    }
  }

  // ---- Current lots ----
  // KD-0413: Kiriti AB, Rainforest Alliance, published on contract v1 (DECISIONS D1, D22).
  prepareLot({
    lotId: "KD-0413", depositor: IDS.kiriti, depositorUser: USERS.peter, grade: "AB", bags: 64, region: "Kirinyaga", factory: "Kiriti factory",
    cup: 85, notes: "Blackcurrant, hibiscus, syrupy", at: eatTime("2026-12-02", "09:00:00"), location: "Bay B-03", screen: 16,
    optional: [{ schemeId: "sch-rainforest-alliance", results: { certificate_number: "RA-KE-0311-26", certificate_holder: "Kiriti Farmers' Cooperative", expiry_date: "2027-05-31" } }],
  });
  list("KD-0413", USERS.peter, 64, 290, eatTime("2026-12-04", "10:00:00"));
  // KD-0418: Kiriti PB, no optional schemes, published on v1.
  prepareLot({
    lotId: "KD-0418", depositor: IDS.kiriti, depositorUser: USERS.peter, grade: "PB", bags: 18, region: "Kirinyaga", factory: "Kiriti factory",
    cup: 86, notes: "Lemon, black tea, sweet", at: eatTime("2026-12-02", "11:00:00"), location: "Bay B-04", screen: 15,
  });
  list("KD-0418", USERS.peter, 18, 300, eatTime("2026-12-04", "10:30:00"));

  // KD-0430: Lake Basin Robusta, in certification with results partly recorded.
  setClock(eatTime("2026-12-04", "14:00:00"));
  wh.deliverLot(as(USERS.achieng), { lotId: "KD-0430", categoryId: "cat-robusta", grade: "Screen 15", bags: 25, region: "Western", factory: "Lake Basin pulpery", warehouseId: "wh-karibu" });
  setClock(eatTime("2026-12-04", "15:00:00"));
  wh.recordIntake(as(USERS.samuel), { lotId: "KD-0430", bags: 25, netKg: 1252, grade: "Screen 15", moisturePct: 11.6, location: "Bay D-01" });
  wh.sendForCertification(as(USERS.samuel), "KD-0430");
  setClock(eatTime("2026-12-07", "10:00:00"));
  cert.recordCertification(as(USERS.joyce), { lotId: "KD-0430", schemeId: "sch-kdcm-quality", results: { moisture_pct: 11.6, screen_size: 15, defect_count: 9 }, inspector: "Joyce M." });

  // D53: warehouse receipt financing.
  // KD-0431: Ngare AB, pledged to Kilele Agri Finance on Dec 4; the lender reported interest on Dec 7.
  prepareLot({
    lotId: "KD-0431", depositor: IDS.ngare, depositorUser: USERS.faith, grade: "AB", bags: 60, region: "Meru", factory: "Ngare factory",
    cup: 85, notes: "Tomato, red berries, bright", at: eatTime("2026-12-02", "09:30:00"), location: "Bay B-09",
  });
  setClock(eatTime("2026-12-04", "11:00:00"));
  const pl = financing.requestPledge(as(USERS.faith), { receiptId: store.list("receipts").find((r) => r.lotId === "KD-0431")!.id, lenderId: IDS.kilele, principal: 9000, maturity: "2027-03-31", consent: true });
  setClock(eatTime("2026-12-04", "15:00:00"));
  financing.approvePledge(as(USERS.wanjiru), pl.id, { termsRef: "KAF/WRF/2026/0147" });
  setClock(eatTime("2026-12-07", "09:00:00"));
  financing.reportClaim(as(USERS.wanjiru), pl.id, 9060);
  // KD-0432: Tumaini AA, receipted Dec 4 and free: David pledges it live in the demo.
  prepareLot({
    lotId: "KD-0432", depositor: IDS.tumaini, depositorUser: USERS.david, grade: "AA", bags: 40, region: "Kiambu", factory: "Tumaini Estate factory",
    cup: 86, notes: "Blackcurrant, grapefruit, winey", at: eatTime("2026-12-03", "09:30:00"), location: "Bay C-05",
  });

  // KD-0412: the hero lot. Delivery note from Nyeri (not yet approved), recorded by the system on its behalf.
  setClock(eatTime("2026-12-07", "15:00:00"));
  const sysCtx = new Ctx(store, actor(USERS.grace), true);
  wh.deliverLot(sysCtx, { lotId: "KD-0412", categoryId: "cat-arabica", grade: "AA", bags: 40, region: "Nyeri", factory: "Gikanda factory", warehouseId: "wh-karibu" });

  // ---- Reset-time state: Sale 49 open, seeded self-trade alert, demo balances ----
  setClock(eatTime("2026-12-08", "08:30:00"));
  trading.openSession(as(USERS.ops), "KDCM-COF-ARA-SPOT");
  setClock(eatTime("2026-12-08", "08:40:00"));
  const kd0418 = store.list("listings").find((x) => x.lotId === "KD-0418" && x.status === "published")!;
  trading.placeOrder(as(USERS.brian), { listingId: kd0418.id, price: 305, bags: 18, clientId: IDS.kiriti });

  setClock(eatTime("2026-12-08", "08:50:00"));
  for (const [pid, target] of Object.entries(DEMO_BALANCES)) {
    const acc = store.list("accounts").find((a) => a.participantId === pid)!;
    if (acc.held !== 0) throw new Error(`Seed left funds held for ${pid}`);
    const diff = cents(target - acc.balance);
    if (diff !== 0) deposit(pid, diff, diff > 0 ? "Demo top-up" : "Demo balance adjustment");
  }

  // D52: the bank statement feed starts here. Everything before it was reconciled and signed off
  // (the run for Dec 7 below); from now on each working day closes with a run at 17:00.
  const feedStart = store.getConfig().clock;
  const ledgerTotal = cents(store.list("accounts").reduce((t, a) => t + a.balance, 0));
  for (const l of store.list("statementLines")) store.put("statementLines", { ...l, status: "matched", matchedTo: l.reference, matchNote: "Reconciled before the demo" });
  store.putConfig({ ...store.getConfig(), recon: { ...DEFAULT_RECON, bankOpening: ledgerTotal, bankOpeningAt: feedStart, levyRemittedThrough: "2026-11-30" } });
  const prevAt = eatTime("2026-12-07", "17:00:00");
  store.put("reconRuns", {
    id: "rr_0", ref: "RC-2026-000000", runDate: "2026-12-07", at: prevAt, trigger: "scheduled", startedBy: "system",
    linesConsidered: store.list("statementLines").length, matched: store.list("statementLines").length, matchedWithinTolerance: 0, autoCredited: 0,
    newExceptions: 0, openExceptions: 0, ledgerTotal, bankTotal: ledgerTotal,
    checks: [
      { code: "client_funds", label: "Client funds: members' balances against the segregated account", ok: true, items: 0, detail: "Ledger and bank agree" },
      { code: "cash", label: "Cash movements: bank statement lines against the ledger", ok: true, items: 0, detail: "All lines matched" },
      { code: "settlement", label: "Settlement: payment and delivery obligations", ok: true, items: 0, detail: "No breaks" },
      { code: "receipts", label: "Receipts and stock: registry against warehouse inventory", ok: true, items: 0, detail: "No breaks" },
      { code: "fees", label: "Fees and levies: calculated against collected and remitted", ok: true, items: 0, detail: "Levy remitted through Nov 30" },
    ],
    status: "signed_off", signedOffBy: USERS.fin, signedOffAt: eatTime("2026-12-08", "08:15:00"),
  });
  // Three breaks for today's run to find (illustrative):
  // a transfer quoting a mistyped member ID,
  setClock(eatTime("2026-12-08", "08:52:00"));
  cash.notifyDeposit(as(USERS.amina), { amount: 4800, reference: "KDCM-TM-02" });
  // the bank posting a fee sweep a second time,
  setClock(eatTime("2026-12-08", "08:55:00"));
  const sweep = store.list("statementLines").filter((l) => l.source === "fee_sweep").at(-1)!;
  bankLine(sys(), { bankRef: sweep.bankRef, amount: sweep.amount, reference: sweep.reference, narrative: `${sweep.narrative} (posted again)`, source: "other" });
  // and the receipt registry still showing a receipt for stock already released to a buyer.
  const released = store.list("inventory").find((i) => i.lotId === "KD-0381" && i.state === "released")!;
  const orig = store.list("receipts").find((r) => r.inventoryId === released.id)!;
  store.put("receipts", { ...orig, id: "wr_ghost", ref: `${orig.ref}-R`, registryRef: `${orig.registryRef}/R`, status: "issued", holderId: orig.holderId, encumbrance: null, history: [{ status: "issued", at: eatTime("2026-12-08", "08:56:00"), by: "system", note: "Registry sync (illustrative break)" }] });

  setClock(RESET_CLOCK);
  runSweeps(sys()); // KD-0427's inspection expires (Nov 30)
  sys().audit("demo.reset_point", "config", "clock", "Demo starts here");
  return store.snapshot();
}
