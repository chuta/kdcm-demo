// Configuration, not code: commodities, categories, grades, quality parameters, schemes.
import type { Ctx } from "../context";
import { refuse } from "../errors";
import type { CertificationScheme, Commodity, Grade, ProductCategory, QualityParameter, SchemeField } from "../types";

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
