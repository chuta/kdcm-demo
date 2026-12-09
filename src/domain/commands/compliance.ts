// Risk limits, alert review, sandbox controls and the demo clock (M9, Sandbox controls).
import { addDays, nextWorkingDay } from "../clock";
import { Ctx } from "../context";
import { revaluePledges } from "./financing";
import { cutOffsBetween, runReconciliation } from "./recon";
import { refuse } from "../errors";
import type { LimitType, SandboxConfig, SurveillanceAlert, TradingLimit } from "../types";
import { expireCertifications } from "./certify";
import { expireListings } from "./listings";
import { lapseSellerDecisions } from "./sale";
import { retryFailed } from "../notify";
import { failOverdueSettlements } from "./settlement";

export function setLimit(ctx: Ctx, participantId: string, type: LimitType, value: number | null, commodityId?: string): TradingLimit | null {
  ctx.authorize("limits.set");
  ctx.participant(participantId);
  const existing = ctx.find("limits", (l) => l.participantId === participantId && l.type === type && l.commodityId === commodityId);
  if (value === null) {
    // Limits are records; "removing" one sets it to an unlimited sentinel so history stays in the audit log.
    if (existing) ctx.save("limits", { ...existing, value: Number.MAX_SAFE_INTEGER }, "limit.removed");
    return null;
  }
  if (!(value > 0)) refuse("invalid", "A limit must be more than zero.");
  return ctx.save("limits", { id: existing?.id ?? ctx.id("lim"), participantId, type, value, commodityId }, "limit.set", `${type} = ${value}`);
}

export function reviewAlert(ctx: Ctx, alertId: string, outcome: string): SurveillanceAlert {
  ctx.authorize("alerts.review");
  if (!outcome?.trim()) refuse("invalid", "Record the investigation outcome.");
  const a = ctx.get("alerts", alertId, "Alert");
  if (a.status === "closed") refuse("invalid", "This alert is already closed.");
  return ctx.save("alerts", { ...a, status: "closed", outcome }, "alert.reviewed", outcome);
}

export function updateSandbox(ctx: Ctx, changes: Partial<Omit<SandboxConfig, "killSwitch">>): SandboxConfig {
  ctx.authorize("sandbox.configure");
  const cfg = ctx.config;
  const next = { ...cfg.sandbox, ...changes };
  for (const k of ["maxTransactionUsd", "aggregateCapUsd", "maxActiveParticipants", "maxActiveListings"] as const) {
    if (!(next[k] > 0)) refuse("invalid", `${k} must be more than zero.`);
  }
  ctx.store.putConfig({ ...cfg, sandbox: next });
  ctx.audit("sandbox.updated", "config", "sandbox", undefined, { before: cfg.sandbox, after: next });
  return next;
}

/** D51: warn depositors and warehouses once, 14 days before an approved certification expires. */
export function warnExpiringCertifications(ctx: Ctx): number {
  const soon = addDays(ctx.now(), 14);
  const warned = new Set(ctx.store.listAudit().filter((e) => e.action === "certification.expiring").map((e) => e.entityId));
  let n = 0;
  for (const c of ctx.filter("certifications", (c) => c.status === "approved" && !!c.expiresAt && c.expiresAt > ctx.now() && c.expiresAt <= soon && !warned.has(c.id))) {
    ctx.audit("certification.expiring", "certifications", c.id, `Expires on ${c.expiresAt!.slice(0, 10)}`, c);
    n++;
  }
  return n;
}

/** Run the time-driven rules: expiries and settlement deadlines. */
export function runSweeps(ctx: Ctx) {
  return {
    certificationsExpired: expireCertifications(ctx).length,
    listingsExpired: expireListings(ctx).length,
    settlementsFailed: failOverdueSettlements(ctx).length,
    sellerDecisionsLapsed: lapseSellerDecisions(ctx).length,
    certificationsExpiringSoon: warnExpiringCertifications(ctx),
    notificationsRetried: retryFailed(ctx.store, ctx.now()).retried,
    pledgesRevalued: revaluePledges(ctx),
  };
}

/** Admin's demo clock: move to the next working day (or a given time) and run the sweeps. */
export function advanceClock(ctx: Ctx, to?: string) {
  ctx.authorize("clock.advance");
  const cfg = ctx.config;
  const next = to ?? nextWorkingDay(cfg.clock, cfg.holidays);
  if (next <= cfg.clock) refuse("invalid", "The demo clock can only move forward.");
  // D52: every working day's cut-off passed on the way runs the reconciliation, as the system.
  const runs: string[] = [];
  for (const at of cutOffsBetween(ctx, cfg.clock, next)) {
    ctx.store.putConfig({ ...ctx.config, clock: at });
    runs.push(runReconciliation(Ctx.system(ctx.store), "scheduled").ref);
  }
  ctx.store.putConfig({ ...ctx.config, clock: next });
  ctx.audit("clock.advanced", "config", "clock", undefined, { from: cfg.clock, to: next });
  return { clock: next, reconciliationRuns: runs, ...runSweeps(ctx) };
}
