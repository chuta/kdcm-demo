import type { Ctx } from "../context";
import { refuse } from "../errors";
import { assertTransition } from "../stateMachines";
import type { KycResult, Participant, Role } from "../types";

export interface RegisterInput {
  name: string;
  regNo: string;
  role: Exclude<Role, "public">;
  address: string;
  contactName: string;
  contactEmail: string;
  region?: string;
}

export function registerParticipant(ctx: Ctx, input: RegisterInput): Participant {
  ctx.authorize("participant.register");
  if (!input.name?.trim()) refuse("invalid", "Organization name is required.");
  if (!input.regNo?.trim()) refuse("invalid", "Registration number is required.");
  if (ctx.find("participants", (p) => p.regNo === input.regNo)) {
    refuse("duplicate", `Registration number ${input.regNo} is already registered.`);
  }
  const p: Participant = { id: ctx.id("org"), ...input, status: "pending" };
  return ctx.save("participants", p, "participant.registered");
}

/** Store the outcome of a (simulated) identity check. */
export function recordKyc(ctx: Ctx, participantId: string, result: KycResult, ref: string): Participant {
  const p = ctx.get("participants", participantId, "Participant");
  return ctx.save("participants", { ...p, kyc: { result, ref, checkedAt: ctx.now() } }, "participant.kyc_recorded");
}

function setStatus(ctx: Ctx, id: string, to: Participant["status"], action: string, reason?: string): Participant {
  const p = ctx.get("participants", id, "Participant");
  assertTransition("participant", p.status, to, p.name);
  return ctx.save("participants", { ...p, status: to, statusReason: reason }, action, reason);
}

export function approveParticipant(ctx: Ctx, id: string): Participant {
  ctx.authorize("participant.approve");
  const p = ctx.get("participants", id, "Participant");
  if (p.kyc?.result === "fail") refuse("kyc_failed", `${p.name} failed the identity check and cannot be approved.`);
  const cap = ctx.config.sandbox.maxActiveParticipants;
  const active = ctx.filter("participants", (x) => x.status === "approved" && !["admin", "compliance"].includes(x.role)).length;
  if (active >= cap) refuse("sandbox_cap", `The sandbox allows at most ${cap} active participants.`);
  return setStatus(ctx, id, "approved", "participant.approved");
}

export function rejectParticipant(ctx: Ctx, id: string, reason: string): Participant {
  ctx.authorize("participant.reject");
  if (!reason?.trim()) refuse("invalid", "A reason is required to reject a participant.");
  return setStatus(ctx, id, "rejected", "participant.rejected", reason);
}

export function suspendParticipant(ctx: Ctx, id: string, reason: string): Participant {
  ctx.authorize("participant.suspend");
  if (!reason?.trim()) refuse("invalid", "A reason is required to suspend a participant.");
  return setStatus(ctx, id, "suspended", "participant.suspended", reason);
}

export function reinstateParticipant(ctx: Ctx, id: string): Participant {
  ctx.authorize("participant.reinstate");
  return setStatus(ctx, id, "approved", "participant.reinstated");
}
