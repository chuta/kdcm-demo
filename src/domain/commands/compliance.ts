// Risk limits, alert review, sandbox controls and the demo clock (M9, Sandbox controls).
import { nextWorkingDay } from "../clock";
import type { Ctx } from "../context";
import { refuse } from "../errors";
import type { LimitType, SandboxConfig, SurveillanceAlert, TradingLimit } from "../types";
import { expireCertifications } from "./certify";
import { expireListings } from "./listings";
import { lapseSellerDecisions } from "./sale";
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

/** Run the time-driven rules: expiries and settlement deadlines. */
export function runSweeps(ctx: Ctx) {
  return {
    certificationsExpired: expireCertifications(ctx).length,
    listingsExpired: expireListings(ctx).length,
    settlementsFailed: failOverdueSettlements(ctx).length,
    sellerDecisionsLapsed: lapseSellerDecisions(ctx).length,
  };
}

/** Admin's demo clock: move to the next working day (or a given time) and run the sweeps. */
export function advanceClock(ctx: Ctx, to?: string) {
  ctx.authorize("clock.advance");
  const cfg = ctx.config;
  const next = to ?? nextWorkingDay(cfg.clock, cfg.holidays);
  if (next <= cfg.clock) refuse("invalid", "The demo clock can only move forward.");
  ctx.store.putConfig({ ...cfg, clock: next });
  ctx.audit("clock.advanced", "config", "clock", undefined, { from: cfg.clock, to: next });
  return { clock: next, ...runSweeps(ctx) };
}
