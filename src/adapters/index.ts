// Integration adapters (PRD "Integration adapters"). Each external system is an interface;
// the demo uses the mock implementations below, and every screen they drive shows a
// "Simulated" badge. A real integration would replace a mock without touching src/domain.
import type { StatementLine } from "../domain/queries";
import type { AccountEntry, KycResult, Participant, Trade } from "../domain/types";

export interface ReceiptRegistryAdapter {
  issue(lotId: string): Promise<{ ref: string; registryRef: string }>;
  transfer(ref: string, toHolderName: string): Promise<{ registryRef: string }>;
}

export interface WarehouseSystemAdapter {
  intake(lotId: string, bags: number): Promise<{ wmsRef: string }>;
  release(tradeRef: string, bags: number): Promise<{ releaseRef: string }>;
}

export interface CertificationAdapter {
  verify(schemeName: string, certificateNumber: string): Promise<{ valid: boolean; checkedRef: string }>;
}

export interface SettlementBankAdapter {
  confirmPayment(trade: Trade): Promise<{ bankRef: string }>;
  statement(entries: AccountEntry[], date: string): Promise<StatementLine[]>;
}

export interface IdentityAdapter {
  check(p: Pick<Participant, "name" | "regNo">): Promise<{ result: KycResult; ref: string }>;
}

export interface RegulatorReportingAdapter {
  submitContract(contractId: string, version: number): Promise<{ ref: string }>;
  decide(ref: string): Promise<{ approved: boolean }>;
}

export interface Adapters {
  registry: ReceiptRegistryAdapter;
  warehouse: WarehouseSystemAdapter;
  certification: CertificationAdapter;
  bank: SettlementBankAdapter;
  identity: IdentityAdapter;
  regulator: RegulatorReportingAdapter;
}

/** Which UI elements are adapter-driven, for the "Simulated" badge. */
export const SIMULATED = {
  registry: "Central warehouse receipt registry",
  warehouse: "Warehouse management system",
  certification: "Certification body and lab systems",
  bank: "Settlement bank and payment rails",
  identity: "Identity and company-registry checks",
  regulator: "CMA approval and reporting",
} as const;

// ---------- Mocks ----------

const wait = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
let counter = 0;
const next = () => String(++counter).padStart(6, "0");

export function mockAdapters(delayMs = 600): Adapters {
  return {
    registry: {
      async issue(lotId) {
        await wait(delayMs);
        const n = lotId.replace(/\D/g, "").padStart(6, "0");
        return { ref: `WR-KE-2026-${n}`, registryRef: `CWRS-${n}-${next()}` };
      },
      async transfer(ref) {
        await wait(delayMs);
        return { registryRef: `CWRS-TX-${ref.slice(-6)}-${next()}` };
      },
    },
    warehouse: {
      async intake(lotId) {
        await wait(delayMs);
        return { wmsRef: `WMS-IN-${lotId}` };
      },
      async release(tradeRef) {
        await wait(delayMs);
        return { releaseRef: `REL-${tradeRef.slice(-6)}` };
      },
    },
    certification: {
      async verify(_scheme, certificateNumber) {
        await wait(delayMs);
        return { valid: !/^X/i.test(certificateNumber), checkedRef: `CV-${next()}` };
      },
    },
    bank: {
      async confirmPayment(trade) {
        await wait(delayMs);
        return { bankRef: `HSB-${trade.ref.slice(-6)}` };
      },
      async statement(entries, date) {
        await wait(delayMs);
        // The bank's view mirrors the ledger, plus one unexplained credit so the exceptions list has content.
        const lines = entries.filter((e) => e.type !== "opening").map((e) => ({ accountId: e.accountId, amount: e.amount, ref: e.ref, at: e.at }));
        return [...lines, { accountId: "acc-mombasa", amount: 250, ref: `UNMATCHED-${date}`, at: `${date}T07:00:00.000Z` }];
      },
    },
    identity: {
      async check(p) {
        await wait(delayMs);
        const result: KycResult = /sunrise/i.test(p.name) ? "refer" : "pass";
        return { result, ref: `KYC-${next()}` };
      },
    },
    regulator: {
      async submitContract(contractId, version) {
        await wait(delayMs);
        return { ref: `CMA-SBX-2026-${contractId.slice(-8, -5)}${version}${next().slice(-2)}` };
      },
      async decide() {
        await wait(delayMs);
        return { approved: true };
      },
    },
  };
}
