"use client";
// "Add a commodity" (D48): a guided form that brings a new product to market as configuration.
// Everything is created in one command; the contract then goes to the CMA from the contracts tab.
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { OnboardInput } from "@/domain/commands/catalogue";
import { MAIZE_SAMPLE } from "@/domain/samples";
import { Button, useCommand } from "./client";

type Param = { name: string; unit: string; min: string; max: string };
interface Form {
  name: string; code: string; unit: string; kgPerUnit: string;
  catName: string; catCode: string; grades: { code: string; description: string }[];
  params: Param[];
  schemeMode: "new" | "existing"; schemeId: string; schemeName: string; schemeBody: string; validityDays: string;
  contractName: string; qualityCriteria: string; priceStep: string; priceLimitPct: string; minBags: string; maxBags: string;
  deliveryCenters: string; deliveryPeriodDays: string; settlementDays: string; matchingMode: "call" | "continuous";
}

const EMPTY: Form = {
  name: "", code: "", unit: "", kgPerUnit: "",
  catName: "", catCode: "", grades: [{ code: "", description: "" }],
  params: [{ name: "Moisture", unit: "%", min: "", max: "" }],
  schemeMode: "new", schemeId: "", schemeName: "", schemeBody: "", validityDays: "90",
  contractName: "", qualityCriteria: "", priceStep: "1", priceLimitPct: "10", minBags: "", maxBags: "",
  deliveryCenters: "", deliveryPeriodDays: "14", settlementDays: "5", matchingMode: "call",
};

const keyOf = (name: string, unit: string) => {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const u = unit.trim() === "%" ? "pct" : unit.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return u && !base.endsWith(u) ? `${base}_${u}` : base;
};

function fromSample(x: OnboardInput): Form {
  const c = x.certification;
  return {
    name: x.commodity.name, code: x.commodity.code, unit: x.commodity.unit, kgPerUnit: String(x.commodity.kgPerUnit),
    catName: x.category.name, catCode: x.category.code, grades: x.category.grades.map((g) => ({ ...g })),
    params: x.parameters.map((p) => ({ name: p.name, unit: p.unit ?? "", min: p.min === undefined ? "" : String(p.min), max: p.max === undefined ? "" : String(p.max) })),
    schemeMode: "schemeId" in c ? "existing" : "new", schemeId: "schemeId" in c ? c.schemeId : "",
    schemeName: "newScheme" in c ? c.newScheme.name : "", schemeBody: "newScheme" in c ? c.newScheme.body : "", validityDays: "newScheme" in c ? String(c.newScheme.validityDays) : "90",
    contractName: x.contract.name, qualityCriteria: x.contract.qualityCriteria, priceStep: String(x.contract.priceStep), priceLimitPct: String(x.contract.priceLimitPct * 100),
    minBags: String(x.contract.minBags), maxBags: String(x.contract.maxBags), deliveryCenters: x.contract.deliveryCenters.join("\n"),
    deliveryPeriodDays: String(x.contract.deliveryPeriodDays), settlementDays: String(x.contract.settlementDays), matchingMode: x.contract.matchingMode,
  };
}

function toInput(f: Form): OnboardInput {
  const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
  return {
    commodity: { name: f.name, code: f.code.toUpperCase(), unit: f.unit, kgPerUnit: Number(f.kgPerUnit) },
    category: { name: f.catName, code: f.catCode.toUpperCase(), grades: f.grades },
    parameters: f.params.filter((p) => p.name.trim()).map((p) => ({ key: keyOf(p.name, p.unit), name: p.name, unit: p.unit || undefined, min: num(p.min), max: num(p.max) })),
    certification: f.schemeMode === "existing" ? { schemeId: f.schemeId } : { newScheme: { name: f.schemeName, body: f.schemeBody, validityDays: Number(f.validityDays) } },
    contract: {
      name: f.contractName, qualityCriteria: f.qualityCriteria, priceStep: Number(f.priceStep), priceLimitPct: Number(f.priceLimitPct) / 100,
      minBags: Number(f.minBags), maxBags: Number(f.maxBags), deliveryCenters: f.deliveryCenters.split("\n").map((x) => x.trim()).filter(Boolean),
      deliveryPeriodDays: Number(f.deliveryPeriodDays), settlementDays: Number(f.settlementDays), matchingMode: f.matchingMode,
    },
  };
}

const STEPS = ["Commodity", "Categories and grades", "Quality parameters", "Certification", "Contract", "Review"] as const;

export function CommodityWizard({ schemes, centres }: { schemes: { id: string; name: string }[]; centres: string[] }) {
  const { run, busy } = useCommand();
  const [f, setF] = useState<Form>(EMPTY);
  const [step, setStep] = useState(0);
  const [prefilled, setPrefilled] = useState(false);
  const [created, setCreated] = useState<{ contractId: string; name: string } | null>(null);
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const code = (v: string) => v.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);

  if (created) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950" data-testid="commodity-created">
        <div className="font-semibold">{created.name} is configured. No code was changed.</div>
        <p className="mt-1">Its contract <b className="font-mono">{created.contractId}</b> is a draft. Submit it to the CMA and record the approval: it then opens for trading, and its symbols appear on the market board.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Link href="/admin/contracts" className="rounded-md bg-emerald-800 px-3 py-1.5 font-medium text-white hover:bg-emerald-900" data-testid="commodity-next">Submit the contract to the CMA →</Link>
          <button type="button" className="text-emerald-900 underline" onClick={() => { setCreated(null); setF(EMPTY); setStep(0); setPrefilled(false); }}>Add another commodity</button>
        </div>
      </div>
    );
  }

  const input = toInput(f);
  const body: ReactNode[] = [
    <div key="c" className="grid gap-3 sm:grid-cols-4">
      <In label="Commodity name" value={f.name} onChange={(v) => set({ name: v })} placeholder="e.g. Maize" testId="cm-name" span={2} />
      <In label="Code (2–4 letters)" value={f.code} onChange={(v) => set({ code: code(v) })} placeholder="MAI" />
      <div />
      <In label="Trading unit" value={f.unit} onChange={(v) => set({ unit: v })} placeholder="e.g. 90 kg bag" span={2} />
      <In label="Kilograms per unit" value={f.kgPerUnit} onChange={(v) => set({ kgPerUnit: v })} placeholder="90" />
    </div>,
    <div key="g" className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <In label="Category name" value={f.catName} onChange={(v) => set({ catName: v })} placeholder="e.g. White maize" span={2} />
        <In label="Category code, used in symbols" value={f.catCode} onChange={(v) => set({ catCode: code(v) })} placeholder="MZW" />
      </div>
      <div className="text-xs font-medium text-stone-600">Grades</div>
      {f.grades.map((g, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input aria-label={`Grade ${i + 1} code`} value={g.code} onChange={(e) => set({ grades: f.grades.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)) })} placeholder="Grade 1" className="w-32" />
          <input aria-label={`Grade ${i + 1} description`} value={g.description} onChange={(e) => set({ grades: f.grades.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) })} placeholder="Description" className="min-w-0 flex-1" />
          {f.grades.length > 1 && <button type="button" className="text-xs text-rose-700" onClick={() => set({ grades: f.grades.filter((_, j) => j !== i) })}>Remove</button>}
        </div>
      ))}
      <button type="button" className="text-sm text-emerald-800 underline" onClick={() => set({ grades: [...f.grades, { code: "", description: "" }] })}>+ Add grade</button>
    </div>,
    <div key="q" className="space-y-2">
      <p className="text-xs text-stone-500">Allowed ranges. Warehouse intake checks moisture against them, and grading results outside them are refused.</p>
      {f.params.map((p, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input aria-label="Parameter" value={p.name} onChange={(e) => set({ params: f.params.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} placeholder="e.g. Total aflatoxin" className="w-48" />
          <input aria-label="Unit" value={p.unit} onChange={(e) => set({ params: f.params.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)) })} placeholder="unit" className="w-20" />
          <input aria-label="Minimum" value={p.min} onChange={(e) => set({ params: f.params.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)) })} placeholder="min" className="w-20" inputMode="decimal" />
          <span className="text-xs text-stone-500">to</span>
          <input aria-label="Maximum" value={p.max} onChange={(e) => set({ params: f.params.map((x, j) => (j === i ? { ...x, max: e.target.value } : x)) })} placeholder="max" className="w-20" inputMode="decimal" />
          {f.params.length > 1 && <button type="button" className="text-xs text-rose-700" onClick={() => set({ params: f.params.filter((_, j) => j !== i) })}>Remove</button>}
        </div>
      ))}
      <button type="button" className="text-sm text-emerald-800 underline" onClick={() => set({ params: [...f.params, { name: "", unit: "", min: "", max: "" }] })}>+ Add parameter</button>
    </div>,
    <div key="s" className="space-y-3 text-sm">
      <label className="flex items-center gap-2 !text-sm !font-normal !text-stone-800"><input type="radio" checked={f.schemeMode === "new"} onChange={() => set({ schemeMode: "new" })} /> A new grading scheme that tests the quality parameters</label>
      {f.schemeMode === "new" && (
        <div className="grid gap-3 pl-6 sm:grid-cols-4">
          <In label="Scheme name" value={f.schemeName} onChange={(v) => set({ schemeName: v })} placeholder="e.g. Grain grading" span={2} />
          <In label="Grading body" value={f.schemeBody} onChange={(v) => set({ schemeBody: v })} placeholder="e.g. Accredited lab (simulated)" />
          <In label="Valid for (days)" value={f.validityDays} onChange={(v) => set({ validityDays: v })} />
        </div>
      )}
      <label className="flex items-center gap-2 !text-sm !font-normal !text-stone-800"><input type="radio" checked={f.schemeMode === "existing"} onChange={() => set({ schemeMode: "existing" })} /> An existing scheme</label>
      {f.schemeMode === "existing" && (
        <select className="ml-6" value={f.schemeId} onChange={(e) => set({ schemeId: e.target.value })}>
          <option value="">Choose a scheme</option>
          {schemes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}
    </div>,
    <div key="k" className="grid gap-3 sm:grid-cols-4">
      <In label="Contract name" value={f.contractName} onChange={(v) => set({ contractName: v })} placeholder="e.g. Kenyan white maize, spot" span={2} />
      <In label="Price step (US$)" value={f.priceStep} onChange={(v) => set({ priceStep: v })} />
      <In label="Daily price limit (±%)" value={f.priceLimitPct} onChange={(v) => set({ priceLimitPct: v })} />
      <In label="Quality criteria (shown to buyers)" value={f.qualityCriteria} onChange={(v) => set({ qualityCriteria: v })} span={4} />
      <In label={`Min ${f.unit || "units"} per listing`} value={f.minBags} onChange={(v) => set({ minBags: v })} />
      <In label={`Max ${f.unit || "units"} per listing`} value={f.maxBags} onChange={(v) => set({ maxBags: v })} />
      <In label="Settlement (T+ working days)" value={f.settlementDays} onChange={(v) => set({ settlementDays: v })} />
      <div className="flex flex-col gap-1"><label>Matching</label><select value={f.matchingMode} onChange={(e) => set({ matchingMode: e.target.value as Form["matchingMode"] })}><option value="call">Call auction</option><option value="continuous">Continuous</option></select></div>
      <div className="flex flex-col gap-1 sm:col-span-4">
        <label>Delivery centres (one per line)</label>
        <textarea rows={2} value={f.deliveryCenters} onChange={(e) => set({ deliveryCenters: e.target.value })} placeholder={centres[0]} />
      </div>
    </div>,
    <dl key="r" className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[180px_1fr]" data-testid="commodity-review">
      <Row k="Commodity" v={`${f.name || "—"} (${f.code || "—"}) · traded per ${f.unit || "—"} (${f.kgPerUnit || "—"} kg)`} />
      <Row k="Category and grades" v={`${f.catName || "—"} (${f.catCode || "—"}): ${f.grades.map((g) => g.code).filter(Boolean).join(", ") || "—"}`} />
      <Row k="Quality parameters" v={input.parameters.map((p) => `${p.name} ${p.min ?? "—"}–${p.max ?? "—"}${p.unit ? (p.unit === "%" ? "%" : " " + p.unit) : ""}`).join("; ") || "—"} />
      <Row k="Required certification" v={f.schemeMode === "new" ? `New: ${f.schemeName || "—"}, ${f.schemeBody || "—"}, valid ${f.validityDays} days` : schemes.find((s) => s.id === f.schemeId)?.name ?? "—"} />
      <Row k="Contract" v={`KDCM-${f.code || "?"}-${f.catCode || "?"}-SPOT, version 1 (draft) · ${f.contractName || "—"}`} />
      <Row k="Trading" v={`US$ per ${f.unit || "unit"}, step ${f.priceStep}, limits ±${f.priceLimitPct}% · ${f.matchingMode === "call" ? "call auction" : "continuous"} · DvP T+${f.settlementDays}`} />
      <Row k="Symbols" v={f.grades.filter((g) => g.code).map((g) => `${f.catCode || "?"}-${g.code.replace(/^Grade\s*/i, "G").replace(/\s+/g, "").toUpperCase()}-NBO`).join(", ")} />
    </dl>,
  ];

  return (
    <div className="space-y-4" data-testid="commodity-wizard">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ol className="flex flex-wrap gap-1 text-xs">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" onClick={() => setStep(i)} className={`rounded-full px-2.5 py-1 ${i === step ? "bg-emerald-800 font-semibold text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200"}`}>{i + 1}. {s}</button>
            </li>
          ))}
        </ol>
        {prefilled ? (
          <span className="flex items-center gap-2 text-xs text-violet-800" data-testid="commodity-prefilled">Prefilled with the maize sample · <button type="button" className="underline" onClick={() => { setF(EMPTY); setPrefilled(false); setStep(0); }}>Clear</button></span>
        ) : (
          <button type="button" onClick={() => { setF(fromSample(MAIZE_SAMPLE)); setPrefilled(true); }} data-testid="commodity-prefill" className="rounded-full bg-violet-700 px-4 py-1.5 text-sm font-semibold text-white hover:bg-violet-800">Prefill: Maize</button>
        )}
      </div>
      <div className="rounded-md border border-stone-200 p-4">
        <div className="mb-3 text-sm font-semibold">{step + 1}. {STEPS[step]}</div>
        {body[step]}
      </div>
      <div className="flex items-center gap-2">
        {step > 0 && <Button type="button" onClick={() => setStep(step - 1)}>Back</Button>}
        {step < STEPS.length - 1 ? (
          <Button type="button" kind="primary" className="ml-auto" onClick={() => setStep(step + 1)} data-testid="commodity-continue">Continue</Button>
        ) : (
          <Button
            type="button"
            kind="primary"
            className="ml-auto"
            disabled={busy}
            data-testid="commodity-create"
            onClick={async () => {
              const r = await run("commodity.onboard", input as unknown as Record<string, unknown>, `${f.name} configured. Contract v1 is a draft for CMA approval.`);
              if (r.ok) setCreated({ contractId: `KDCM-${input.commodity.code}-${input.category.code}-SPOT`, name: f.name });
            }}
          >
            {busy ? "Working…" : "Create commodity and draft contract"}
          </Button>
        )}
      </div>
    </div>
  );
}

function In({ label, value, onChange, placeholder, testId, span }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; testId?: string; span?: number }) {
  return (
    <div className={`flex flex-col gap-1 ${span === 2 ? "sm:col-span-2" : span === 4 ? "sm:col-span-4" : ""}`}>
      <label>{label}</label>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} data-testid={testId} />
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-xs font-medium text-stone-500">{k}</dt>
      <dd className="text-stone-800">{v}</dd>
    </>
  );
}
