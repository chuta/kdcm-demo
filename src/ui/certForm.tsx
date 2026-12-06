"use client";
// Records results for a scheme. The fields come from the scheme template (configuration).
import { useState } from "react";
import { Button, useCommand } from "./client";

type Scheme = { id: string; name: string; fields: { key: string; label: string; type: string; required: boolean }[] };

export function CertForm({ lotId, schemes, inspector, mode = "record", recordId, initial }: {
  lotId: string; schemes: Scheme[]; inspector: string; mode?: "record" | "resubmit"; recordId?: string; initial?: Record<string, string | number>;
}) {
  const { run, busy } = useCommand();
  const [picked, setSchemeId] = useState(schemes[0]?.id ?? "");
  // When the picked scheme has just been recorded it leaves the list: fall back to the next one.
  const scheme = schemes.find((s) => s.id === picked) ?? schemes[0];
  const schemeId = scheme?.id ?? "";
  if (!scheme) return <p className="text-sm text-stone-500">No schemes left to record for this lot.</p>;
  return (
    <form
      data-testid={`certform-${lotId}${mode === "resubmit" ? "-resubmit" : ""}`}
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>;
        const results: Record<string, string | number> = {};
        for (const f of scheme.fields) {
          const x = v[f.key];
          if (x !== undefined && x !== "") results[f.key] = f.type === "number" ? Number(x) : x;
        }
        const evidence = v.__evidence ? [{ name: v.__evidence, ref: `evidence/${lotId}/${v.__evidence.replace(/\s+/g, "-").toLowerCase()}`, kind: "document" as const }] : [];
        if (mode === "resubmit") await run("certification.resubmit", { id: recordId, results }, "Resubmitted for decision.");
        else {
          const r = await run("certification.record", { lotId, schemeId, inspector, results, evidence }, `${scheme.name} results recorded. Approve them below.`);
          if (r.ok) e.currentTarget?.reset?.();
        }
      }}
    >
      {mode === "record" && (
        <div className="flex items-center gap-2">
          <label htmlFor={`scheme-${lotId}`}>Scheme</label>
          <select id={`scheme-${lotId}`} data-testid={`certform-${lotId}-scheme`} value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
            {schemes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <span className="text-xs text-stone-500">Fields change with the scheme: they come from its template.</span>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {scheme.fields.map((f) => (
          <div key={`${schemeId}-${f.key}`} className="flex flex-col gap-1">
            <label htmlFor={`${lotId}-${schemeId}-${f.key}`}>{f.label}{f.required ? " *" : ""}</label>
            <input id={`${lotId}-${schemeId}-${f.key}`} name={f.key} type={f.type === "date" ? "date" : f.type === "number" ? "number" : "text"} step="any" defaultValue={initial?.[f.key] as string | undefined} className={f.type === "text" ? "w-52" : "w-32"} />
          </div>
        ))}
        {mode === "record" && (
          <div className="flex flex-col gap-1">
            <label htmlFor={`${lotId}-ev`}>Evidence (document name)</label>
            <input id={`${lotId}-ev`} name="__evidence" placeholder="e.g. Cupping sheet" className="w-44" />
          </div>
        )}
      </div>
      <Button kind="primary" disabled={busy} data-testid={`certform-${lotId}${mode === "resubmit" ? "-resubmit" : ""}-submit`}>{busy ? "Working…" : mode === "resubmit" ? "Resubmit" : "Record results"}</Button>
    </form>
  );
}
