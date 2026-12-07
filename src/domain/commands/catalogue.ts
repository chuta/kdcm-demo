// Configuration, not code: commodities, categories, grades, quality parameters, schemes.
import type { Ctx } from "../context";
import { refuse } from "../errors";
import type { CertificationScheme, Commodity, ContractSpec, Grade, ProductCategory, QualityParameter, SchemeField } from "../types";
import { validateContract } from "./contracts";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function addCommodity(ctx: Ctx, input: { name: string; unit: string }): Commodity {
  ctx.authorize("catalogue.configure");
  if (!input.name?.trim()) refuse("invalid", "Commodity name is required.");
  const id = "com-" + slug(input.name);
  if (ctx.store.get("commodities", id)) refuse("duplicate", `${input.name} is already registered.`);
  return ctx.save("commodities", { id, name: input.name, unit: input.unit }, "commodity.created");
}

export function addCategory(ctx: Ctx, input: { commodityId: string; name: string; grades: Grade[] }): ProductCategory {
  ctx.authorize("catalogue.configure");
  ctx.get("commodities", input.commodityId, "Commodity");
  const id = "cat-" + slug(input.name);
  if (ctx.store.get("categories", id)) refuse("duplicate", `Category ${input.name} already exists.`);
  return ctx.save("categories", { id, commodityId: input.commodityId, name: input.name, grades: input.grades, version: 1 }, "category.created");
}

/** Product definitions are versioned: changing grades bumps the version. */
export function setCategoryGrades(ctx: Ctx, categoryId: string, grades: Grade[]): ProductCategory {
  ctx.authorize("catalogue.configure");
  const c = ctx.get("categories", categoryId, "Category");
  if (grades.length === 0) refuse("invalid", "A category needs at least one grade.");
  return ctx.save("categories", { ...c, grades, version: c.version + 1 }, "category.grades_changed");
}

export function addQualityParameter(ctx: Ctx, input: Omit<QualityParameter, "id">): QualityParameter {
  ctx.authorize("catalogue.configure");
  if (input.min !== undefined && input.max !== undefined && input.min > input.max) refuse("invalid", "Minimum must not exceed maximum.");
  return ctx.save("qualityParameters", { id: ctx.id("qp"), ...input }, "quality_parameter.created");
}

export interface SchemeInput {
  name: string;
  body: string;
  appliesToCategoryIds: string[];
  fields: SchemeField[];
  validityDays: number | null;
}

/** Acceptance M2: a new certification scheme from a screen, no code change. */
export function createScheme(ctx: Ctx, input: SchemeInput): CertificationScheme {
  ctx.authorize("scheme.create");
  if (!input.name?.trim()) refuse("invalid", "Scheme name is required.");
  if (input.fields.length === 0) refuse("invalid", "A scheme needs at least one inspection field.");
  if (!input.fields.some((f) => f.required)) refuse("invalid", "A scheme needs at least one mandatory field.");
  const keys = new Set<string>();
  for (const f of input.fields) {
    if (!f.key || keys.has(f.key)) refuse("invalid", `Field keys must be unique and non-empty (${f.label}).`);
    keys.add(f.key);
  }
  if (input.validityDays === null && !keys.has("expiry_date")) {
    refuse("invalid", "A scheme without a fixed validity needs an expiry_date field.");
  }
  for (const cid of input.appliesToCategoryIds) ctx.get("categories", cid, "Category");
  const id = "sch-" + slug(input.name);
  if (ctx.store.get("schemes", id)) refuse("duplicate", `A scheme named ${input.name} already exists.`);
  return ctx.save("schemes", { id, ...input, version: 1, active: true }, "scheme.created");
}

// ---------- Bringing a new commodity to market (D48) ----------

export interface OnboardInput {
  commodity: { name: string; code: string; unit: string; kgPerUnit: number };
  category: { name: string; code: string; grades: Grade[] };
  parameters: { key: string; name: string; unit?: string; min?: number; max?: number }[];
  /** Either an existing scheme to require, or a new grading scheme built from the parameters. */
  certification: { schemeId: string } | { newScheme: { name: string; body: string; validityDays: number } };
  contract: {
    name: string;
    qualityCriteria: string;
    priceStep: number;
    priceLimitPct: number;
    minBags: number;
    maxBags: number;
    deliveryCenters: string[];
    deliveryPeriodDays: number;
    settlementDays: number;
    matchingMode: "call" | "continuous";
  };
}

const CODE = /^[A-Z]{2,4}$/;

/**
 * One screen, one transaction: commodity, product category with grades, quality parameters,
 * the required certification and a draft contract (v1). The contract then goes to the CMA
 * through the usual submit and approve steps; nothing trades until it is approved.
 */
export function onboardCommodity(ctx: Ctx, input: OnboardInput): { commodity: Commodity; category: ProductCategory; contract: ContractSpec } {
  ctx.authorize("catalogue.configure");
  const { commodity: cm, category: ct, parameters, contract: k } = input;
  const code = cm.code?.trim().toUpperCase();
  const catCode = ct.code?.trim().toUpperCase();
  if (!cm.name?.trim()) refuse("invalid", "Commodity name is required.");
  if (!CODE.test(code ?? "")) refuse("invalid", "The commodity code must be 2 to 4 capital letters, e.g. MAI.");
  if (ctx.find("commodities", (c) => c.code === code || c.name.toLowerCase() === cm.name.trim().toLowerCase())) refuse("duplicate", `${cm.name} (${code}) is already configured.`);
  if (!cm.unit?.trim()) refuse("invalid", "The trading unit is required, e.g. 90 kg bag.");
  if (!(Number(cm.kgPerUnit) > 0)) refuse("invalid", "Kilograms per unit must be more than zero.");
  if (!ct.name?.trim()) refuse("invalid", "Category name is required.");
  if (!CODE.test(catCode ?? "")) refuse("invalid", "The category code must be 2 to 4 capital letters, e.g. MZW.");
  if (ctx.find("categories", (c) => c.code === catCode)) refuse("duplicate", `Category code ${catCode} is already in use.`);
  const grades = ct.grades.filter((g) => g.code.trim());
  if (grades.length === 0) refuse("invalid", "A category needs at least one grade.");
  if (new Set(grades.map((g) => g.code.trim())).size !== grades.length) refuse("invalid", "Grade codes must be unique.");
  const keys = new Set<string>();
  for (const p of parameters) {
    if (!p.key || !p.name?.trim()) refuse("invalid", "Every quality parameter needs a name.");
    if (keys.has(p.key)) refuse("invalid", `Quality parameter ${p.name} is listed twice.`);
    keys.add(p.key);
    if (p.min !== undefined && p.max !== undefined && p.min > p.max) refuse("invalid", `${p.name}: the minimum must not exceed the maximum.`);
  }

  const commodity = ctx.save("commodities", { id: "com-" + slug(cm.name), name: cm.name.trim(), unit: cm.unit.trim(), code, kgPerUnit: Number(cm.kgPerUnit) }, "commodity.created");
  const catId = "cat-" + slug(ct.name);
  if (ctx.store.get("categories", catId)) refuse("duplicate", `Category ${ct.name} already exists.`);
  const category = ctx.save("categories", { id: catId, commodityId: commodity.id, name: ct.name.trim(), code: catCode, grades: grades.map((g) => ({ code: g.code.trim(), description: g.description.trim() })), version: 1 }, "category.created");
  for (const p of parameters) {
    ctx.save("qualityParameters", { id: ctx.id("qp"), categoryIds: [catId], key: p.key, name: p.name.trim(), type: "number", unit: p.unit, min: p.min, max: p.max }, "quality_parameter.created");
  }

  let schemeId: string;
  if ("schemeId" in input.certification) {
    const sc = ctx.get("schemes", input.certification.schemeId, "Certification scheme");
    ctx.save("schemes", { ...sc, appliesToCategoryIds: [...new Set([...sc.appliesToCategoryIds, catId])] }, "scheme.extended", `Now applies to ${ct.name}`);
    schemeId = sc.id;
  } else {
    const n = input.certification.newScheme;
    if (parameters.length === 0) refuse("invalid", "A new grading scheme needs at least one quality parameter to test.");
    schemeId = createScheme(ctx, {
      name: n.name, body: n.body, appliesToCategoryIds: [catId], validityDays: Number(n.validityDays) || null,
      fields: [
        ...parameters.map((p) => ({ key: p.key, label: p.unit ? `${p.name} (${p.unit})` : p.name, type: "number" as const, required: true, qualityParameterKey: p.key })),
        { key: "grader", label: "Grader name", type: "text" as const, required: true },
        { key: "notes", label: "Notes", type: "text" as const, required: false },
      ],
    }).id;
  }

  const contractId = `KDCM-${code}-${catCode}-SPOT`;
  if (ctx.find("contracts", (c) => c.contractId === contractId)) refuse("duplicate", `Contract ${contractId} already exists.`);
  const draft: ContractSpec = {
    id: `${contractId}-v1`, contractId, version: 1, name: k.name.trim(), status: "draft",
    commodityId: commodity.id, categoryId: catId, permittedGrades: category.grades.map((g) => g.code),
    qualityCriteria: k.qualityCriteria.trim(), requiredSchemeIds: [schemeId], optionalSchemeIds: [],
    minBags: Number(k.minBags), maxBags: Number(k.maxBags), lotUnit: commodity.unit, currency: "USD", priceUnit: `US$ per ${commodity.unit}`,
    priceStep: Number(k.priceStep), priceLimitPct: Number(k.priceLimitPct), deliveryCenters: k.deliveryCenters.map((d) => d.trim()).filter(Boolean),
    deliveryTerms: "In-store at the delivery center; title transfers to the buyer on settlement", deliveryPeriodDays: Number(k.deliveryPeriodDays),
    settlementType: "DvP", settlementDays: Number(k.settlementDays), matchingMode: k.matchingMode,
    changeNote: `New product: ${commodity.name}, ${category.name}`,
    history: [ctx.history("draft", "Created with the new commodity")],
  };
  if (!draft.name) refuse("invalid", "Contract name is required.");
  validateContract(ctx, draft);
  const contract = ctx.save("contracts", draft, "contract.version_created", draft.changeNote);
  return { commodity, category, contract };
}
