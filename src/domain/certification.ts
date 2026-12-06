// Certification rules: field validation, expiry, and the certification mapper.
import { addDays, eatTime, formatDate } from "./clock";
import type {
  CertificationRecord, CertificationScheme, CommodityLot, ContractSpec, ISODate, InventoryRecord, QualityParameter,
} from "./types";

/** Problems with a set of results against a scheme template. Empty means valid. */
export function validateResults(
  scheme: CertificationScheme,
  results: Record<string, string | number>,
  params: QualityParameter[],
  requireMandatory: boolean,
): string[] {
  const problems: string[] = [];
  for (const f of scheme.fields) {
    const v = results[f.key];
    const empty = v === undefined || v === null || String(v).trim() === "";
    if (empty) {
      if (f.required && requireMandatory) problems.push(`${f.label} is required by ${scheme.name}.`);
      continue;
    }
    if (f.type === "number") {
      const n = Number(v);
      if (!Number.isFinite(n)) {
        problems.push(`${f.label} must be a number.`);
        continue;
      }
      const qp = f.qualityParameterKey ? params.find((p) => p.key === f.qualityParameterKey) : undefined;
      if (qp && ((qp.min !== undefined && n < qp.min) || (qp.max !== undefined && n > qp.max))) {
        problems.push(`${f.label} ${n}${qp.unit ? " " + qp.unit : ""} is outside the allowed range ${qp.min ?? "-"} to ${qp.max ?? "-"}.`);
      }
    }
    if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) {
      problems.push(`${f.label} must be a date (YYYY-MM-DD).`);
    }
  }
  return problems;
}

/** Expiry: fixed validity from the issue date, or the certificate's own expiry_date field. */
export function computeExpiry(scheme: CertificationScheme, issuedAt: ISODate, results: Record<string, string | number>): ISODate | undefined {
  if (scheme.validityDays !== null) return addDays(issuedAt, scheme.validityDays);
  const d = results["expiry_date"];
  return d ? eatTime(String(d), "23:59:59") : undefined;
}

export function isCurrentlyValid(rec: CertificationRecord, now: ISODate): boolean {
  return rec.status === "approved" && (!rec.expiresAt || rec.expiresAt > now);
}

/** Latest record per scheme for a lot (a lot may be re-certified). */
export function latestBySchemeId(records: CertificationRecord[]): Map<string, CertificationRecord> {
  const m = new Map<string, CertificationRecord>();
  for (const r of records) {
    const prev = m.get(r.schemeId);
    if (!prev || (r.history[0]?.at ?? "") >= (prev.history[0]?.at ?? "")) m.set(r.schemeId, r);
  }
  return m;
}

export function certificationProblem(scheme: CertificationScheme, rec: CertificationRecord | undefined, now: ISODate): string | null {
  if (!rec) return `${scheme.name} certification is missing.`;
  if (rec.status === "expired" || (rec.status === "approved" && rec.expiresAt && rec.expiresAt <= now)) {
    return `${scheme.name} certification expired on ${formatDate(rec.expiresAt!)}.`;
  }
  if (rec.status === "rejected") return `${scheme.name} certification was rejected.`;
  if (rec.status !== "approved") return `${scheme.name} certification is ${rec.status.replace(/_/g, " ")}, not approved.`;
  return null;
}

export interface ContractEligibility {
  contract: ContractSpec;
  eligible: boolean;
  reasons: string[];
  optionalCarried: string[]; // optional scheme ids the lot holds valid certificates for
}

/**
 * Certification mapper and rule 3: which contracts a lot qualifies for, and why not.
 * `inventory` may be undefined for a lot not yet received.
 */
export function contractEligibility(
  lot: CommodityLot,
  inventory: InventoryRecord | undefined,
  certs: CertificationRecord[],
  contract: ContractSpec,
  schemes: CertificationScheme[],
  now: ISODate,
  opts: { checkInventory?: boolean } = {},
): ContractEligibility {
  const reasons: string[] = [];
  if (contract.status !== "approved") reasons.push(`Contract ${contract.contractId} v${contract.version} is not approved.`);
  if (contract.categoryId !== lot.categoryId) reasons.push(`Contract ${contract.contractId} is for a different product category.`);
  if (!contract.permittedGrades.includes(lot.grade)) reasons.push(`Grade ${lot.grade} is not permitted by ${contract.contractId}.`);
  const latest = latestBySchemeId(certs);
  for (const sid of contract.requiredSchemeIds) {
    const scheme = schemes.find((s) => s.id === sid);
    if (!scheme) continue;
    const p = certificationProblem(scheme, latest.get(sid), now);
    if (p) reasons.push(p);
  }
  if (opts.checkInventory !== false) {
    if (!inventory) reasons.push(`Lot ${lot.id} has not been received at a warehouse.`);
    else if (inventory.state !== "available") reasons.push(`Lot ${lot.id} is ${inventory.state.replace(/_/g, " ")}, not available.`);
  }
  const optionalCarried = contract.optionalSchemeIds.filter((sid) => {
    const r = latest.get(sid);
    return !!r && isCurrentlyValid(r, now);
  });
  return { contract, eligible: reasons.length === 0, reasons, optionalCarried };
}
