import { computeExpiry, isCurrentlyValid, latestBySchemeId, validateResults } from "../certification";
import type { Ctx } from "../context";
import { refuse } from "../errors";
import { assertTransition } from "../stateMachines";
import type { CertificationRecord, CertificationStatus, Evidence } from "../types";
import { enforceListingEligibility } from "./listings";
import { inventoryForLot, setInventoryState } from "./warehouse";

function setCertStatus(ctx: Ctx, rec: CertificationRecord, to: CertificationStatus, note?: string, extra: Partial<CertificationRecord> = {}) {
  assertTransition("certification", rec.status, to, "Certification");
  return ctx.save(
    "certifications",
    { ...rec, ...extra, status: to, history: [...rec.history, ctx.history(to, note)] },
    `certification.${to}`,
    note,
  );
}

export interface RecordInput {
  lotId: string;
  schemeId: string;
  results: Record<string, string | number>;
  inspector: string;
  evidence?: Evidence[];
}

/** Quality parameters for one product category: the same key (e.g. moisture_pct) can have a different range per commodity. */
function paramsFor(ctx: Ctx, categoryId: string) {
  return ctx.store.list("qualityParameters").filter((p) => p.categoryIds.includes(categoryId));
}

/** Certifier picks a scheme for a lot and records inspection, lab and cup results. */
export function recordCertification(ctx: Ctx, input: RecordInput): CertificationRecord {
  ctx.authorize("certification.record");
  const lot = ctx.get("lots", input.lotId, "Lot");
  const scheme = ctx.get("schemes", input.schemeId, "Certification scheme");
  if (!scheme.active) refuse("invalid", `${scheme.name} is not active.`);
  if (!scheme.appliesToCategoryIds.includes(lot.categoryId)) refuse("invalid", `${scheme.name} does not apply to this product category.`);
  const inv = inventoryForLot(ctx, lot.id);
  if (!inv || !["in_certification", "available", "reserved"].includes(inv.state)) {
    refuse("not_eligible", `Lot ${lot.id} must be sent for certification by the warehouse first.`);
  }
  const open = ctx.find("certifications", (c) => c.lotId === lot.id && c.schemeId === scheme.id && ["pending", "info_requested"].includes(c.status));
  if (open) refuse("duplicate", `Lot ${lot.id} already has an open ${scheme.name} record.`);
  const problems = validateResults(scheme, input.results, paramsFor(ctx, lot.categoryId), false);
  if (problems.length) refuse("invalid", problems.join(" "));
  const rec: CertificationRecord = {
    id: ctx.id("cert"),
    lotId: lot.id,
    schemeId: scheme.id,
    schemeVersion: scheme.version,
    status: "pending",
    results: input.results,
    inspector: input.inspector,
    evidence: input.evidence ?? [],
    history: [ctx.history("pending", "Results recorded")],
  };
  return ctx.save("certifications", rec, "certification.recorded");
}

export function addEvidence(ctx: Ctx, recordId: string, evidence: Evidence): CertificationRecord {
  ctx.authorize("certification.record");
  const rec = ctx.get("certifications", recordId, "Certification");
  return ctx.save("certifications", { ...rec, evidence: [...rec.evidence, evidence] }, "certification.evidence_added", evidence.name);
}

export function approveCertification(ctx: Ctx, recordId: string): CertificationRecord {
  ctx.authorize("certification.decide");
  const rec = ctx.get("certifications", recordId, "Certification");
  const scheme = ctx.get("schemes", rec.schemeId, "Certification scheme");
  const problems = validateResults(scheme, rec.results, paramsFor(ctx, ctx.get("lots", rec.lotId).categoryId), true);
  if (problems.length) refuse("incomplete", problems.join(" "));
  const issuedAt = ctx.now();
  const expiresAt = computeExpiry(scheme, issuedAt, rec.results);
  if (expiresAt && expiresAt <= issuedAt) refuse("invalid", "The certificate's expiry date has already passed.");
  const out = setCertStatus(ctx, rec, "approved", "Approved", { issuedAt, expiresAt });
  const cup = Number(rec.results["cup_score"]);
  if (Number.isFinite(cup)) {
    const lot = ctx.get("lots", rec.lotId);
    const notes = rec.results["tasting_notes"];
    ctx.save("lots", { ...lot, cupScore: cup, tastingNotes: notes ? String(notes) : lot.tastingNotes }, "lot.cup_score_recorded");
  }
  onCertificationChanged(ctx, rec.lotId);
  return out;
}

export function rejectCertification(ctx: Ctx, recordId: string, reason: string): CertificationRecord {
  ctx.authorize("certification.decide");
  if (!reason?.trim()) refuse("invalid", "A reason is required to reject a certification.");
  const out = setCertStatus(ctx, ctx.get("certifications", recordId, "Certification"), "rejected", reason);
  onCertificationChanged(ctx, out.lotId);
  return out;
}

export function requestMoreInformation(ctx: Ctx, recordId: string, note: string): CertificationRecord {
  ctx.authorize("certification.decide");
  if (!note?.trim()) refuse("invalid", "Say what information is needed.");
  return setCertStatus(ctx, ctx.get("certifications", recordId, "Certification"), "info_requested", note);
}

export function resubmitCertification(ctx: Ctx, recordId: string, results: Record<string, string | number>, evidence: Evidence[] = []): CertificationRecord {
  ctx.authorize("certification.resubmit");
  const rec = ctx.get("certifications", recordId, "Certification");
  const scheme = ctx.get("schemes", rec.schemeId);
  const merged = { ...rec.results, ...results };
  const problems = validateResults(scheme, merged, paramsFor(ctx, ctx.get("lots", rec.lotId).categoryId), false);
  if (problems.length) refuse("invalid", problems.join(" "));
  return setCertStatus(ctx, rec, "pending", "Resubmitted", { results: merged, evidence: [...rec.evidence, ...evidence] });
}

/** Schemes required by any current approved contract for the lot's category and grade. */
export function requiredSchemesForLot(ctx: Ctx, lotId: string): string[] {
  const lot = ctx.get("lots", lotId);
  const contracts = ctx.filter("contracts", (c) => c.status === "approved" && c.categoryId === lot.categoryId && c.permittedGrades.includes(lot.grade));
  return [...new Set(contracts.flatMap((c) => c.requiredSchemeIds))];
}

/** Move inventory out of certification and enforce rule 3 on any published listing. */
export function onCertificationChanged(ctx: Ctx, lotId: string): void {
  const inv = inventoryForLot(ctx, lotId);
  if (inv?.state === "in_certification") {
    const required = requiredSchemesForLot(ctx, lotId);
    const latest = latestBySchemeId(ctx.filter("certifications", (c) => c.lotId === lotId));
    const now = ctx.now();
    if (required.some((sid) => latest.get(sid)?.status === "rejected")) {
      setInventoryState(ctx, inv, "rejected", "Required certification rejected");
    } else if (required.length > 0 && required.every((sid) => { const r = latest.get(sid); return !!r && isCurrentlyValid(r, now); })) {
      setInventoryState(ctx, inv, "available", "Required certification approved");
    }
  }
  enforceListingEligibility(ctx, lotId);
}

/** Sweep run when the demo clock moves: approved certificates past expiry become expired. */
export function expireCertifications(ctx: Ctx): CertificationRecord[] {
  const now = ctx.now();
  const expired = ctx.filter("certifications", (c) => c.status === "approved" && !!c.expiresAt && c.expiresAt <= now);
  const out = expired.map((c) => setCertStatus(ctx, c, "expired", "Expiry date passed"));
  for (const lotId of new Set(out.map((c) => c.lotId))) enforceListingEligibility(ctx, lotId);
  return out;
}
