// D48: a new commodity brought to market through configuration only, then traded end to end.
import { describe, expect, it } from "vitest";
import { addDays } from "../src/domain/clock";
import * as catalogue from "../src/domain/commands/catalogue";
import * as cert from "../src/domain/commands/certify";
import * as contracts from "../src/domain/commands/contracts";
import * as listings from "../src/domain/commands/listings";
import * as st from "../src/domain/commands/settlement";
import * as trading from "../src/domain/commands/trading";
import * as wh from "../src/domain/commands/warehouse";
import { marketBoard } from "../src/domain/board";
import { MAIZE_SAMPLE } from "../src/domain/samples";
import { fresh, IDS, USERS } from "./helpers";

const MAIZE = "KDCM-MAI-MZW-SPOT";

function onboard(f: ReturnType<typeof fresh>) {
  const r = catalogue.onboardCommodity(f.as(USERS.ops), structuredClone(MAIZE_SAMPLE));
  return r;
}

describe("Adding a commodity through configuration (D48)", () => {
  it("creates the commodity, category, parameters, scheme and a draft contract in one step", () => {
    const f = fresh();
    const { commodity, category, contract } = onboard(f);
    expect(commodity).toMatchObject({ name: "Maize", code: "MAI", unit: "90 kg bag", kgPerUnit: 90 });
    expect(category).toMatchObject({ code: "MZW", grades: [{ code: "Grade 1" }, { code: "Grade 2" }, { code: "Grade 3" }] });
    expect(f.store.list("qualityParameters").filter((p) => p.categoryIds.includes(category.id))).toHaveLength(4);
    expect(contract).toMatchObject({ contractId: MAIZE, version: 1, status: "draft", priceUnit: "US$ per 90 kg bag", settlementDays: 3 });
    const scheme = f.store.get("schemes", contract.requiredSchemeIds[0])!;
    expect(scheme.fields.map((x) => x.key)).toEqual(["moisture_pct", "foreign_matter_pct", "broken_grain_pct", "aflatoxin_ppb", "grader", "notes"]);
    // Not on the board or open for trading until the CMA approves the contract.
    expect(marketBoard(f.store).some((r) => r.symbol.startsWith("MZW"))).toBe(false);
  });

  it("refuses a duplicate, a bad code, and a non-admin", () => {
    const f = fresh();
    expect(() => catalogue.onboardCommodity(f.as(USERS.daniel), structuredClone(MAIZE_SAMPLE))).toThrow(/role cannot do this/);
    expect(() => catalogue.onboardCommodity(f.as(USERS.ops), { ...structuredClone(MAIZE_SAMPLE), commodity: { ...MAIZE_SAMPLE.commodity, code: "maize1" } })).toThrow("2 to 4 capital letters");
    onboard(f);
    expect(() => onboard(f)).toThrow("already configured");
  });

  it("opens for trading on CMA approval, then trades and settles like coffee", () => {
    const f = fresh();
    const { as, store } = f;
    const { category, contract } = onboard(f);
    contracts.submitContract(as(USERS.ops), contract.id, "CMA-SBX-2026-0199");
    contracts.approveContract(as(USERS.ops), contract.id);
    expect(store.getConfig().sandbox.openContractIds).toContain(MAIZE);
    expect(marketBoard(store).filter((r) => r.symbol.startsWith("MZW-")).map((r) => r.symbol)).toEqual(["MZW-G1-NBO", "MZW-G2-NBO", "MZW-G3-NBO"]);

    // A cooperative delivers maize; the warehouse applies maize's own moisture range (13.5%, not coffee's 12.5%).
    wh.deliverLot(as(USERS.achieng), { lotId: "KD-0500", categoryId: category.id, grade: "Grade 1", bags: 200, region: "Trans Nzoia", factory: "Kitale collection centre", warehouseId: "wh-karibu" });
    expect(() => wh.recordIntake(as(USERS.samuel), { lotId: "KD-0500", bags: 200, netKg: 18000, grade: "Grade 1", moisturePct: 14.2, location: "Bay M-01" })).toThrow("outside the allowed range 0–13.5%");
    wh.recordIntake(as(USERS.samuel), { lotId: "KD-0500", bags: 200, netKg: 18000, grade: "Grade 1", moisturePct: 13, location: "Bay M-01" });
    wh.sendForCertification(as(USERS.samuel), "KD-0500");

    // Grading is validated against maize's ranges: aflatoxin above 10 ppb is refused.
    const schemeId = contract.requiredSchemeIds[0];
    const results = { moisture_pct: 13, foreign_matter_pct: 0.4, broken_grain_pct: 3, aflatoxin_ppb: 14, grader: "P. Wekesa" };
    expect(() => cert.recordCertification(as(USERS.joyce), { lotId: "KD-0500", schemeId, results, inspector: "Joyce M." })).toThrow(/Total aflatoxin .* outside the allowed range/);
    const rec = cert.recordCertification(as(USERS.joyce), { lotId: "KD-0500", schemeId, results: { ...results, aflatoxin_ppb: 4 }, inspector: "Joyce M." });
    cert.approveCertification(as(USERS.joyce), rec.id);
    wh.issueReceipt(as(USERS.samuel), "KD-0500", { ref: "WR-KE-2026-000500", registryRef: "REG-0500" });

    // List, trade continuously, settle in T+3.
    const l = listings.createListing(as(USERS.achieng), { lotId: "KD-0500", contractId: MAIZE, bags: 200, reservePrice: 32, validUntil: addDays(store.getConfig().clock, 7) });
    listings.publishListing(as(USERS.ops), l.id);
    trading.openSession(as(USERS.ops), MAIZE);
    const r = trading.placeOrder(as(USERS.daniel), { listingId: l.id, price: 32.5, bags: 100 });
    expect(r.ok).toBe(true);
    const t = r.ok ? r.trades[0] : undefined!;
    expect(t).toMatchObject({ price: 32.5, bags: 100, grade: "Grade 1", buyerId: IDS.easb });
    st.confirmPayment(as(USERS.esther), t.id, "HSB-500");
    expect(st.confirmRelease(as(USERS.samuel), t.id, "REL-500").status).toBe("settled");
    expect(marketBoard(store).find((x) => x.symbol === "MZW-G1-NBO")).toMatchObject({ last: 32.5, trades: 1 });
  });
});
