// Contract specifications. Rule 10: approved versions are never edited in place.
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { assertTransition } from "../stateMachines";
import type { ContractSpec, ContractStatus } from "../types";

export type ContractChanges = Partial<
  Pick<
    ContractSpec,
    | "name" | "permittedGrades" | "qualityCriteria" | "requiredSchemeIds" | "optionalSchemeIds" | "minBags" | "maxBags"
    | "priceStep" | "priceLimitPct" | "deliveryCenters" | "deliveryTerms" | "deliveryPeriodDays" | "settlementDays" | "matchingMode"
    | "referencePrice" | "sellerDecisionMins"
  >
> & { changeNote?: string };

export function currentContract(ctx: Ctx, contractId: string): ContractSpec | undefined {
  return ctx.find("contracts", (c) => c.contractId === contractId && c.status === "approved");
}

export function latestVersion(ctx: Ctx, contractId: string): ContractSpec | undefined {
  return ctx.filter("contracts", (c) => c.contractId === contractId).sort((a, b) => b.version - a.version)[0];
}

export function validateContract(ctx: Ctx, c: ContractSpec): void {
  const cat = ctx.get("categories", c.categoryId, "Category");
  for (const g of c.permittedGrades) {
    if (!cat.grades.some((x) => x.code === g)) refuse("invalid", `Grade ${g} is not configured for ${cat.name}.`);
  }
  if (c.permittedGrades.length === 0) refuse("invalid", "A contract must permit at least one grade.");
  for (const sid of [...c.requiredSchemeIds, ...c.optionalSchemeIds]) {
    const s = ctx.get("schemes", sid, "Certification scheme");
    if (!s.appliesToCategoryIds.includes(c.categoryId)) refuse("invalid", `${s.name} does not apply to ${cat.name}.`);
  }
  if (c.requiredSchemeIds.some((s) => c.optionalSchemeIds.includes(s))) refuse("invalid", "A scheme cannot be both required and optional.");
  if (!(c.minBags > 0) || c.maxBags < c.minBags) refuse("invalid", "Minimum and maximum quantity are inconsistent.");
  if (!(c.priceStep > 0)) refuse("invalid", "The minimum price step must be more than zero.");
  if (!(c.priceLimitPct >= 0 && c.priceLimitPct <= 0.5)) refuse("invalid", "The daily price limit must be between 0% (no limit) and 50%.");
  if (c.referencePrice !== undefined && c.referencePrice !== null && !(c.referencePrice >= 0)) refuse("invalid", "The reference price cannot be negative.");
  if (c.sellerDecisionMins !== undefined && !(c.sellerDecisionMins >= 0 && c.sellerDecisionMins <= 1440)) refuse("invalid", "The seller decision window must be between 0 (off) and 1,440 minutes.");
  if (c.sellerDecisionMins && c.matchingMode !== "call") refuse("invalid", "A seller decision window applies only to call auctions.");
  if (!(c.settlementDays > 0)) refuse("invalid", "Settlement days must be more than zero.");
  if (c.deliveryCenters.length === 0) refuse("invalid", "At least one delivery center is required.");
}

/**
 * Edit a contract. If the latest version is a draft it is changed; otherwise a new draft
 * version is created and every earlier version is left untouched.
 */
export function editContract(ctx: Ctx, contractId: string, changes: ContractChanges): ContractSpec {
  ctx.authorize("contract.edit");
  const latest = latestVersion(ctx, contractId) ?? refuse("not_found", `Contract ${contractId} was not found.`);
  if (latest.status === "submitted") refuse("locked", `Version ${latest.version} is with the CMA; wait for its decision.`);
  const base = latest.status === "draft" ? latest : { ...latest, version: latest.version + 1, id: `${contractId}-v${latest.version + 1}` };
  const next: ContractSpec = {
    ...base,
    ...changes,
    status: "draft",
    approvedAt: undefined,
    effectiveFrom: undefined,
    regulatorRef: undefined,
    history: latest.status === "draft" ? base.history : [ctx.history("draft", `Created from v${latest.version}`)],
  };
  validateContract(ctx, next);
  return ctx.save("contracts", next, latest.status === "draft" ? "contract.draft_edited" : "contract.version_created", changes.changeNote);
}

function setStatus(ctx: Ctx, c: ContractSpec, to: ContractStatus, note: string, extra: Partial<ContractSpec> = {}) {
  assertTransition("contract", c.status, to, `${c.contractId} v${c.version}`);
  return ctx.save("contracts", { ...c, ...extra, status: to, history: [...c.history, ctx.history(to, note)] }, `contract.${to}`, note);
}

export function submitContract(ctx: Ctx, specId: string, regulatorRef: string): ContractSpec {
  ctx.authorize("contract.submit");
  const c = ctx.get("contracts", specId, "Contract");
  validateContract(ctx, c);
  return setStatus(ctx, c, "submitted", `Submitted to CMA (simulated), ref ${regulatorRef}`, { regulatorRef });
}

/** Simulated CMA approval. The previous approved version becomes superseded. */
export function approveContract(ctx: Ctx, specId: string): ContractSpec {
  ctx.authorize("contract.approve");
  const c = ctx.get("contracts", specId, "Contract");
  if (c.status !== "submitted") refuse("invalid_transition", `${c.contractId} v${c.version} must be submitted to the CMA before approval.`);
  const prev = currentContract(ctx, c.contractId);
  if (prev) setStatus(ctx, prev, "superseded", `Superseded by v${c.version}`);
  const approved = setStatus(ctx, c, "approved", "Approved by CMA (simulated)", { approvedAt: ctx.now(), effectiveFrom: ctx.now() });
  // D48: a new product's first approval adds it to the sandbox's open contracts.
  const cfg = ctx.config;
  if (!prev && !cfg.sandbox.openContractIds.includes(c.contractId)) {
    const sandbox = { ...cfg.sandbox, openContractIds: [...cfg.sandbox.openContractIds, c.contractId] };
    ctx.store.putConfig({ ...cfg, sandbox });
    ctx.audit("sandbox.updated", "config", "sandbox", `${c.contractId} opened for trading in the sandbox`, { before: cfg.sandbox, after: sandbox });
  }
  return approved;
}

export function returnContract(ctx: Ctx, specId: string, note: string): ContractSpec {
  ctx.authorize("contract.approve");
  return setStatus(ctx, ctx.get("contracts", specId, "Contract"), "draft", note || "Returned by CMA (simulated)");
}
