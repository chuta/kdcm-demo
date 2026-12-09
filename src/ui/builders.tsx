"use client";
// Configuration editors: a certification scheme builder and a contract editor (data, not code).
import { useState } from "react";
import { Button, useCommand } from "./client";

type FieldRow = { key: string; label: string; type: "text" | "number" | "date"; required: boolean; qualityParameterKey?: string };

export function SchemeBuilder({ categories, params }: { categories: { id: string; name: string }[]; params: { key: string; name: string }[] }) {
  const { run, busy } = useCommand();
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [cats, setCats] = useState<string[]>(categories.map((c) => c.id));
  const [validity, setValidity] = useState("365");
  const [rows, setRows] = useState<FieldRow[]>([{ key: "", label: "", type: "text", required: true }]);
  const keyOf = (l: string) => l.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return (
    <form
      data-testid="scheme-builder"
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fields = rows.filter((r) => r.label.trim()).map((r) => ({ ...r, key: r.key || keyOf(r.label), qualityParameterKey: r.qualityParameterKey || undefined }));
        const r = await run("scheme.create", { name, body, appliesToCategoryIds: cats, validityDays: validity === "" ? null : Number(validity), fields }, `Scheme "${name}" added. No code change was needed.`);
        if (r.ok) {
          setName(""); setBody(""); setRows([{ key: "", label: "", type: "text", required: true }]);
        }
      }}
    >
      <div className="grid grid-cols-3 gap-3">
        <div className="flex flex-col gap-1"><label>Scheme name</label><input data-testid="scheme-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 4C Coffee" required /></div>
        <div className="flex flex-col gap-1"><label>Certification body</label><input value={body} onChange={(e) => setBody(e.target.value)} placeholder="e.g. 4C Services (simulated)" required /></div>
        <div className="flex flex-col gap-1"><label>Validity (days; blank = from certificate expiry_date)</label><input value={validity} onChange={(e) => setValidity(e.target.value)} inputMode="numeric" /></div>
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <span className="text-xs font-medium text-stone-600">Applies to:</span>
        {categories.map((c) => (
          <label key={c.id} className="flex items-center gap-1 text-sm font-normal text-stone-800">
            <input type="checkbox" checked={cats.includes(c.id)} onChange={(e) => setCats(e.target.checked ? [...cats, c.id] : cats.filter((x) => x !== c.id))} /> {c.name}
          </label>
        ))}
      </div>
      <div className="space-y-2">
        <div className="text-xs font-medium text-stone-600">Inspection fields</div>
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <input data-testid={`scheme-field-${i}`} value={r.label} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Field label, e.g. Member ID" className="w-64" />
            <select value={r.type} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, type: e.target.value as FieldRow["type"] } : x)))}>
              <option value="text">Text</option><option value="number">Number</option><option value="date">Date</option>
            </select>
            <select value={r.qualityParameterKey ?? ""} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qualityParameterKey: e.target.value } : x)))} title="Validate against a configured quality parameter">
              <option value="">No quality range</option>
              {params.map((p) => <option key={p.key} value={p.key}>Range: {p.name}</option>)}
            </select>
            <label className="flex items-center gap-1 font-normal text-stone-800"><input type="checkbox" checked={r.required} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)))} /> Mandatory</label>
            {rows.length > 1 && <button type="button" className="text-xs text-rose-700" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>}
          </div>
        ))}
        <button type="button" className="text-sm text-emerald-800 underline" onClick={() => setRows([...rows, { key: "", label: "", type: "text", required: false }])}>+ Add field</button>
      </div>
      <Button kind="primary" disabled={busy} data-testid="scheme-builder-submit">{busy ? "Working…" : "Add scheme"}</Button>
    </form>
  );
}

export function ContractEditor({ contractId, current, schemes, grades }: {
  contractId: string;
  current: { deliveryCenters: string[]; priceStep: number; priceLimitPct: number; minBags: number; maxBags: number; optionalSchemeIds: string[]; permittedGrades: string[]; matchingMode: string; settlementDays: number; referencePrice?: number; sellerDecisionMins?: number };
  schemes: { id: string; name: string }[];
  grades: string[];
}) {
  const { run, busy } = useCommand();
  const [centers, setCenters] = useState(current.deliveryCenters.join("\n"));
  const [step, setStep] = useState(String(current.priceStep));
  const [limit, setLimit] = useState(String(+(current.priceLimitPct * 100).toFixed(2)));
  const [minB, setMinB] = useState(String(current.minBags));
  const [maxB, setMaxB] = useState(String(current.maxBags));
  const [opt, setOpt] = useState(current.optionalSchemeIds);
  const [gr, setGr] = useState(current.permittedGrades);
  const [mode, setMode] = useState(current.matchingMode);
  const [note, setNote] = useState("");
  const [refPrice, setRefPrice] = useState(current.referencePrice ? String(current.referencePrice) : "");
  const [decisionWin, setDecisionWin] = useState(String(current.sellerDecisionMins ?? 0));
  return (
    <form
      data-testid={`contract-editor-${contractId}`}
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        await run("contract.edit", {
          contractId,
          changes: {
            deliveryCenters: centers.split("\n").map((x) => x.trim()).filter(Boolean),
            priceStep: Number(step), priceLimitPct: Number(limit) / 100, minBags: Number(minB), maxBags: Number(maxB), optionalSchemeIds: opt, permittedGrades: gr, matchingMode: mode, referencePrice: refPrice ? Number(refPrice) : undefined, sellerDecisionMins: mode === "call" ? Number(decisionWin || 0) : 0, changeNote: note || undefined,
          },
        }, "Saved as a draft version. The approved version is unchanged.");
      }}
    >
      <div className="grid grid-cols-4 gap-3">
        <div className="col-span-2 flex flex-col gap-1"><label>Delivery centers (one per line)</label><textarea data-testid="contract-centers" rows={2} value={centers} onChange={(e) => setCenters(e.target.value)} /></div>
        <div className="flex flex-col gap-1"><label>Min price step (US$)</label><input value={step} onChange={(e) => setStep(e.target.value)} /></div>
        <div className="flex flex-col gap-1"><label>Matching mode</label><select value={mode} onChange={(e) => setMode(e.target.value)}><option value="call">Call auction</option><option value="continuous">Continuous</option></select></div>
        <div className="flex flex-col gap-1"><label>Daily price limit (±%)</label><input data-testid="contract-price-limit" value={limit} onChange={(e) => setLimit(e.target.value)} /></div>
        <div className="flex flex-col gap-1"><label>Min bags per listing</label><input value={minB} onChange={(e) => setMinB(e.target.value)} /></div>
        <div className="flex flex-col gap-1"><label>Max bags per listing</label><input value={maxB} onChange={(e) => setMaxB(e.target.value)} /></div>
        <div className="flex flex-col gap-1"><label>Reference price if a grade has no trade (US$)</label><input data-testid="contract-reference" value={refPrice} onChange={(e) => setRefPrice(e.target.value)} placeholder="optional" /></div>
        <div className="flex flex-col gap-1"><label>Seller decision window (minutes, 0 = off)</label><input data-testid="contract-decision-window" value={decisionWin} disabled={mode !== "call"} onChange={(e) => setDecisionWin(e.target.value)} /></div>
        <div className="col-span-2 flex flex-col gap-1"><label>Change note</label><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this version" /></div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-xs font-medium text-stone-600">Permitted grades:</span>
        {grades.map((g) => (
          <label key={g} className="flex items-center gap-1 font-normal text-stone-800"><input type="checkbox" checked={gr.includes(g)} onChange={(e) => setGr(e.target.checked ? [...gr, g] : gr.filter((x) => x !== g))} />{g}</label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-xs font-medium text-stone-600">Optional schemes:</span>
        {schemes.map((s) => (
          <label key={s.id} className="flex items-center gap-1 font-normal text-stone-800"><input type="checkbox" checked={opt.includes(s.id)} onChange={(e) => setOpt(e.target.checked ? [...opt, s.id] : opt.filter((x) => x !== s.id))} />{s.name}</label>
        ))}
      </div>
      <Button kind="primary" disabled={busy} data-testid="contract-save">{busy ? "Working…" : "Save as new draft version"}</Button>
    </form>
  );
}
