// Server-side application service: one store, the adapters, and the command dispatcher.
// Screens never contain business rules; they send commands here.
import "server-only";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { mockAdapters, type Adapters } from "../adapters";
import { Ctx } from "../domain/context";
import { DomainError } from "../domain/errors";
import type { Snapshot } from "../domain/store";
import type { Actor, User } from "../domain/types";
import * as cash from "../domain/commands/cash";
import * as catalogue from "../domain/commands/catalogue";
import * as certify from "../domain/commands/certify";
import * as compliance from "../domain/commands/compliance";
import * as contracts from "../domain/commands/contracts";
import * as sale from "../domain/commands/sale";
import * as notifications from "../domain/commands/notifications";
import * as recon from "../domain/commands/recon";
import * as financing from "../domain/commands/financing";
import * as listings from "../domain/commands/listings";
import * as participants from "../domain/commands/participants";
import * as settlement from "../domain/commands/settlement";
import * as trading from "../domain/commands/trading";
import * as warehouse from "../domain/commands/warehouse";
import { SqliteStore } from "./sqliteStore";

import seedJson from "../../seed/seed.json";

// Where the SQLite file lives. Locally: data/ in the project. On hosts whose project folder is
// read-only (Vercel and other serverless platforms), the system temp folder. KDCM_DATA_DIR overrides.
const DATA_DIR = process.env.KDCM_DATA_DIR ?? (process.env.VERCEL ? path.join(os.tmpdir(), "kdcm") : path.join(process.cwd(), "data"));
const DB_PATH = path.join(DATA_DIR, "kdcm.db");

type G = typeof globalThis & { __kdcm?: { store: SqliteStore; adapters: Adapters } };
const g = globalThis as G;

// The seed is bundled into the server code, so no host has to ship seed/seed.json as a file.
function loadSeed(): Snapshot {
  return structuredClone(seedJson) as unknown as Snapshot;
}

export function market() {
  if (!g.__kdcm) {
    mkdirSync(DATA_DIR, { recursive: true });
    const delay = Number(process.env.KDCM_ADAPTER_DELAY_MS ?? 600);
    g.__kdcm = { store: SqliteStore.open(DB_PATH, loadSeed), adapters: mockAdapters(delay) };
  }
  return g.__kdcm;
}

export function store() {
  return market().store;
}

/** One-click reset: discard the database and reload the seed (well under 5 seconds). */
export function resetDemo() {
  if (g.__kdcm) g.__kdcm.store.close();
  g.__kdcm = undefined;
  for (const f of [DB_PATH, DB_PATH + "-wal", DB_PATH + "-shm"]) if (existsSync(f)) rmSync(f);
  const s = store();
  Ctx.system(s).audit("demo.reset", "config", "demo", "Demo reset to the seed state");
}

export function userById(id: string | undefined): User | undefined {
  return id ? store().get("users", id) : undefined;
}

export function actorFor(user: User): Actor {
  return { userId: user.id, participantId: user.participantId, role: user.role };
}

type Args = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Handler = (ctx: Ctx, a: Args, ad: Adapters) => Promise<unknown> | unknown;

/**
 * Commands. Adapter calls (async, simulated) happen first; the domain change then runs
 * synchronously inside one transaction.
 */
const COMMANDS: Record<string, Handler> = {
  "participant.approve": (c, a) => participants.approveParticipant(c, a.id),
  "participant.reject": (c, a) => participants.rejectParticipant(c, a.id, a.reason),
  "participant.suspend": (c, a) => participants.suspendParticipant(c, a.id, a.reason),
  "participant.reinstate": (c, a) => participants.reinstateParticipant(c, a.id),
  "participant.kyc": async (c, a, ad) => {
    c.authorize("participant.approve");
    const p = c.get("participants", a.id, "Participant");
    const r = await ad.identity.check(p);
    return () => participants.recordKyc(c, p.id, r.result, r.ref);
  },

  "scheme.create": (c, a) => catalogue.createScheme(c, a as catalogue.SchemeInput),
  "category.setGrades": (c, a) => catalogue.setCategoryGrades(c, a.categoryId, a.grades),
  "qualityParameter.add": (c, a) => catalogue.addQualityParameter(c, a as never),
  "commodity.onboard": (c, a) => catalogue.onboardCommodity(c, a as unknown as catalogue.OnboardInput),

  "lot.deliver": (c, a) => warehouse.deliverLot(c, a as warehouse.DeliverInput),
  "inventory.intake": async (c, a, ad) => {
    await ad.warehouse.intake(a.lotId, Number(a.bags));
    return () => warehouse.recordIntake(c, { ...a, bags: Number(a.bags), netKg: Number(a.netKg), moisturePct: Number(a.moisturePct) } as warehouse.IntakeInput);
  },
  "inventory.sendForCertification": (c, a) => warehouse.sendForCertification(c, a.lotId),
  "receipt.issue": async (c, a, ad) => {
    c.authorize("receipt.issue");
    const refs = await ad.registry.issue(a.lotId);
    return () => warehouse.issueReceipt(c, a.lotId, refs);
  },
  "receipt.cancel": (c, a) => warehouse.cancelReceipt(c, a.id, a.reason),

  "certification.record": (c, a) => certify.recordCertification(c, a as certify.RecordInput),
  "certification.approve": (c, a) => certify.approveCertification(c, a.id),
  "certification.reject": (c, a) => certify.rejectCertification(c, a.id, a.reason),
  "certification.requestInfo": (c, a) => certify.requestMoreInformation(c, a.id, a.note),
  "certification.resubmit": (c, a) => certify.resubmitCertification(c, a.id, a.results ?? {}),
  "certification.addEvidence": (c, a) => certify.addEvidence(c, a.id, a.evidence),

  "contract.edit": (c, a) => contracts.editContract(c, a.contractId, a.changes),
  "contract.submit": async (c, a, ad) => {
    c.authorize("contract.submit");
    const spec = c.get("contracts", a.id, "Contract");
    const { ref } = await ad.regulator.submitContract(spec.contractId, spec.version);
    return () => contracts.submitContract(c, a.id, ref);
  },
  "contract.approve": async (c, a, ad) => {
    c.authorize("contract.approve");
    const spec = c.get("contracts", a.id, "Contract");
    const d = await ad.regulator.decide(spec.regulatorRef ?? "");
    return () => (d.approved ? contracts.approveContract(c, a.id) : contracts.returnContract(c, a.id, "Returned by CMA (simulated)"));
  },

  "listing.create": (c, a) => listings.createListing(c, { ...a, bags: Number(a.bags), reservePrice: Number(a.reservePrice) } as listings.CreateListingInput),
  "listing.publish": (c, a) => listings.publishListing(c, a.id),
  "listing.decline": (c, a) => listings.declineListing(c, a.id, a.reason),
  "listing.withdraw": (c, a) => listings.withdrawListing(c, a.id, a.reason),
  "listing.setReserve": (c, a) => sale.setReserve(c, a.id, Number(a.reservePrice)),
  "sale.acceptBestBid": (c, a) => sale.acceptBestBid(c, a.id),
  "sale.declineBestBid": (c, a) => sale.declineBestBid(c, a.id),
  "notifications.markRead": (c, a) => notifications.markRead(c, a.id),
  "notifications.setPreference": (c, a) => notifications.setPreference(c, { event: a.event, channel: a.channel, on: a.on === undefined ? undefined : a.on === true || a.on === "true", lang: a.lang }),
  "notifications.configureEvent": (c, a) => notifications.configureEvent(c, a.code, a.changes),
  "notifications.retry": (c) => notifications.retryNow(c),

  "order.place": (c, a) => trading.placeOrder(c, { listingId: a.listingId, price: Number(a.price), bags: Number(a.bags), clientId: a.clientId || undefined }),
  "order.cancel": (c, a) => trading.cancelOrder(c, a.id),
  "broker.acknowledge": (c, a) => trading.acknowledgeRiskDisclosure(c, a.brokerId, a.clientId),

  "session.open": (c, a) => trading.openSession(c, a.contractId),
  "session.close": (c, a) => trading.closeSession(c, a.id),
  "session.halt": (c, a) => trading.haltSession(c, a.id),
  "session.resume": (c, a) => trading.resumeSession(c, a.id),
  "market.killSwitch": (c, a) => trading.setKillSwitch(c, !!a.on),

  "settlement.confirmPayment": async (c, a, ad) => {
    c.authorize("settlement.confirmPayment");
    const t = c.get("trades", a.tradeId, "Trade");
    const { bankRef } = await ad.bank.confirmPayment(t);
    return () => settlement.confirmPayment(c, t.id, bankRef);
  },
  "settlement.confirmRelease": async (c, a, ad) => {
    c.authorize("delivery.confirmRelease");
    const t = c.get("trades", a.tradeId, "Trade");
    const { releaseRef } = await ad.warehouse.release(t.ref, t.bags);
    return () => settlement.confirmRelease(c, t.id, releaseRef);
  },
  "settlement.dispute": (c, a) => settlement.raiseDispute(c, a.tradeId, a.note),
  "settlement.resolve": (c, a) => settlement.resolveDispute(c, a.tradeId, a.outcome, a.note),
  "recon.run": (c) => recon.runReconciliation(c, "on_demand"),
  "recon.propose": (c, a) => recon.proposeFix(c, a.id, { action: a.action, accountId: a.accountId || undefined, amount: a.amount === undefined || a.amount === "" ? undefined : Number(a.amount), reason: a.reason }),
  "recon.approve": (c, a) => recon.approveFix(c, a.id),
  "recon.reject": (c, a) => recon.rejectFix(c, a.id, a.reason),
  "recon.signOff": (c, a) => recon.signOff(c, a.id),
  "pledge.request": (c, a) => financing.requestPledge(c, { receiptId: a.receiptId, lenderId: a.lenderId, principal: Number(a.principal), maturity: a.maturity, consent: a.consent === true || a.consent === "yes" || a.consent === "on" }),
  "pledge.withdraw": (c, a) => financing.withdrawPledge(c, a.id),
  "pledge.approve": (c, a) => financing.approvePledge(c, a.id, { termsRef: a.termsRef, principal: a.principal === undefined || a.principal === "" ? undefined : Number(a.principal) }),
  "pledge.decline": (c, a) => financing.declinePledge(c, a.id, a.reason),
  "pledge.reportClaim": (c, a) => financing.reportClaim(c, a.id, Number(a.amount)),
  "pledge.consentSale": (c, a) => financing.consentSale(c, a.id),
  "pledge.confirmRepayment": (c, a) => financing.confirmRepayment(c, a.id),
  "receipt.check": (c, a) => financing.checkReceipt(c, a.ref),
  "financing.configure": (c, a) => financing.configureFinancing(c, a),
  "financing.setPrice": (c, a) => financing.setCollateralPrice(c, a.grade, a.price),
  "financing.revalue": (c) => financing.revalueNow(c),


  "funds.notifyDeposit": (c, a) => cash.notifyDeposit(c, { amount: Number(a.amount), clientId: a.clientId || undefined, reference: a.reference || undefined }),
  "funds.creditDeposit": (c, a) => cash.creditDeposit(c, a.id),
  "funds.requestWithdrawal": (c, a) => cash.requestWithdrawal(c, { amount: a.amount === undefined || a.amount === "" ? undefined : Number(a.amount), all: !!a.all, bankAccountId: a.bankAccountId }),
  "funds.confirmWithdrawal": (c, a) => cash.confirmWithdrawal(c, { id: a.id, code: a.code }),
  "funds.cancelWithdrawal": (c, a) => cash.cancelWithdrawal(c, a.id),

  "limits.set": (c, a) => compliance.setLimit(c, a.participantId, a.type, a.value === "" || a.value === null ? null : Number(a.value)),
  "alert.review": (c, a) => compliance.reviewAlert(c, a.id, a.outcome),
  "sandbox.update": (c, a) => compliance.updateSandbox(c, a.changes),
  "clock.advance": (c) => compliance.advanceClock(c),
};

export type CommandResult = { ok: true; result: unknown } | { ok: false; error: string; code: string; problems?: string[] };

export async function runCommand(user: User, name: string, args: Args): Promise<CommandResult> {
  const { store: s, adapters } = market();
  const handler = COMMANDS[name];
  if (!handler) return { ok: false, error: `Unknown command ${name}.`, code: "unknown" };
  const ctx = new Ctx(s, actorFor(user));
  try {
    // Sync handlers run inside one transaction. Adapter handlers return a promise of a thunk:
    // the simulated external call completes first, then the thunk runs in a transaction.
    const isAsync = handler.constructor.name === "AsyncFunction";
    const result: unknown = isAsync
      ? s.transaction((await handler(ctx, args ?? {}, adapters)) as () => unknown)
      : s.transaction(() => handler(ctx, args ?? {}, adapters));
    // Order refusals come back as a result (the rejected order is kept); surface them as errors too.
    if (result && typeof result === "object" && "ok" in result && (result as { ok: boolean }).ok === false) {
      const r = result as unknown as { reason: string };
      return { ok: false, error: r.reason, code: "order_refused" };
    }
    return { ok: true, result };
  } catch (e) {
    if (e instanceof DomainError) {
      ctx.audit("refused", name, String(args?.id ?? args?.lotId ?? args?.listingId ?? args?.tradeId ?? "-"), e.message, { code: e.code, args });
      return { ok: false, error: e.message, code: e.code, problems: e.details?.problems as string[] | undefined };
    }
    console.error(e);
    return { ok: false, error: "Something went wrong on the server. The action was not applied.", code: "server_error" };
  }
}
